// Classic brightness → character ramp, with optional dithering and hysteresis.
import { quantize } from '../dither.js';
import { cps, cellAvg, cellField, rampCps, sortedRamp, applyHysteresis } from './common.js';

export default {
  shape: 0,
  sub: () => [1, 1],
  charset: (s) => rampCps(s),
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize, state } = c;
    const ramp = sortedRamp(s, atlas).map((cp) => atlas.index.get(cp));
    const levels = ramp.length;
    const field = (state.field = cellField(img, cols, rows, sx, sy, state.field));
    const q = (state.q = quantize(field, cols, rows, levels, s.dither, s.ditherStrength, state.q));
    applyHysteresis(state, 'prevQ', field, levels, q, levels - 1, s.dither === 'none' || s.dither.startsWith('bayer') || s.dither === 'r2' || s.dither === 'ign' ? s.hysteresis : 0);
    const a = [0, 0, 0, 0];
    for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
      cellAvg(img, x, y, sx, sy, a);
      grid.glyph[i] = ramp[q[i]];
      grid.tone[i] = a[3];
      colorize(a[0], a[1], a[2], a[3], x, y, grid.fg, i * 4);
      grid.fg[i * 4 + 3] = 255;
    }
  },
};
