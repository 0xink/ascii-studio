// Hatching: tone → layered line patterns (procedural glyphs that join across cells).
import { quantize } from '../dither.js';
import { HATCH_BASE } from '../atlas.js';
import { cellAvg, cellField } from './common.js';

const LEVELS = 8;
const CPS = Array.from({ length: LEVELS }, (_, i) => HATCH_BASE + i);

export default {
  shape: 0,
  sub: () => [1, 1],
  charset: () => CPS,
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize, state } = c;
    const idx = CPS.map((cp) => atlas.index.get(cp));
    const field = (state.field = cellField(img, cols, rows, sx, sy, state.field));
    const q = (state.q = quantize(field, cols, rows, LEVELS, s.dither, s.ditherStrength, state.q));
    const a = [0, 0, 0, 0];
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        cellAvg(img, x, y, sx, sy, a);
        grid.glyph[i] = idx[q[i]];
        grid.tone[i] = a[3];
        colorize(a[0], a[1], a[2], a[3], x, y, grid.fg, i * 4);
        grid.fg[i * 4 + 3] = 255;
      }
  },
};
