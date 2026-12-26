// Quantise a 0..1 field to N levels, with optional ordered or error-diffusion dithering.

function bayer(n) {
  let m = [[0]];
  while (m.length < n) {
    const s = m.length;
    const r = [];
    for (let y = 0; y < s * 2; y++) {
      r.push([]);
      for (let x = 0; x < s * 2; x++) {
        const b = m[y % s][x % s] * 4;
        r[y].push(
          b +
            [
              [0, 2],
              [3, 1],
            ][Math.floor(y / s)][Math.floor(x / s)],
        );
      }
    }
    m = r;
  }
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) out[y * n + x] = (m[y][x] + 0.5) / (n * n);
  return out;
}
const BAYER = { bayer2: [2, bayer(2)], bayer4: [4, bayer(4)], bayer8: [8, bayer(8)] };

const KERNELS = {
  fs: [
    [1, 0, 7 / 16],
    [-1, 1, 3 / 16],
    [0, 1, 5 / 16],
    [1, 1, 1 / 16],
  ],
  atkinson: [
    [1, 0, 1 / 8],
    [2, 0, 1 / 8],
    [-1, 1, 1 / 8],
    [0, 1, 1 / 8],
    [1, 1, 1 / 8],
    [0, 2, 1 / 8],
  ],
  jjn: [
    [1, 0, 7 / 48],
    [2, 0, 5 / 48],
    [-2, 1, 3 / 48],
    [-1, 1, 5 / 48],
    [0, 1, 7 / 48],
    [1, 1, 5 / 48],
    [2, 1, 3 / 48],
    [-2, 2, 1 / 48],
    [-1, 2, 3 / 48],
    [0, 2, 5 / 48],
    [1, 2, 3 / 48],
    [2, 2, 1 / 48],
  ],
  sierra: [
    [1, 0, 2 / 4],
    [-1, 1, 1 / 4],
    [0, 1, 1 / 4],
  ],
};

/** Threshold in [0,1) for ordered/noise methods, or -1 for error diffusion / none. */
export function thresholdFn(method, frame = 0) {
  if (BAYER[method]) {
    const [n, m] = BAYER[method];
    return (x, y) => m[(y % n) * n + (x % n)];
  }
  if (method === 'r2')
    return (x, y) => {
      const v = x * 0.7548776662466927 + y * 0.5698402909980532;
      return v - Math.floor(v);
    };
  if (method === 'ign')
    return (x, y) => {
      const v = 52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1);
      return v - Math.floor(v);
    };
  if (method === 'random') return () => Math.random();
  return null;
}

/**
 * @param {Float32Array} values 0..1, row-major w×h
 * @param {number} levels >= 2
 * @returns {Uint8Array} level indices (0..levels-1)
 */
export function quantize(values, w, h, levels, method = 'none', strength = 1, out) {
  const n = w * h;
  out = out && out.length === n ? out : new Uint8Array(n);
  const L = levels - 1;
  const kernel = KERNELS[method];
  if (kernel && strength > 0) {
    const buf = Float32Array.from(values);
    for (let y = 0; y < h; y++) {
      const ltr = (y & 1) === 0; // serpentine
      for (let i = 0; i < w; i++) {
        const x = ltr ? i : w - 1 - i;
        const idx = y * w + x;
        const v = buf[idx];
        let q = Math.round(Math.min(1, Math.max(0, v)) * L);
        out[idx] = q;
        const err = (v - q / L) * strength;
        if (err === 0) continue;
        for (const [dx0, dy, wgt] of kernel) {
          const dx = ltr ? dx0 : -dx0;
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || xx >= w || yy >= h) continue;
          buf[yy * w + xx] += err * wgt;
        }
      }
    }
    return out;
  }
  const t = strength > 0 ? thresholdFn(method) : null;
  if (t) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const th = 0.5 + (t(x, y) - 0.5) * strength;
        out[idx] = Math.min(L, Math.max(0, Math.floor(values[idx] * L + th)));
      }
    return out;
  }
  for (let i = 0; i < n; i++) out[i] = Math.min(L, Math.max(0, Math.round(values[i] * L)));
  return out;
}
