// Image filters on the sampled source (one or more samples per cell). Float32 RGB in 0..1.
import { luma } from './color.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export class Preprocessor {
  constructor() {
    this.prev = null;
    this.key = '';
  }
  reset() {
    this.prev = null;
  }

  /** @param {ImageData} img */
  run(img, s) {
    const w = img.width;
    const h = img.height;
    const n = w * h;
    const d = img.data;
    if (this.key !== `${w}x${h}`) {
      this.key = `${w}x${h}`;
      this.prev = null;
      this.alloc(n);
    }
    let { R, G, B } = this;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      R[i] = d[j] / 255;
      G[i] = d[j + 1] / 255;
      B[i] = d[j + 2] / 255;
    }

    if (s.blur > 0) for (const c of [R, G, B]) boxBlur(c, w, h, s.blur, this.tmp);
    if (s.sharpen > 0) {
      for (const c of [R, G, B]) {
        this.tmp2.set(c);
        boxBlur(this.tmp2, w, h, 1, this.tmp);
        for (let i = 0; i < n; i++) c[i] += (c[i] - this.tmp2[i]) * s.sharpen;
      }
    }
    if (s.edgeBoost > 0) {
      const L = this.L;
      for (let i = 0; i < n; i++) L[i] = luma(R[i], G[i], B[i]);
      sobel(L, w, h, this.gx, this.gy);
      for (let i = 0; i < n; i++) {
        const m = Math.min(1, Math.hypot(this.gx[i], this.gy[i])) * s.edgeBoost;
        R[i] += m;
        G[i] += m;
        B[i] += m;
      }
    }

    // colour adjustments
    const hueRad = (s.hue * Math.PI) / 180;
    const ch = Math.cos(hueRad);
    const sh = Math.sin(hueRad);
    const doHue = s.hue !== 0;
    const sat = s.saturation;
    const bp = s.blackPoint;
    const wp = Math.max(bp + 0.01, s.whitePoint);
    const lvl = 1 / (wp - bp);
    const ig = 1 / s.gamma;
    const con = s.contrast;
    const bri = s.brightness;
    const post = s.posterize;
    for (let i = 0; i < n; i++) {
      let r = R[i];
      let g = G[i];
      let b = B[i];
      if (doHue) {
        // rotate in YIQ
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        const ii = 0.596 * r - 0.274 * g - 0.322 * b;
        const q = 0.211 * r - 0.523 * g + 0.312 * b;
        const i2 = ii * ch - q * sh;
        const q2 = ii * sh + q * ch;
        r = y + 0.956 * i2 + 0.621 * q2;
        g = y - 0.272 * i2 - 0.647 * q2;
        b = y - 1.106 * i2 + 1.703 * q2;
      }
      if (sat !== 1) {
        const l = luma(r, g, b);
        r = l + (r - l) * sat;
        g = l + (g - l) * sat;
        b = l + (b - l) * sat;
      }
      r = (r - bp) * lvl;
      g = (g - bp) * lvl;
      b = (b - bp) * lvl;
      r = (r - 0.5) * con + 0.5 + bri;
      g = (g - 0.5) * con + 0.5 + bri;
      b = (b - 0.5) * con + 0.5 + bri;
      r = clamp01(r);
      g = clamp01(g);
      b = clamp01(b);
      if (ig !== 1) {
        r = r ** ig;
        g = g ** ig;
        b = b ** ig;
      }
      if (post > 1) {
        const q = post - 1;
        r = Math.round(r * q) / q;
        g = Math.round(g * q) / q;
        b = Math.round(b * q) / q;
      }
      if (s.invert) {
        r = 1 - r;
        g = 1 - g;
        b = 1 - b;
      }
      R[i] = r;
      G[i] = g;
      B[i] = b;
    }

    if (s.temporal > 0) {
      const a = s.temporal;
      if (this.prev) {
        const [pR, pG, pB] = this.prev;
        for (let i = 0; i < n; i++) {
          R[i] = pR[i] = pR[i] * a + R[i] * (1 - a);
          G[i] = pG[i] = pG[i] * a + G[i] * (1 - a);
          B[i] = pB[i] = pB[i] * a + B[i] * (1 - a);
        }
      } else this.prev = [Float32Array.from(R), Float32Array.from(G), Float32Array.from(B)];
    } else this.prev = null;

    const L = this.L;
    for (let i = 0; i < n; i++) L[i] = luma(R[i], G[i], B[i]);
    return { R, G, B, L, w, h };
  }

  alloc(n) {
    for (const k of ['R', 'G', 'B', 'L', 'tmp', 'tmp2', 'gx', 'gy']) this[k] = new Float32Array(n);
  }
}

export function boxBlur(c, w, h, r, tmp) {
  // separable box blur, radius r, clamped edges
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += c[o + Math.min(w - 1, Math.max(0, x + d))];
      tmp[o + x] = s * k;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += tmp[Math.min(h - 1, Math.max(0, y + d)) * w + x];
      c[y * w + x] = s * k;
    }
  }
}

export function sobel(L, w, h, gx, gy) {
  const at = (x, y) => L[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = at(x - 1, y - 1);
      const b = at(x, y - 1);
      const c = at(x + 1, y - 1);
      const d = at(x - 1, y);
      const f = at(x + 1, y);
      const g = at(x - 1, y + 1);
      const hh = at(x, y + 1);
      const i = at(x + 1, y + 1);
      gx[y * w + x] = (c + 2 * f + i - a - 2 * d - g) / 4;
      gy[y * w + x] = (g + 2 * hh + i - a - 2 * b - c) / 4;
    }
}
