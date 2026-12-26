// Single-key shortcuts, and when to leave a key to the focused control.
const SHORTCUTS = { ' ': 'play', arrowleft: 'back', arrowright: 'forward', s: 'snapshot', b: 'split', h: 'panel', f: 'fullscreen' };

/** The action for a key pressed while `target` has focus, or null. */
export function shortcut(key, target) {
  if (target.matches('input, select, textarea')) return null; // arrows, space and letters all mean something there
  if (key === ' ' && target.matches('button, summary')) return null; // space presses it
  return SHORTCUTS[key.toLowerCase()] ?? null;
}
