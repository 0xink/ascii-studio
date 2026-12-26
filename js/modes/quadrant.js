// Quadrant (2×2) / sextant (2×3) blocks: each cell split into a fg and bg colour group.
import { quantize } from '../dither.js';
import { sextantCp } from '../atlas.js';
import { luma } from '../color.js';
import { cps } from './common.js';

const QUAD = cps(' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'); // index = bits (1=TL 2=TR 4=BL 8=BR)
const SEXT = Array.from({ length: 64 }, (_, b) => sextantCp(b));

export default {
  shape: 0,
  sub: (s) => [2, s.blockRes === 's' ? 3 : 2],
  charset: (s) => (s.blockRes === 's' ? SEXT : QUAD),
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize, state } = c;
    const { R, G, B, L, w, h } = img;
    const table = (s.blockRes === 's' ? SEXT : QUAD).map((cp) => atlas.index.get(cp));
    const n = sx * sy;
    // bit k = sub-cell (k % 2, floor(k / 2)) — the same layout for quadrants and sextants
    if (s.colorMode === 'mono') {
      if (!state.v || state.v.length !== w * h) state.v = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) state.v[i] = L[i] + s.brailleBias;
      const q = (state.q = quantize(state.v, w, h, 2, s.dither, s.ditherStrength, state.q));
      for (let y = 0, i = 0; y < rows; y++)
        for (let x = 0; x < cols; x++, i++) {
          let bits = 0;
          for (let k = 0; k < n; k++) {
            const p = (y * sy + (k >> 1)) * w + x * 2 + (k & 1);
            if (q[p]) bits |= 1 << k;
          }
          grid.glyph[i] = table[bits];
          colorize(1, 1, 1, 1, x, y, grid.fg, i * 4);
          grid.fg[i * 4 + 3] = 255;
        }
      return;
    }
    const idx = new Int32Array(n);
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        let mean = 0;
        for (let k = 0; k < n; k++) {
          idx[k] = (y * sy + (k >> 1)) * w + x * 2 + (k & 1);
          mean += L[idx[k]];
        }
        mean /= n;
        const thr = mean - s.brailleBias * 0.5;
        let bits = 0;
        const on = [0, 0, 0, 0];
        const off = [0, 0, 0, 0];
        for (let k = 0; k < n; k++) {
          const p = idx[k];
          const acc = L[p] > thr ? on : off;
          if (acc === on) bits |= 1 << k;
          acc[0] += R[p];
          acc[1] += G[p];
          acc[2] += B[p];
          acc[3]++;
        }
        if (on[3] === 0) {
          bits = (1 << n) - 1;
          on.splice(0, 4, ...off);
        }
        // with every part lit there is nothing else to take the background from
        const rest = off[3] ? off : on;
        grid.glyph[i] = table[bits];
        const onR = on[0] / on[3];
        const onG = on[1] / on[3];
        const onB = on[2] / on[3];
        const restR = rest[0] / rest[3];
        const restG = rest[1] / rest[3];
        const restB = rest[2] / rest[3];
        colorize(onR, onG, onB, luma(onR, onG, onB), x, y, grid.fg, i * 4);
        colorize(restR, restG, restB, luma(restR, restG, restB), x, y, grid.bg, i * 4);
        grid.fg[i * 4 + 3] = 255;
        grid.bg[i * 4 + 3] = 255;
      }
  },
};
