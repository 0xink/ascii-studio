// Braille: 2×4 dots per cell, each dot on/off via thresholding/dithering — the highest detail.
import { quantize } from '../dither.js';
import { cellAvg } from './common.js';

const BIT = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
]; // [row][col]
const ALL = Array.from({ length: 256 }, (_, b) => 0x2800 + b);

export default {
  shape: 0,
  sub: () => [2, 4],
  charset: () => ALL,
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize, state } = c;
    const { L, w, h } = img;
    if (!state.v || state.v.length !== w * h) state.v = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) state.v[i] = L[i] + s.brailleBias;
    const q = (state.q = quantize(state.v, w, h, 2, s.dither, s.ditherStrength, state.q));
    const base = atlas.index.get(0x2800);
    const a = [0, 0, 0, 0];
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        let bits = 0;
        for (let r = 0; r < 4; r++)
          for (let cc = 0; cc < 2; cc++) if (q[(y * 4 + r) * w + x * 2 + cc]) bits |= BIT[r][cc];
        grid.glyph[i] = base + bits; // charset is 0x2800..0x28FF in order
        cellAvg(img, x, y, sx, sy, a);
        grid.tone[i] = a[3];
        colorize(a[0], a[1], a[2], Math.max(a[3], 0.5), x, y, grid.fg, i * 4);
        grid.fg[i * 4 + 3] = 255;
      }
  },
};
