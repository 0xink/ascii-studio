// Transport icons as 12x12 paths, so no platform swaps in its emoji.
const PATHS = {
  play: 'M2 1l9 5-9 5z',
  pause: 'M2 1h3v10H2zM7 1h3v10H7z',
  back: 'M1 1h2v10H1zM11 1v10L4 6z',
  forward: 'M9 1h2v10H9zM1 1l7 5-7 5z',
  muted: 'M0 4h2l4-3v10L2 8H0zM7 4l1-1 2 2 2-2v2l-1 1 1 1v2L10 7 8 9 7 8l2-2z',
  sound: 'M0 4h2l4-3v10L2 8H0zM7.5 4H9v4H7.5zM10 2h1.5v8H10z',
};

export const icon = (name) =>
  `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
