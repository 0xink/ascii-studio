// Unit tests for the pure parts of the pipeline. No browser and no dependencies: `node --test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, START, RAMPS, sanitize } from '../js/state.js';
import { quantize } from '../js/dither.js';
import { hexToRgb, rgbToHex, oklab, luma } from '../js/color.js';
import { boxBlur } from '../js/preprocess.js';
import { layout } from '../js/pipeline.js';
import { BUILTIN, resolvePreset, diff } from '../js/presets.js';
import ramp from '../js/modes/ramp.js';
import { modes } from '../js/modes/index.js';
import { gridToText, gridToHTML } from '../js/export/frames.js';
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

test('every built-in preset survives a save/load round trip', () => {
  for (const name of Object.keys(BUILTIN)) {
    const s = resolvePreset(name);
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
  tone: new Float32Array(cols * rows),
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
});

test('shortcuts leave keys to the control that has focus', () => {
  const focused = (tag) => ({ matches: (selector) => selector.split(', ').includes(tag) });
  assert.equal(shortcut(' ', focused('body')), 'play');
  assert.equal(shortcut('ArrowLeft', focused('button')), 'back');
  assert.equal(shortcut(' ', focused('button')), null);
  for (const tag of ['input', 'select', 'textarea'])
    assert.equal(shortcut('s', focused(tag)), null, tag);
});

// Draws one flat brightness. Glyphs start out of range, so a cell a mode never writes shows up.
function drawFlat(mode, level, colorMode) {
  const cols = 8;
  const rows = 4;
  const s = {
    ...DEFAULTS,
    _rampStr: RAMPS.standard,
    colorMode,
    edgeFill: 'dim',
    matrixVideo: 1,
    matrixDensity: 1,
  };
  const chars = mode.charset(s);
  const [sx, sy] = mode.sub(s, 8, 16);
  const pixels = new Float32Array(cols * sx * rows * sy).fill(level);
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

test('every mode draws black and white differently, with its own characters', (t) => {
  t.mock.method(Math, 'random', () => 0.5); // the matrix rain is random
  for (const [name, mode] of Object.entries(modes)) {
    for (const colorMode of ['mono', 'original']) {
      const [black, white] = [0, 1].map((level) => drawFlat(mode, level, colorMode));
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
