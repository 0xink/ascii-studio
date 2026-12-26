// Shape matching: choose the glyph whose 2×3 ink layout best matches the cell's 2×3 luminance.
import { FEAT_W, FEAT_H, FEAT_N } from '../atlas.js';
import { cps, uniq, cellAvg } from './common.js';

const SETS = {
  ascii: () => Array.from({ length: 95 }, (_, i) => 32 + i),
  alnum: () => cps(' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'),
  symbols: () => cps(' .,:;\'`"-_=+*/\\|()[]{}<>^~!?#%&@$'),
  blocks: () => [...Array.from({ length: 95 }, (_, i) => 32 + i), ...cps('▀▄█▌▐▖▗▘▝▚▞▙▛▜▟')],
};
const Q = 8; // quantisation levels per feature -> 8^6 = 262144 LUT entries, filled lazily

export default {
  shape: 0,
  sub: () => [FEAT_W, FEAT_H],
  charset: (s) => uniq((SETS[s.shapeSet] || SETS.ascii)()),
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize } = c;
    if (!atlas.shapeLut) {
      atlas.shapeLut = new Int16Array(Q ** FEAT_N).fill(-1);
      let mx = 0;
      for (const v of atlas.features) mx = Math.max(mx, v);
      atlas.normFeat = atlas.features.map((v) => v / (mx || 1));
    }
    const lut = atlas.shapeLut;
    const nf = atlas.normFeat;
    const G = atlas.count;
    const { L, w } = img;
    const a = [0, 0, 0, 0];
    const v = new Float32Array(FEAT_N);
    const con = s.shapeContrast;
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        cellAvg(img, x, y, sx, sy, a);
        let key = 0;
        for (let k = 0; k < FEAT_N; k++) {
          const ry = Math.floor(k / FEAT_W);
          const rx = k % FEAT_W;
          let val = L[(y * sy + ry) * w + x * sx + rx];
          val = (val - a[3]) * con + a[3];
          const qv = Math.min(Q - 1, Math.max(0, Math.round(val * (Q - 1))));
          key = key * Q + qv;
        }
        let g = lut[key];
        if (g < 0) {
          let kk = key;
          for (let k = FEAT_N - 1; k >= 0; k--) {
            v[k] = (kk % Q) / (Q - 1);
            kk = Math.floor(kk / Q);
          }
          let bd = Infinity;
          let vm = 0;
          for (let k = 0; k < FEAT_N; k++) vm += v[k];
          vm /= FEAT_N;
          for (let gi = 0; gi < G; gi++) {
            // shape error + a term that keeps the overall ink close to the cell's tone
            let d = 0;
            let gm = 0;
            for (let k = 0; k < FEAT_N; k++) {
              const g2 = nf[gi * FEAT_N + k];
              const e = v[k] - g2;
              d += e * e;
              gm += g2;
            }
            gm /= FEAT_N;
            d += (vm - gm) * (vm - gm) * FEAT_N * 1.5;
            if (d < bd) {
              bd = d;
              g = gi;
            }
          }
          lut[key] = g;
        }
        grid.glyph[i] = g;
        grid.tone[i] = a[3];
        colorize(a[0], a[1], a[2], a[3], x, y, grid.fg, i * 4);
        grid.fg[i * 4 + 3] = 255;
      }
  },
};
