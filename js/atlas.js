// Glyph atlas: draws a charset into a canvas (one cellW×cellH tile per glyph), and measures
// each glyph's ink coverage and a 2×3 sub-region feature vector (for shape matching).
// Block elements, shades, sextants, braille and hatch patterns are drawn procedurally so
// they line up perfectly with the cell grid regardless of font.

export const HATCH_BASE = 0xe000; // private-use codepoints for hatch levels
export const FEAT_W = 2;
export const FEAT_H = 3;
export const FEAT_N = FEAT_W * FEAT_H;

const cache = new Map();

export function buildAtlas(cps, { cellW, cellH, font, fontScale, bold, hatchScale = 4 }) {
  const key = [cps.join(','), cellW, cellH, font, fontScale, bold, hatchScale].join('|');
  if (cache.has(key)) return cache.get(key);
  if (cache.size > 12) cache.clear();

  const count = cps.length;
  const cols = Math.max(1, Math.min(count, Math.floor(4096 / cellW)));
  const rows = Math.ceil(count / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  const size = Math.max(4, Math.min(cellH * 0.92, cellW / 0.6) * fontScale);
  ctx.font = `${bold ? 'bold ' : ''}${size.toFixed(1)}px ${quoteFont(font)}, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < count; i++) {
    const x = (i % cols) * cellW;
    const y = Math.floor(i / cols) * cellH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cellW, cellH);
    ctx.clip();
    if (!drawProcedural(ctx, cps[i], x, y, cellW, cellH, hatchScale)) {
      ctx.fillText(String.fromCodePoint(cps[i]), x + cellW / 2, y + cellH / 2 + cellH * 0.04);
    }
    ctx.restore();
  }

  // measure coverage + features
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const coverage = new Float32Array(count);
  const features = new Float32Array(count * FEAT_N);
  for (let i = 0; i < count; i++) {
    const gx = (i % cols) * cellW;
    const gy = Math.floor(i / cols) * cellH;
    let total = 0;
    const f = new Float64Array(FEAT_N);
    const fc = new Float64Array(FEAT_N);
    for (let y = 0; y < cellH; y++) {
      const ry = Math.min(FEAT_H - 1, Math.floor((y * FEAT_H) / cellH));
      for (let x = 0; x < cellW; x++) {
        const rx = Math.min(FEAT_W - 1, Math.floor((x * FEAT_W) / cellW));
        const v = img[((gy + y) * canvas.width + gx + x) * 4] / 255;
        total += v;
        f[ry * FEAT_W + rx] += v;
        fc[ry * FEAT_W + rx]++;
      }
    }
    coverage[i] = total / (cellW * cellH);
    for (let k = 0; k < FEAT_N; k++) features[i * FEAT_N + k] = f[k] / fc[k];
  }
  const index = new Map(cps.map((cp, i) => [cp, i]));
  const atlas = {
    canvas,
    cols,
    rows,
    count,
    cps: Uint32Array.from(cps),
    index,
    coverage,
    features,
    cellW,
    cellH,
    key,
  };
  cache.set(key, atlas);
  return atlas;
}

function quoteFont(f) {
  f = (f || 'monospace').trim();
  if (/^(monospace|serif|sans-serif|cursive|fantasy|system-ui)$/.test(f)) return f;
  return `"${f.replace(/"/g, '')}"`;
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const QUAD = {
  0x2596: 4,
  0x2597: 8,
  0x2598: 1,
  0x2599: 1 | 4 | 8,
  0x259a: 1 | 8,
  0x259b: 1 | 2 | 4,
  0x259c: 1 | 2 | 8,
  0x259d: 2,
  0x259e: 2 | 4,
  0x259f: 2 | 4 | 8,
};

export function sextantBits(cp) {
  // 2×3 bits, row-major: (0,0)=1 (1,0)=2 (0,1)=4 (1,1)=8 (0,2)=16 (1,2)=32
  if (cp === 0x258c) return 21;
  if (cp === 0x2590) return 42;
  if (cp < 0x1fb00 || cp > 0x1fb3b) return -1;
  let v = cp - 0x1fb00 + 1;
  if (v >= 21) v++;
  if (v >= 42) v++;
  return v;
}
export function sextantCp(bits) {
  if (bits === 0) return 0x20;
  if (bits === 63) return 0x2588;
  if (bits === 21) return 0x258c;
  if (bits === 42) return 0x2590;
  let idx = bits - 1;
  if (bits > 21) idx--;
  if (bits > 42) idx--;
  return 0x1fb00 + idx;
}

// how far a pixel lies across a stroke of each direction
const ACROSS = {
  '/': (x, y) => x + y,
  '\\': (x, y) => x - y,
  '-': (x, y) => y,
  '|': (x) => x,
};

/**
 * The strokes of one hatch level as [direction, period, thickness]. Periods never drop below
 * 3px, so the dense levels stay legible.
 */
function hatchLayers(level, scale) {
  const period = Math.max(3, scale);
  const rising = ['/', period, 1];
  const falling = ['\\', period, 1];
  const flat = ['-', period, 1];
  const upright = ['|', period, 1];
  const heavy = [
    ['/', period, 2],
    ['\\', period, 2],
  ];
  const levels = [
    [],
    [['/', period * 2, 1]],
    [rising],
    [rising, ['\\', period * 2, 1]],
    [rising, falling],
    [rising, falling, flat],
    [rising, falling, flat, upright],
    [...heavy, flat, upright],
  ];
  return levels[level] ?? [];
}

function drawProcedural(ctx, cp, x, y, w, h, hatchScale) {
  const R = (x0, y0, x1, y1) => {
    const a = Math.round(x + x0 * w);
    const b = Math.round(y + y0 * h);
    ctx.fillRect(a, b, Math.round(x + x1 * w) - a, Math.round(y + y1 * h) - b);
  };
  if (cp === 0x20) return true;
  if (cp === 0x2588) {
    R(0, 0, 1, 1);
    return true;
  }
  if (cp === 0x2580) {
    R(0, 0, 1, 0.5);
    return true;
  }
  if (cp === 0x2584) {
    R(0, 0.5, 1, 1);
    return true;
  }
  if (cp === 0x258c) {
    R(0, 0, 0.5, 1);
    return true;
  }
  if (cp === 0x2590) {
    R(0.5, 0, 1, 1);
    return true;
  }
  if (cp in QUAD) {
    const b = QUAD[cp];
    if (b & 1) R(0, 0, 0.5, 0.5);
    if (b & 2) R(0.5, 0, 1, 0.5);
    if (b & 4) R(0, 0.5, 0.5, 1);
    if (b & 8) R(0.5, 0.5, 1, 1);
    return true;
  }
  if (cp >= 0x2591 && cp <= 0x2593) {
    // shades: ordered stipple
    const d = (cp - 0x2590) / 4;
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++)
        if ((BAYER4[(yy & 3) * 4 + (xx & 3)] + 0.5) / 16 < d) ctx.fillRect(x + xx, y + yy, 1, 1);
    return true;
  }
  const sb = sextantBits(cp);
  if (sb > 0 && cp >= 0x1fb00) {
    for (let k = 0; k < 6; k++)
      if (sb & (1 << k))
        R((k & 1) / 2, Math.floor(k / 2) / 3, ((k & 1) + 1) / 2, (Math.floor(k / 2) + 1) / 3);
    return true;
  }
  if (cp >= 0x2800 && cp <= 0x28ff) {
    const bits = cp - 0x2800;
    const map = [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
      [0, 3],
      [1, 3],
    ];
    const r = Math.max(0.6, Math.min(w / 2, h / 4) * 0.36);
    for (let k = 0; k < 8; k++)
      if (bits & (1 << k)) {
        const [cx, cy] = map[k];
        ctx.beginPath();
        ctx.arc(x + (cx + 0.5) * (w / 2), y + (cy + 0.5) * (h / 4), r, 0, Math.PI * 2);
        ctx.fill();
      }
    return true;
  }
  if (cp >= HATCH_BASE && cp < HATCH_BASE + 16) {
    const level = cp - HATCH_BASE;
    const layers = hatchLayers(level, hatchScale);
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        let on = false;
        // measured in absolute pixels, so lines join up across cells when the period divides them
        for (const [direction, period, thickness] of layers) {
          const v = ACROSS[direction](xx, yy);
          if (((v % period) + period) % period < thickness) {
            on = true;
            break;
          }
        }
        if (on) ctx.fillRect(x + xx, y + yy, 1, 1);
      }
    return true;
  }
  return false;
}
