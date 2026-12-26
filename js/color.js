// Colour stage: maps a cell's source colour + tone to its final RGB.
import { PALETTES } from './state.js';
import { thresholdFn } from './dither.js';

export function hexToRgb(hex) {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3)
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = (r, g, b) =>
  '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function oklab(r, g, b) {
  // r,g,b in 0..1 sRGB
  r = s2l(r);
  g = s2l(g);
  b = s2l(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function paletteFor(s) {
  if (s.palette === 'custom') {
    const p = (s.customPalette.match(/#?[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).map(hexToRgb);
    return p.length
      ? p
      : [
          [0, 0, 0],
          [255, 255, 255],
        ];
  }
  return (PALETTES[s.palette] || PALETTES.phosphor).map(hexToRgb);
}

const lutCache = new Map();
function paletteLut(pal) {
  const key = pal.map((c) => c.join(',')).join(';');
  if (lutCache.has(key)) return lutCache.get(key);
  const labs = pal.map(([r, g, b]) => oklab(r / 255, g / 255, b / 255));
  const lut = new Uint8Array(32768);
  for (let i = 0; i < 32768; i++) {
    const [L, A, B] = oklab(((i >> 10) & 31) / 31, ((i >> 5) & 31) / 31, (i & 31) / 31);
    let best = 0;
    let bd = Infinity;
    for (let k = 0; k < labs.length; k++) {
      const d = (L - labs[k][0]) ** 2 + (A - labs[k][1]) ** 2 + (B - labs[k][2]) ** 2;
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    lut[i] = best;
  }
  if (lutCache.size > 16) lutCache.clear();
  lutCache.set(key, lut);
  return lut;
}

function gradientStops(cols) {
  return cols.map((c) => c.map((v) => v / 255)).sort((a, b) => luma(...a) - luma(...b));
}
function sampleGradient(stops, t, out) {
  t = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t));
  const f = t - i;
  const a = stops[i];
  const b = stops[i + 1] || a;
  out[0] = a[0] + (b[0] - a[0]) * f;
  out[1] = a[1] + (b[1] - a[1]) * f;
  out[2] = a[2] + (b[2] - a[2]) * f;
}

/**
 * Returns colorize(r,g,b,tone,x,y,out,oi): writes 0..255 RGB to out[oi..oi+2].
 * r,g,b,tone in 0..1. x,y = cell coordinates (used for palette dithering).
 */
export function makeColorizer(s) {
  const gain = s.colorGain;
  const floor = s.toneFloor;
  const tmp = [0, 0, 0];
  const put = (out, oi, r, g, b) => {
    out[oi] = Math.min(255, Math.max(0, r * gain * 255));
    out[oi + 1] = Math.min(255, Math.max(0, g * gain * 255));
    out[oi + 2] = Math.min(255, Math.max(0, b * gain * 255));
  };
  const satAdj = (r, g, b, sat) => {
    if (sat === 1) {
      tmp[0] = r;
      tmp[1] = g;
      tmp[2] = b;
      return tmp;
    }
    const l = luma(r, g, b);
    tmp[0] = l + (r - l) * sat;
    tmp[1] = l + (g - l) * sat;
    tmp[2] = l + (b - l) * sat;
    return tmp;
  };
  const ft = (t) => floor + (1 - floor) * t;

  switch (s.colorMode) {
    case 'mono': {
      const [r, g, b] = hexToRgb(s.fg).map((v) => v / 255);
      return (_r, _g, _b, _t, _x, _y, out, oi) => put(out, oi, r, g, b);
    }
    case 'original': {
      const lv = s.colorPosterize;
      return (r, g, b, t, _x, _y, out, oi) => {
        const c = satAdj(r, g, b, s.colorSat);
        let k = 1;
        if (floor > 0) {
          const l = luma(c[0], c[1], c[2]);
          if (l < floor) k = l > 0.001 ? floor / l : 1;
        }
        let R = c[0] * k;
        let G = c[1] * k;
        let B = c[2] * k;
        if (lv > 0) {
          const q = lv - 1 || 1;
          R = Math.round(R * q) / q;
          G = Math.round(G * q) / q;
          B = Math.round(B * q) / q;
        }
        put(out, oi, R, G, B);
      };
    }
    case 'palette': {
      const pal = paletteFor(s);
      const lut = paletteLut(pal);
      const th = s.paletteDither ? thresholdFn('bayer4') : null;
      return (r, g, b, t, x, y, out, oi) => {
        const c = satAdj(r, g, b, s.colorSat);
        let R = c[0];
        let G = c[1];
        let B = c[2];
        if (th) {
          const d = (th(x, y) - 0.5) / Math.max(1, pal.length - 1);
          R += d;
          G += d;
          B += d;
        }
        const q = (v) => Math.min(31, Math.max(0, Math.round(v * 31)));
        const p = pal[lut[(q(R) << 10) | (q(G) << 5) | q(B)]];
        put(out, oi, p[0] / 255, p[1] / 255, p[2] / 255);
      };
    }
    case 'gradient':
    case 'duotone':
    case 'tritone': {
      const unit = (hex) => hexToRgb(hex).map((v) => v / 255);
      const picked = s.colorMode === 'duotone' ? [s.c1, s.c3] : [s.c1, s.c2, s.c3];
      const stops = s.colorMode === 'gradient' ? gradientStops(paletteFor(s)) : picked.map(unit);
      return (r, g, b, t, _x, _y, out, oi) => {
        sampleGradient(stops, ft(t), tmp);
        put(out, oi, tmp[0], tmp[1], tmp[2]);
      };
    }
    case 'tint': {
      const [tr, tg, tb] = hexToRgb(s.tintColor).map((v) => v / 255);
      return (r, g, b, t, _x, _y, out, oi) => {
        const k = ft(t) * 1.15;
        put(out, oi, tr * k, tg * k, tb * k);
      };
    }
  }
  return (r, g, b, t, x, y, out, oi) => put(out, oi, r, g, b);
}

/** k-means palette extraction from RGB float arrays, in plain RGB with k-means++ seeding. */
export function extractPalette(R, G, B, k = 6, samples = 4000) {
  const n = R.length;
  const pts = [];
  for (let i = 0; i < samples; i++) {
    const j = Math.floor(Math.random() * n);
    pts.push([R[j], G[j], B[j]]);
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const cents = [pts[0].slice()];
  while (cents.length < k) {
    const ds = pts.map((p) => Math.min(...cents.map((c) => d2(p, c))));
    let sum = ds.reduce((a, b) => a + b, 0) * Math.random();
    let idx = 0;
    while (idx < ds.length - 1 && (sum -= ds[idx]) > 0) idx++;
    cents.push(pts[idx].slice());
  }
  for (let it = 0; it < 12; it++) {
    const acc = cents.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let best = 0;
      let bd = Infinity;
      cents.forEach((c, ci) => {
        const d = d2(p, c);
        if (d < bd) {
          bd = d;
          best = ci;
        }
      });
      const a = acc[best];
      a[0] += p[0];
      a[1] += p[1];
      a[2] += p[2];
      a[3]++;
    }
    acc.forEach((a, ci) => {
      if (a[3]) cents[ci] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
    });
  }
  return cents
    .sort((a, b) => luma(...a) - luma(...b))
    .map((c) => rgbToHex(c[0] * 255, c[1] * 255, c[2] * 255));
}
