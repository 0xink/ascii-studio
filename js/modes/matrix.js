// Matrix-style digital rain whose brightness is modulated by the video.
import { hexToRgb } from '../color.js';
import { cps, cellAvg } from './common.js';

const SETS = {
  kana: () => [...Array.from({ length: 56 }, (_, i) => 0xff66 + i), ...cps('0123456789')],
  digits: () => cps('0123456789'),
  binary: () => cps('01'),
  ascii: () => Array.from({ length: 94 }, (_, i) => 33 + i),
};

const trail0 = (s) => s.matrixTrail;

export default {
  shape: 0,
  animated: true,
  sub: () => [1, 1],
  charset: (s) => [32, ...(SETS[s.matrixChars] || SETS.kana)()],
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize, state } = c;
    const n = cols * rows;
    const G = atlas.count;
    if (!state.drops || state.cols !== cols || state.rows !== rows) {
      state.cols = cols;
      state.rows = rows;
      state.drops = Array.from({ length: cols }, () => []);
      state.glyphs = new Uint16Array(n).map(() => 1 + Math.floor(Math.random() * (G - 1)));
      state.inten = new Float32Array(n);
      state.head = new Uint8Array(n);
      // pre-seed drops across the whole screen so the rain is full from the first frame
      for (let x = 0; x < cols; x++)
        if (Math.random() < s.matrixDensity)
          state.drops[x].push({
            y: Math.random() * rows * 1.3,
            v: s.matrixSpeed * (0.4 + Math.random()),
            len: trail0(s) * (0.5 + Math.random()),
          });
    }
    const { drops, glyphs, inten, head } = state;
    inten.fill(0);
    head.fill(0);
    const trail = s.matrixTrail;
    for (let x = 0; x < cols; x++) {
      const col = drops[x];
      if (col.length < 3 && Math.random() < s.matrixDensity * 0.08)
        col.push({
          y: -Math.random() * rows * 0.3,
          v: s.matrixSpeed * (0.4 + Math.random()),
          len: trail * (0.5 + Math.random()),
        });
      for (let d = col.length - 1; d >= 0; d--) {
        const dr = col[d];
        const oy = Math.floor(dr.y);
        dr.y += dr.v;
        const hy = Math.floor(dr.y);
        if (hy !== oy && hy >= 0 && hy < rows)
          glyphs[hy * cols + x] = 1 + Math.floor(Math.random() * (G - 1));
        if (hy - dr.len > rows) {
          col.splice(d, 1);
          continue;
        }
        for (let k = 0; k < dr.len; k++) {
          const yy = hy - k;
          if (yy < 0 || yy >= rows) continue;
          const i = yy * cols + x;
          const v = 1 - k / dr.len;
          if (v > inten[i]) inten[i] = v;
          if (k === 0) head[i] = 1;
        }
      }
    }
    for (let i = 0; i < n; i++)
      if (Math.random() < 0.015) glyphs[i] = 1 + Math.floor(Math.random() * (G - 1));
    const fg = hexToRgb(s.fg);
    const a = [0, 0, 0, 0];
    const vi = s.matrixVideo;
    const mono = s.colorMode === 'mono';
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        cellAvg(img, x, y, sx, sy, a);
        const t = inten[i] * (1 - vi + vi * Math.min(1, a[3] * 1.6));
        grid.tone[i] = t;
        grid.glyph[i] = t > 0.02 ? glyphs[i] : 0;
        if (mono) {
          const hw = head[i] ? 0.75 : 0;
          for (let k = 0; k < 3; k++)
            grid.fg[i * 4 + k] = Math.min(255, (fg[k] * (1 - hw) + 255 * hw) * t * s.colorGain);
        } else {
          colorize(a[0] * t, a[1] * t, a[2] * t, t, x, y, grid.fg, i * 4);
          if (head[i])
            for (let k = 0; k < 3; k++) grid.fg[i * 4 + k] = grid.fg[i * 4 + k] * 0.4 + 153;
        }
        grid.fg[i * 4 + 3] = 255;
      }
  },
};
