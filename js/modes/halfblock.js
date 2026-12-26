// Half-block ▀: top half = fg colour, bottom half = bg colour → double vertical resolution.
// In mono colour mode the two halves are dithered on/off instead.
import { quantize } from '../dither.js';
import { cps } from './common.js';

const BLOCKS = cps(' ▀▄█');

export default {
  shape: 0,
  sub: () => [1, 2],
  charset: () => BLOCKS,
  render(c) {
    const { img, cols, rows, s, atlas, grid, colorize, state } = c;
    const { R, G, B, L, w } = img;
    const idx = BLOCKS.map((cp) => atlas.index.get(cp));
    if (s.colorMode === 'mono') {
      const n = cols * rows * 2;
      if (!state.v || state.v.length !== n) state.v = new Float32Array(n);
      for (let i = 0; i < n; i++) state.v[i] = L[i] + s.brailleBias;
      const q = (state.q = quantize(
        state.v,
        cols,
        rows * 2,
        2,
        s.dither,
        s.ditherStrength,
        state.q,
      ));
      for (let y = 0, i = 0; y < rows; y++)
        for (let x = 0; x < cols; x++, i++) {
          const t = q[y * 2 * w + x];
          const b = q[(y * 2 + 1) * w + x];
          grid.glyph[i] = idx[t | (b << 1)];
          colorize(1, 1, 1, 1, x, y, grid.fg, i * 4);
          grid.fg[i * 4 + 3] = 255;
        }
      return;
    }
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        const t = y * 2 * w + x;
        const b = (y * 2 + 1) * w + x;
        grid.glyph[i] = idx[1];
        colorize(R[t], G[t], B[t], L[t], x, y * 2, grid.fg, i * 4);
        colorize(R[b], G[b], B[b], L[b], x, y * 2 + 1, grid.bg, i * 4);
        grid.fg[i * 4 + 3] = 255;
        grid.bg[i * 4 + 3] = 255;
      }
  },
};
