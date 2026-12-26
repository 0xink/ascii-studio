// Mosaic: solid coloured tiles (drawn by the GPU with gap + rounding).
import { cps, cellAvg } from './common.js';
import { hexToRgb } from '../color.js';

export default {
  shape: 2,
  sub: () => [1, 1],
  charset: () => cps(' █'),
  render(c) {
    const { img, cols, rows, sx, sy, s, atlas, grid, colorize } = c;
    const full = atlas.index.get(0x2588);
    const fg = hexToRgb(s.fg);
    const a = [0, 0, 0, 0];
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++) {
        cellAvg(img, x, y, sx, sy, a);
        grid.glyph[i] = full;
        grid.tone[i] = a[3];
        grid.aux[i] = 255;
        if (s.colorMode === 'mono') {
          for (let k = 0; k < 3; k++)
            grid.fg[i * 4 + k] = Math.min(255, fg[k] * a[3] * s.colorGain);
        } else colorize(a[0], a[1], a[2], a[3], x, y, grid.fg, i * 4);
        grid.fg[i * 4 + 3] = 255;
      }
  },
};
