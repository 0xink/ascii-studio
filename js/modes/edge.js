// Edge detection → directional characters, filled with the ramp between edges.
import { sobel } from '../preprocess.js';
import { cps, cellAvg, rampCps, sortedRamp } from './common.js';

const DIR = cps('-/|\\');

export default {
  shape: 0,
  sub: (s, cw, ch) => [2, Math.max(2, Math.min(6, Math.round((2 * ch) / cw)))],
  charset: (s) => [...rampCps(s), ...DIR],
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize, state } = c;
    const { w, h } = img;
    if (!state.gx || state.gx.length !== w * h) {
      state.gx = new Float32Array(w * h);
      state.gy = new Float32Array(w * h);
    }
    sobel(img.L, w, h, state.gx, state.gy);
    const ramp = sortedRamp(s, atlas).map((cp) => atlas.index.get(cp));
    const dirIdx = DIR.map((cp) => atlas.index.get(cp));
    // glyph angle of '/' depends on cell aspect
    const gA = (Math.atan2(atlas.cellH, atlas.cellW) * 180) / Math.PI;
    const centers = [0, gA, 90, 180 - gA];
    const pxW = atlas.cellW / sx;
    const pxH = atlas.cellH / sy; // physical sample spacing
    const a = [0, 0, 0, 0];
    const thr = s.edgeThreshold * s.edgeThreshold;
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        let sxx = 0;
        let syy = 0;
        let sxy = 0;
        for (let yy = 0; yy < sy; yy++)
          for (let xx = 0; xx < sx; xx++) {
            const k = (y * sy + yy) * w + x * sx + xx;
            const gx = (state.gx[k] / pxW) * pxH;
            const gy = -state.gy[k]; // normalise to square units, y up
            sxx += gx * gx;
            syy += gy * gy;
            sxy += gx * gy;
          }
        const n = sx * sy;
        const mag = (sxx + syy) / n;
        cellAvg(img, x, y, sx, sy, a);
        grid.tone[i] = a[3];
        grid.fg[i * 4 + 3] = 255;
        if (mag > thr) {
          const alpha = 0.5 * Math.atan2(2 * sxy, sxx - syy); // gradient orientation
          let phi = ((alpha * 180) / Math.PI + 90 + 360) % 180; // edge orientation
          let best = 0;
          let bd = 1e9;
          for (let k = 0; k < 4; k++) {
            const d = Math.min(Math.abs(phi - centers[k]), 180 - Math.abs(phi - centers[k]));
            if (d < bd) {
              bd = d;
              best = k;
            }
          }
          grid.glyph[i] = dirIdx[best];
          colorize(a[0], a[1], a[2], Math.max(a[3], 0.85), x, y, grid.fg, i * 4);
        } else if (s.edgeFill === 'blank') {
          grid.glyph[i] = atlas.index.get(32) ?? ramp[0];
          colorize(a[0], a[1], a[2], a[3], x, y, grid.fg, i * 4);
        } else {
          const lv = Math.min(ramp.length - 1, Math.round(a[3] * (ramp.length - 1)));
          grid.glyph[i] = ramp[lv];
          colorize(a[0], a[1], a[2], a[3], x, y, grid.fg, i * 4);
          if (s.edgeFill === 'dim') for (let k = 0; k < 3; k++) grid.fg[i * 4 + k] *= 0.4;
        }
      }
  },
};
