// Shared helpers for output modes.
// Mode interface:
//   sub(s, cellW, cellH) -> [sx, sy]  samples per cell the source is drawn at
//   charset(s)           -> array of codepoints the atlas must contain
//   shape                -> 0 glyph | 1 dot | 2 tile   (how the GPU draws a cell)
//   render(c)            -> fills c.grid. c = { img, cols, rows, sx, sy, s, atlas, grid, colorize, state, frame }
// grid: glyph Uint16 (atlas index), fg/bg Uint8 RGBA (bg alpha 255 = mode-defined bg),
//       aux Uint8 (dot radius / tile alpha), tone Float32 (0..1, used for bg + export).

export const cps = (str) => Array.from(str).map((ch) => ch.codePointAt(0));
export const uniq = (arr) => [...new Set(arr)];

/** Average of a cell's samples. Returns [r,g,b,L] via out. */
export function cellAvg(img, cx, cy, sx, sy, out) {
  const { R, G, B, L, w } = img;
  let r = 0, g = 0, b = 0, l = 0;
  for (let y = 0; y < sy; y++) {
    let i = (cy * sy + y) * w + cx * sx;
    for (let x = 0; x < sx; x++, i++) { r += R[i]; g += G[i]; b += B[i]; l += L[i]; }
  }
  const k = 1 / (sx * sy);
  out[0] = r * k; out[1] = g * k; out[2] = b * k; out[3] = l * k;
  return out;
}

/** Cell-resolution luminance field (for dithering at cell granularity). */
export function cellField(img, cols, rows, sx, sy, out) {
  const n = cols * rows;
  out = out && out.length === n ? out : new Float32Array(n);
  const tmp = [0, 0, 0, 0];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out[y * cols + x] = cellAvg(img, x, y, sx, sy, tmp)[3];
  return out;
}

export function setRGB(arr, i, r, g, b, a = 255) { arr[i * 4] = r; arr[i * 4 + 1] = g; arr[i * 4 + 2] = b; arr[i * 4 + 3] = a; }

/** Ramp codepoints for ramp/edge modes, optionally sorted by measured ink coverage. */
export function rampCps(s) {
  const RAMPS_STR = s._rampStr; // filled in by pipeline from state.RAMPS
  let arr = cps(RAMPS_STR);
  if (arr.length < 2) arr = cps(' @');
  return arr;
}

export function sortedRamp(s, atlas) {
  const arr = rampCps(s);
  if (!s.sortRamp) return arr;
  return [...arr].sort((a, b) => atlas.coverage[atlas.index.get(a)] - atlas.coverage[atlas.index.get(b)]);
}

/** Hysteresis: keep the previous quantised level if the new value is close to it. */
export function applyHysteresis(state, key, values, levels, out, L, h) {
  if (h <= 0) { state[key] = null; return; }
  const prev = state[key];
  if (prev && prev.length === out.length) {
    for (let i = 0; i < out.length; i++) {
      const p = prev[i];
      if (Math.abs(values[i] * L - p) < 0.5 + h) out[i] = p;
    }
  }
  state[key] = Uint8Array.from(out);
}
