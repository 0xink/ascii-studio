// Unit tests for the pure parts of the pipeline. No browser and no dependencies: `node --test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, START, sanitize } from '../js/state.js';
import { quantize } from '../js/dither.js';
import { hexToRgb, rgbToHex, oklab, luma } from '../js/color.js';
import { boxBlur } from '../js/preprocess.js';
import { layout } from '../js/pipeline.js';
import { BUILTIN, resolvePreset, diff } from '../js/presets.js';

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

test('hex colours round-trip', () => {
  assert.equal(rgbToHex(...hexToRgb('#1a2b3c')), '#1a2b3c');
});

test('Oklab lightness and luma run from black to white', () => {
  assert.ok(Math.abs(oklab(0, 0, 0)[0]) < 1e-6);
  assert.ok(Math.abs(oklab(1, 1, 1)[0] - 1) < 1e-3);
  assert.ok(Math.abs(luma(1, 1, 1) - 1) < 1e-9);
});

test('dithering only emits valid levels and keeps average brightness', () => {
  const w = 32, h = 32;
  const flat = new Float32Array(w * h).fill(0.5);
  for (const method of ['fs', 'bayer4']) {
    const out = quantize(flat.slice(), w, h, 2, method);
    assert.equal(out.length, w * h);
    assert.ok(out.every((v) => v === 0 || v === 1), method);
    const mean = out.reduce((a, v) => a + v, 0) / out.length;
    assert.ok(Math.abs(mean - 0.5) < 0.08, `${method} mean ${mean}`);
  }
});

test('box blur leaves a flat image flat', () => {
  const c = new Float32Array(64).fill(0.25);
  boxBlur(c, 8, 8, 2, new Float32Array(64));
  assert.ok(c.every((v) => Math.abs(v - 0.25) < 1e-6));
});

test('auto rows keep the source aspect ratio', () => {
  const { cols, rows } = layout({ ...DEFAULTS, cols: 160, cellW: 8, cellH: 16 }, 1920, 1080);
  assert.equal(cols, 160);
  assert.equal(rows, 45);
});
