// Unit tests for the pure parts of the pipeline. No browser and no dependencies: `node --test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { DEFAULTS, START, RAMPS, CONTROLS, sanitize } from '../js/state.js';
import { quantize } from '../js/dither.js';
import { hexToRgb, rgbToHex, oklab, luma } from '../js/color.js';
import { boxBlur } from '../js/preprocess.js';
import { layout, drawScaled, fillBackground } from '../js/pipeline.js';
import { FramesWriter } from '../js/export/frames.js';
import { BUILTIN, resolvePreset, diff, saveUserPreset, parseSettings } from '../js/presets.js';
import ramp from '../js/modes/ramp.js';
import { modes } from '../js/modes/index.js';
import { gridToText, gridToHTML } from '../js/export/frames.js';
import { planFrames, fadeAt, slotsDue } from '../js/export/timing.js';
import { GifWriter } from '../js/export/gif.js';
import { Source } from '../js/source.js';
import { shortcut } from '../js/keys.js';

test('sanitize fills in defaults and ignores unknown keys', () => {
  const s = sanitize({ cols: 200, nonsense: 1 });
  assert.equal(s.cols, 200);
  assert.equal(s.mode, DEFAULTS.mode);
  assert.ok(!('nonsense' in s));
});

test('the first-visit look is the Default preset', () => {
  assert.deepEqual(resolvePreset('Default'), START);
});

test('every built-in preset keeps all it sets and survives a save/load round trip', () => {
  for (const [name, preset] of Object.entries(BUILTIN)) {
    const s = resolvePreset(name);
    for (const [key, value] of Object.entries(preset))
      assert.equal(s[key], value, `${name} ${key}`);
    assert.deepEqual(sanitize({ ...DEFAULTS, ...diff(s) }), s, name);
  }
});

test('hex colours round-trip, leading zeros included', () => {
  for (const hex of ['#1a2b3c', '#000000', '#010a0f', '#ffffff']) {
    assert.equal(rgbToHex(...hexToRgb(hex)), hex);
  }
});

test('Oklab lightness and luma run from black to white', () => {
  assert.ok(Math.abs(oklab(0, 0, 0)[0]) < 1e-6);
  assert.ok(Math.abs(oklab(1, 1, 1)[0] - 1) < 1e-3);
  assert.ok(Math.abs(luma(1, 1, 1) - 1) < 1e-9);
});

test('dithering only emits valid levels and keeps average brightness', () => {
  const w = 32;
  const h = 32;
  const flat = new Float32Array(w * h).fill(0.5);
  for (const method of ['fs', 'bayer4']) {
    const out = quantize(flat.slice(), w, h, 2, method);
    assert.equal(out.length, w * h);
    assert.ok(
      out.every((v) => v === 0 || v === 1),
      method,
    );
    const mean = out.reduce((a, v) => a + v, 0) / out.length;
    assert.ok(Math.abs(mean - 0.5) < 0.08, `${method} mean ${mean}`);
  }
});

test('box blur spreads a bright pixel evenly over its neighbours', () => {
  const picture = new Float32Array(25);
  picture[12] = 1;
  boxBlur(picture, 5, 5, 1, new Float32Array(25));
  const neighbours = [6, 7, 8, 11, 12, 13, 16, 17, 18];
  picture.forEach((value, i) => {
    const expected = neighbours.includes(i) ? 1 / 9 : 0;
    assert.ok(Math.abs(value - expected) < 1e-6, `pixel ${i} is ${value}`);
  });
});

test('auto rows keep the source aspect ratio', () => {
  const { cols, rows } = layout({ ...DEFAULTS, cols: 160, cellW: 8, cellH: 16 }, 1920, 1080);
  assert.equal(cols, 160);
  assert.equal(rows, 45);
});

// a three-glyph atlas is enough to drive a mode and the text exports without a GPU
const atlas = {
  cps: [32, 46, 64],
  index: new Map([
    [32, 0],
    [46, 1],
    [64, 2],
  ]),
  coverage: [0, 0.2, 1],
};
const emptyGrid = (cols, rows) => ({
  cols,
  rows,
  glyph: new Uint16Array(cols * rows),
  fg: new Uint8Array(cols * rows * 4),
  bg: new Uint8Array(cols * rows * 4),
});

test('the ramp mode picks denser characters for brighter cells', () => {
  const L = new Float32Array([0, 0.5, 1]);
  const grid = emptyGrid(3, 1);
  ramp.render({
    img: { R: L, G: L, B: L, L, w: 3 },
    cols: 3,
    rows: 1,
    sx: 1,
    sy: 1,
    atlas,
    grid,
    state: {},
    s: { ...DEFAULTS, _rampStr: ' .@', hysteresis: 0 },
    colorize: (r, g, b, t, x, y, out, i) => out.set([255, 255, 255], i),
  });
  assert.equal(gridToText(grid, atlas), ' .@');
});

test('text exports keep the rows, escape HTML and only repeat colour codes on a change', () => {
  const grid = emptyGrid(2, 2);
  grid.glyph.set([2, 2, 0, 1]);
  grid.fg.fill(255);
  assert.equal(gridToText(grid, atlas), '@@\n .');
  assert.equal(
    gridToText(grid, atlas, { ansi: true }).split('\n')[0],
    '\x1b[38;2;255;255;255m@@\x1b[0m',
  );
  const angle = { cps: [60] };
  assert.match(gridToHTML(emptyGrid(1, 1), angle, DEFAULTS), /&lt;/);
  for (const key of ['font', 'bg']) {
    const html = gridToHTML(grid, atlas, { ...DEFAULTS, [key]: '"><img src=x>' });
    // still inside the one style attribute, quote and bracket escaped
    assert.match(html, /^<pre style="[^"<>]*&quot;&gt;&lt;img[^"<>]*">/, key);
  }
});

test('a focused control keeps only the keys it uses itself', () => {
  const focused = (tagName, type, id) => ({ tagName, type, id });
  const page = focused('BODY');
  const slider = focused('INPUT', 'range');
  const box = focused('INPUT', 'checkbox');
  const button = focused('BUTTON', 'submit');
  assert.equal(shortcut(' ', page), 'play');
  assert.equal(shortcut('ArrowLeft', slider), null);
  assert.equal(shortcut('ArrowLeft', focused('INPUT', 'range', 'scrub')), 'back');
  assert.equal(shortcut('h', focused('INPUT', 'color')), 'panel');
  assert.equal(shortcut(' ', focused('INPUT', 'color')), null);
  assert.equal(shortcut(' ', slider), 'play');
  assert.equal(shortcut('b', box), 'split');
  assert.equal(shortcut(' ', box), null);
  assert.equal(shortcut(' ', button), null);
  assert.equal(shortcut('ArrowLeft', button), 'back');
  const fields = [
    focused('INPUT', 'text'),
    focused('SELECT', 'select-one'),
    focused('TEXTAREA', 'textarea'),
  ];
  for (const field of fields) assert.equal(shortcut('s', field), null, field.tagName);
});

// Draws a test picture, shade(x, width) giving each pixel's brightness.
// Glyphs start out of range, so a cell a mode never writes shows up.
function draw(mode, colorMode, shade, settings) {
  const cols = 8;
  const rows = 4;
  const s = {
    ...DEFAULTS,
    _rampStr: RAMPS.standard,
    colorMode,
    edgeFill: 'dim',
    matrixVideo: 1,
    matrixDensity: 1,
    ...settings,
  };
  const chars = mode.charset(s);
  const [sx, sy] = mode.sub(s, 8, 16);
  const width = cols * sx;
  const pixels = Float32Array.from({ length: width * rows * sy }, (_, i) =>
    shade(i % width, width),
  );
  const grid = { ...emptyGrid(cols, rows), aux: new Uint8Array(cols * rows) };
  grid.glyph.fill(0xffff);

  const white = (r, g, b, t, x, y, out, i) => out.set([255, 255, 255], i);
  const source = (r, g, b, t, x, y, out, i) => out.set([r * 255, g * 255, b * 255], i);
  // glyph n is inked in proportion to n, for the modes that sort or match by ink
  const ink = (i) => Math.floor(i / 6) / (chars.length - 1);
  const testAtlas = {
    cps: chars,
    count: chars.length,
    index: new Map(chars.map((c, i) => [c, i])),
    coverage: chars.map((_, i) => i),
    features: Float32Array.from({ length: chars.length * 6 }, (_, i) => ink(i)),
    cellW: 8,
    cellH: 16,
  };

  mode.render({
    img: { R: pixels, G: pixels, B: pixels, L: pixels, w: cols * sx, h: rows * sy },
    cols,
    rows,
    sx,
    sy,
    s,
    grid,
    state: {},
    atlas: testAtlas,
    colorize: colorMode === 'mono' ? white : source,
  });
  return { grid, chars };
}

// a quadrant glyph's number has one bit for each lit quarter of the cell
function litQuarters(colorMode, brailleBias) {
  const s = { ...DEFAULTS, colorMode, brailleBias, blockRes: 'q' };
  const chars = modes.quadrant.charset(s);
  const shades = new Float32Array([0.2, 0.4, 0.6, 0.8]);
  const grid = emptyGrid(1, 1);
  modes.quadrant.render({
    img: { R: shades, G: shades, B: shades, L: shades, w: 2, h: 2 },
    cols: 1,
    rows: 1,
    sx: 2,
    sy: 2,
    s,
    grid,
    state: {},
    atlas: { index: new Map(chars.map((c, i) => [c, i])) },
    colorize: () => {},
  });
  return grid.glyph[0].toString(2).replaceAll('0', '').length;
}

test('a higher dot bias lights more of each block, in colour as in one colour', () => {
  for (const colorMode of ['mono', 'original']) {
    assert.ok(litQuarters(colorMode, 0.4) > litQuarters(colorMode, 0), colorMode);
  }
});

test('a preset cannot be saved under a built-in name', () => {
  assert.throws(() => saveUserPreset('Default', DEFAULTS), /built-in preset/);
});

test('settings files are read, and other JSON is refused', () => {
  assert.equal(parseSettings('{"cols": 90}').cols, 90);
  assert.equal(parseSettings('{}').cols, DEFAULTS.cols);
  assert.throws(() => parseSettings('{"name": "something", "version": 2}'), /no ascii-studio/);
  assert.throws(() => parseSettings('not json'), SyntaxError);
});

test('every mode draws black and white differently, with its own characters', (t) => {
  t.mock.method(Math, 'random', () => 0.5); // the matrix rain is random
  for (const [name, mode] of Object.entries(modes)) {
    for (const colorMode of ['mono', 'original']) {
      const [black, white] = [0, 1].map((level) => draw(mode, colorMode, () => level));
      const label = `${name} in ${colorMode}`;
      for (const { grid, chars } of [black, white]) {
        assert.ok(
          grid.glyph.every((g) => g < chars.length),
          label,
        );
      }
      // in one colour, brightness shows in the characters. Mosaic is the exception: one block
      if (colorMode === 'mono' && name !== 'mosaic') {
        assert.notDeepEqual(black.grid.glyph, white.grid.glyph, label);
      } else {
        const colours = ({ grid }) => [grid.fg, grid.bg];
        assert.notDeepEqual(colours(black), colours(white), label);
      }
    }
  }
});

test('dithering and the dot bias are offered exactly where they change the picture', (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  // the shades fall between the levels a mode rounds to, so there is something to dither
  const gradient = (x, width) => (x + 0.4) / width;
  const controls = [
    ['dither', 'none', 'bayer4'],
    ['brailleBias', 0, 0.4],
  ];
  for (const [key, off, on] of controls) {
    const { show } = CONTROLS.find((control) => control.key === key);
    for (const [name, mode] of Object.entries(modes)) {
      for (const colorMode of ['mono', 'original']) {
        const [before, after] = [off, on].map((value) => {
          const { grid } = draw(mode, colorMode, gradient, { mode: name, [key]: value });
          return [grid.glyph, grid.fg, grid.bg, grid.aux];
        });
        const offered = show({ ...DEFAULTS, mode: name, colorMode });
        const label = `${key} on ${name} in ${colorMode}`;
        assert.equal(!isDeepStrictEqual(before, after), offered, label);
      }
    }
  }
});

test('downscaling sizes its reused canvases to exactly what it draws', () => {
  const context = { drawImage: () => {} };
  const canvas = () => ({ width: 4000, height: 4000, getContext: () => context });
  const scratch = [canvas(), canvas()];
  drawScaled(context, {}, [0, 0, 1280, 720], 0, 0, 100, 50, scratch);
  const sizes = scratch.map((c) => [c.width, c.height]);
  // 1280×720 is halved three times, and the third step lands on the first canvas again
  assert.deepEqual(sizes, [
    [160, 90],
    [320, 180],
  ]);
});

test('a .frames file repeats a picture for every frame time it lasts', async () => {
  const writer = new FramesWriter(24);
  writer.add('a', 3);
  writer.add('b');
  assert.equal(writer.count, 4);
  assert.equal(await writer.blob().text(), 'ASCIIWALL 24\na\n\f\na\n\f\na\n\f\nb\n');
});

// one cell whose upper half is brighter than its lower half, in greys
function twoTone(mode, settings) {
  const s = { ...DEFAULTS, colorMode: 'original', bg: '#010203', ...settings };
  const shades = new Float32Array([0.8, 0.8, 0.2, 0.2]);
  const [sx, sy] = mode.sub(s);
  const pixels = sx === 1 ? shades.filter((_, i) => i % 2) : shades;
  const chars = mode.charset(s);
  const grid = emptyGrid(1, 1);
  const textAtlas = { cps: chars, index: new Map(chars.map((c, i) => [c, i])) };
  mode.render({
    img: { R: pixels, G: pixels, B: pixels, L: pixels, w: sx, h: sy },
    cols: 1,
    rows: 1,
    sx,
    sy,
    s,
    grid,
    state: {},
    atlas: textAtlas,
    colorize: (r, g, b, t, x, y, out, i) => out.set([r * 255, g * 255, b * 255], i),
  });
  fillBackground(grid, s);
  return {
    ansi: gridToText(grid, textAtlas, { ansi: true }),
    html: gridToHTML(grid, textAtlas, s),
  };
}

test('ANSI and HTML keep the backgrounds that are half of a block picture', () => {
  for (const name of ['halfblock', 'quadrant']) {
    for (const bgMode of ['solid', 'transparent']) {
      const { ansi, html } = twoTone(modes[name], { bgMode });
      const label = `${name} on ${bgMode}`;
      assert.equal(ansi, '\x1b[38;2;204;204;204;48;2;51;51;51m▀\x1b[0m', label);
      assert.match(html, /color:rgb\(204,204,204\);background:rgb\(51,51,51\)">▀</, label);
    }
  }
});

test('ANSI and HTML leave out a background that is the same everywhere', () => {
  // in one colour the bright half is drawn and the rest is just the page
  for (const bgMode of ['solid', 'transparent']) {
    const { ansi, html } = twoTone(modes.halfblock, { colorMode: 'mono', bgMode });
    assert.equal(ansi, '\x1b[38;2;255;255;255m▀\x1b[0m', bgMode);
    assert.match(html, /<span style="color:rgb\(255,255,255\)">▀</, bgMode);
  }
});

test('the dimmed cell background goes into ANSI and HTML', () => {
  const { ansi, html } = twoTone(modes.halfblock, {
    colorMode: 'mono',
    bgMode: 'cell',
    bgDim: 0.2,
  });
  assert.equal(ansi, '\x1b[38;2;255;255;255;48;2;51;51;51m▀\x1b[0m');
  assert.match(html, /background:rgb\(51,51,51\)">▀</);
});

test('an export has one frame per frame time, less the ones the loop fade takes', () => {
  assert.deepEqual(planFrames(5, 12), { total: 60, fade: 0, count: 60 });
  assert.deepEqual(planFrames(2.05, 10), { total: 20, fade: 0, count: 20 });
  // 0.58 * 50 computes to just under 29
  assert.equal(planFrames(0.58, 50).count, 29);
  assert.equal(planFrames(0, 30).count, 1);
  assert.deepEqual(planFrames(10, 10, 1.5), { total: 100, fade: 15, count: 85 });
  // a fade longer than half the clip would run out of frames to mix in
  assert.deepEqual(planFrames(1, 10, 3), { total: 10, fade: 5, count: 5 });
});

test('a video without a known length is refused instead of exported for ever', () => {
  assert.throws(() => planFrames(Infinity, 30), /how long it is/);
});

test('the loop fade starts on the frame after the last one and ends on its own frames', () => {
  const plan = planFrames(10, 10, 0.4);
  // the export ends on frame 95, so it has to start again on 96
  assert.equal(plan.count, 96);
  const fades = [0, 1, 2, 3, 4].map((k) => fadeAt(k, plan));
  assert.deepEqual(fades, [
    { frame: 96, alpha: 1 },
    { frame: 97, alpha: 0.75 },
    { frame: 98, alpha: 0.5 },
    { frame: 99, alpha: 0.25 },
    null,
  ]);
});

test('a webcam picture lasts until the recording has caught up with the clock', () => {
  // at 10 fps frame 3 is due after 300 ms
  assert.equal(slotsDue(3, 50, 300, 10), 1);
  assert.equal(slotsDue(3, 50, 399, 10), 1);
  assert.equal(slotsDue(3, 50, 620, 10), 4);
  // a timer may fire early, and the last picture must not run past the end
  assert.equal(slotsDue(3, 50, 299, 10), 1);
  assert.equal(slotsDue(48, 50, 9000, 10), 2);
});

// Stands in for the 2D canvas of the GIF writer: draws over what is there, as a browser does.
function fakeCanvas() {
  const canvas = { width: 0, height: 0 };
  let pixels;
  const at = (i) => pixels.subarray(i * 4, i * 4 + 4);
  const context = {
    fillRect() {
      for (let i = 0; i < canvas.width * canvas.height; i++) at(i).set([0, 0, 0, 255]);
    },
    drawImage(source) {
      source.forEach((colour, i) => colour && at(i).set(colour));
    },
    getImageData: () => ({ data: pixels }),
  };
  canvas.getContext = () => {
    pixels = new Uint8ClampedArray(canvas.width * canvas.height * 4);
    return context;
  };
  return { canvas, shown: () => Array.from(pixels) };
}

test('a GIF frame does not show the one before through its transparent parts', (t) => {
  const { canvas, shown } = fakeCanvas();
  globalThis.document = { createElement: () => canvas };
  t.after(() => delete globalThis.document);
  const white = [255, 255, 255, 255];
  const black = [0, 0, 0, 255];
  const writer = new GifWriter(2, 1, 10);
  writer.add([white, null]);
  assert.deepEqual(shown(), [...white, ...black]);
  writer.add([null, white]);
  assert.deepEqual(shown(), [...black, ...white]);
});

/** The delay of every frame of a GIF, in hundredths of a second. */
function gifDelays(bytes) {
  const delays = [];
  for (let i = 0; i < bytes.length - 7; i++) {
    // a graphic control extension: 21 F9 04, flags, then the delay
    const found = bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4;
    if (found) delays.push(bytes[i + 4] + bytes[i + 5] * 256);
  }
  return delays;
}

test('a GIF plays at the fps it was made for, long pictures included', async (t) => {
  globalThis.document = { createElement: () => fakeCanvas().canvas };
  t.after(() => delete globalThis.document);
  const record = async (fps, slots) => {
    const writer = new GifWriter(2, 1, fps);
    for (const lasting of slots) writer.add([], lasting);
    return gifDelays(new Uint8Array(await writer.blob().arrayBuffer()));
  };
  assert.deepEqual(await record(12, [1, 1, 1, 1, 1, 1]), [8, 9, 8, 8, 9, 8]);
  assert.deepEqual(await record(30, [1, 1, 1, 3]), [3, 4, 3, 10]);
});

test('a crossfade video that does not load says so', async (t) => {
  const video = {};
  globalThis.document = { createElement: () => video };
  t.after(() => delete globalThis.document);
  const loading = new Source({ src: 'blob:clip' }).tailVideo();
  video.onerror({ type: 'error' });
  await assert.rejects(loading, /second copy of the video/);
});
