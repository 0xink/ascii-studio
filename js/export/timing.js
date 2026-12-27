// The arithmetic of an export: how many frames there are, and what each one shows and lasts.

/**
 * How many frames to draw. A loop drops its last `fade` frames and mixes them into the first
 * ones instead, so `count` of the `total` frames are left.
 */
export function planFrames(seconds, fps, fadeSeconds = 0) {
  if (!Number.isFinite(seconds)) {
    throw new Error('This video does not say how long it is, so it cannot be exported');
  }
  // the small extra keeps 0.58 s at 50 fps, which computes to just under 29, at 29 frames
  const total = Math.max(1, Math.floor(seconds * fps + 1e-6));
  const fade = Math.min(Math.floor(total / 2), Math.round(fadeSeconds * fps));
  return { total, fade, count: total - fade };
}

/** The dropped frame to mix into frame `k` and how strongly, or null once the fade is over. */
export function fadeAt(k, { total, fade }) {
  if (k >= fade) return null;
  return { frame: total - fade + k, alpha: 1 - k / fade };
}

/** How many frame times a webcam picture taken for frame `k` stands for: all that have passed. */
export function slotsDue(k, count, elapsedMs, fps) {
  const due = Math.floor((elapsedMs * fps) / 1000) + 1;
  return Math.max(1, Math.min(count, due) - k);
}

/**
 * Milliseconds a GIF picture stays up, after `shown` frame times have gone by. GIF counts in
 * hundredths of a second, so both ends are rounded, which keeps the error from adding up.
 */
export function gifDelay(shown, slots, fps) {
  const hundredths = (frames) => Math.round((frames * 100) / fps);
  return (hundredths(shown + slots) - hundredths(shown)) * 10;
}
