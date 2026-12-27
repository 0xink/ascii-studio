// Source → sample canvas → preprocess → mode → colour → background → grid.
import { RAMPS } from './state.js';
import { buildAtlas } from './atlas.js';
import { Preprocessor } from './preprocess.js';
import { makeColorizer, hexToRgb } from './color.js';
import { modes } from './modes/index.js';
import { uniq } from './modes/common.js';

export function sourceSize(src) {
  if (!src) return [0, 0];
  return [
    src.videoWidth || src.naturalWidth || src.width || 0,
    src.videoHeight || src.naturalHeight || src.height || 0,
  ];
}

/** Grid size and the source→grid mapping. Rects: src in source px, dst in 0..1 of the grid. */
export function layout(s, srcW, srcH) {
  const cols = Math.round(s.cols);
  // zoom/pan picks a region of the source first; everything below works on that region
  const z = Math.max(1, s.zoom || 1);
  const bw = srcW / z;
  const bh = srcH / z;
  const bx = (srcW - bw) * (0.5 + (s.panX || 0) / 2);
  const by = (srcH - bh) * (0.5 + (s.panY || 0) / 2);
  let rows;
  let src = [bx, by, bw, bh];
  let dst = [0, 0, 1, 1];
  if (s.rowsMode === 'auto' || !srcW) {
    rows = Math.max(1, Math.round((cols * s.cellW * bh) / (s.cellH * bw || 1)));
  } else {
    rows = Math.round(s.rows);
    const gridAR = (cols * s.cellW) / (rows * s.cellH);
    const srcAR = bw / bh;
    if (s.fit === 'cover') {
      if (srcAR > gridAR) {
        const w = bh * gridAR;
        src = [bx + (bw - w) / 2, by, w, bh];
      } else {
        const h = bw / gridAR;
        src = [bx, by + (bh - h) / 2, bw, h];
      }
    } else if (s.fit === 'contain') {
      if (srcAR > gridAR) {
        const h = gridAR / srcAR;
        dst = [0, (1 - h) / 2, 1, h];
      } else {
        const w = srcAR / gridAR;
        dst = [(1 - w) / 2, 0, w, 1];
      }
    }
  }
  return { cols, rows: Math.max(1, Math.min(rows, 1000)), src, dst };
}

/** Draw a source rect into a target canvas region with stepwise halving (area-like downscale). */
export function drawScaled(ctx, src, [sx, sy, sw, sh], dx, dy, dw, dh, scratch) {
  let cur = src;
  let cx = sx;
  let cy = sy;
  let cw = sw;
  let ch = sh;
  let step = 0;
  while (cw / 2 > dw * 1.5 && ch / 2 > dh * 1.5 && step < 5) {
    const c = scratch[step % 2];
    const nw = Math.max(1, Math.round(cw / 2));
    const nh = Math.max(1, Math.round(ch / 2));
    // sizing also wipes the reused canvas. It must fit exactly, or the smoothing of the next
    // step blends the edges with the empty space around them
    c.width = nw;
    c.height = nh;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
    cur = c;
    cx = 0;
    cy = 0;
    cw = nw;
    ch = nh;
    step++;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cur, cx, cy, cw, ch, dx, dy, dw, dh);
}

/**
 * Colours the backgrounds the mode left open. `grid.cellBg` then says whether the backgrounds
 * are part of the picture, so the text exports know to keep them.
 */
export function fillBackground(grid, s) {
  const [r, g, b] = hexToRgb(s.bg);
  const { fg, bg } = grid;
  grid.cellBg = s.bgMode === 'cell';
  for (let o = 0; o < bg.length; o += 4) {
    if (bg[o + 3] === 255) {
      grid.cellBg = true;
      continue;
    }
    if (s.bgMode === 'solid') {
      bg[o] = r;
      bg[o + 1] = g;
      bg[o + 2] = b;
      bg[o + 3] = 255;
    } else if (s.bgMode === 'cell') {
      const k = s.bgDim;
      bg[o] = fg[o] * k;
      bg[o + 1] = fg[o + 1] * k;
      bg[o + 2] = fg[o + 2] * k;
      bg[o + 3] = 255;
    } else {
      bg[o + 3] = 0;
    }
  }
}

export class Pipeline {
  constructor() {
    this.sample = document.createElement('canvas');
    this.sctx = this.sample.getContext('2d', { willReadFrequently: true });
    this.scratch = [document.createElement('canvas'), document.createElement('canvas')];
    this.pre = new Preprocessor();
    this.modeState = {};
    this.lastMode = null;
    this.timings = {};
  }

  reset() {
    this.pre.reset();
    this.modeState = {};
  }

  /**
   * @param src video / image / canvas element
   * @param s settings
   * @param blend optional { src, alpha } — second source cross-faded in (seamless loop export)
   */
  process(src, s, blend) {
    const t0 = performance.now();
    const [srcW, srcH] = sourceSize(src);
    const lay = layout(s, srcW, srcH);
    const { cols, rows } = lay;
    const mode = modes[s.mode] || modes.ramp;
    if (s.mode !== this.lastMode) {
      this.modeState = {};
      this.lastMode = s.mode;
    }
    const ss = {
      ...s,
      _rampStr: s.ramp === 'custom' ? s.customRamp : RAMPS[s.ramp] || RAMPS.standard,
    };

    const charset = uniq(mode.charset(ss));
    const atlas = buildAtlas(charset, ss);
    const [subX, subY] = mode.sub(ss, s.cellW, s.cellH);
    const W = cols * subX;
    const H = rows * subY;
    if (this.sample.width !== W || this.sample.height !== H) {
      this.sample.width = W;
      this.sample.height = H;
    }
    const c = this.sctx;
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    const [dx, dy, dw, dh] = lay.dst;
    if (srcW) drawScaled(c, src, lay.src, dx * W, dy * H, dw * W, dh * H, this.scratch);
    if (blend && blend.alpha > 0) {
      c.globalAlpha = blend.alpha;
      drawScaled(c, blend.src, lay.src, dx * W, dy * H, dw * W, dh * H, this.scratch);
      c.globalAlpha = 1;
    }
    const t1 = performance.now();
    const img = this.pre.run(c.getImageData(0, 0, W, H), s);
    this.lastImg = img;
    const t2 = performance.now();

    const n = cols * rows;
    let grid = this.grid;
    if (!grid || grid.cols !== cols || grid.rows !== rows) {
      grid = this.grid = {
        cols,
        rows,
        glyph: new Uint16Array(n),
        fg: new Uint8Array(n * 4),
        bg: new Uint8Array(n * 4),
        aux: new Uint8Array(n),
      };
    }
    grid.bg.fill(0);
    grid.aux.fill(255);
    const colorize = makeColorizer(s);
    mode.render({
      img,
      cols,
      rows,
      sx: subX,
      sy: subY,
      s: ss,
      atlas,
      grid,
      colorize,
      state: this.modeState,
    });

    fillBackground(grid, s);
    const t3 = performance.now();
    this.timings = { sample: t1 - t0, filter: t2 - t1, mode: t3 - t2 };
    return { grid, atlas, shape: mode.shape, animated: !!mode.animated, layout: lay };
  }
}
