// Single-key shortcuts, and when to leave a key to the focused control.
const SHORTCUTS = {
  ' ': 'play',
  arrowleft: 'back',
  arrowright: 'forward',
  s: 'snapshot',
  b: 'split',
  h: 'panel',
  f: 'fullscreen',
};

/** Whether the focused control has its own use for the key. */
function keeps({ tagName, type, id }, key) {
  const pressed = ['BUTTON', 'SUMMARY'].includes(tagName) || ['checkbox', 'color'].includes(type);
  if (pressed) return key === ' ';
  // on the timeline the arrows step frames, which its own tiny steps would not
  if (type === 'range') return id !== 'scrub' && key.startsWith('arrow');
  // fields and drop-down lists use letters, arrows and space
  return ['INPUT', 'SELECT', 'TEXTAREA'].includes(tagName);
}

/** The action for a key pressed while `target` has focus, or null. */
export function shortcut(key, target) {
  const name = key.toLowerCase();
  return keeps(target, name) ? null : (SHORTCUTS[name] ?? null);
}
