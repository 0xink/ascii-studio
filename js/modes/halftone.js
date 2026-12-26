// Halftone: one dot per cell, area proportional to tone (drawn by the GPU).
import { quantize } from '../dither.js';
import { cps, cellAvg, cellField } from './common.js';

const TEXT = cps(' .·•●');

export default {
  shape: 1,
  sub: () => [1, 1],
  charset: () => TEXT,
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize, state } = c;
    const idx = TEXT.map((cp) => atlas.index.get(cp));
    const field = (state.field = cellField(img, cols, rows, sx, sy, state.field));
    const LV = 9;
    const q =
      s.dither !== 'none'
        ? (state.q = quantize(field, cols, rows, LV, s.dither, s.ditherStrength, state.q))
        : null;
    const a = [0, 0, 0, 0];
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        cellAvg(img, x, y, sx, sy, a);
        const t = q ? q[i] / (LV - 1) : field[i];
        grid.tone[i] = t;
        grid.aux[i] = Math.round(Math.sqrt(Math.max(0, t)) * 255); // radius ∝ sqrt(area)
        grid.glyph[i] = idx[Math.min(TEXT.length - 1, Math.round(t * (TEXT.length - 1)))];
        colorize(a[0], a[1], a[2], Math.max(t, 0.0001), x, y, grid.fg, i * 4);
        grid.fg[i * 4 + 3] = 255;
      }
  },
};
