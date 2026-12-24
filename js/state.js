// Settings schema: the single source of truth for the UI, presets and JSON save/load.
// Each control: { key, label, type: range|select|color|check|text, default, ...,
//   show?: (s) => bool }  (show hides the control when it doesn't apply).

export const MODES = {
  ramp: 'Classic ramp (+ dithering)',
  edge: 'Edge / directional',
  shape: 'Shape-matched glyphs',
  mosaic: 'Mosaic / pixel',
  halfblock: 'Half-block ▀▄',
  quadrant: 'Blocks ▚ (quadrant / sextant)',
  braille: 'Braille ⠿',
  halftone: 'Halftone dots',
  matrix: 'Matrix rain',
  hatch: 'Hatching',
};

export const RAMPS = {
  standard: ' .:-=+*#%@',
  wall: ' .,:;-=+*#%@',
  soft: '    ..,:;-=+*',
  long: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  blocks: ' ░▒▓█',
  dots: ' ·∙•●',
  binary: ' 01',
  letters: ' ilcoaeswmWM',
  katakana: ' ･ｰｧｨｩｪｫｬｭｮｯｱｲｳｴｵｶｷｸｹｺ',
  custom: '',
};

export const DITHERS = {
  none: 'None',
  fs: 'Floyd–Steinberg',
  atkinson: 'Atkinson',
  jjn: 'Jarvis–Judice–Ninke',
  sierra: 'Sierra Lite',
  bayer2: 'Bayer 2×2 (ordered)',
  bayer4: 'Bayer 4×4 (ordered)',
  bayer8: 'Bayer 8×8 (ordered)',
  r2: 'R2 noise (blue-ish, stable)',
  ign: 'Interleaved gradient noise',
  random: 'White noise',
};

export const COLOR_MODES = {
  mono: 'Mono (fg / bg)',
  original: 'Original 24-bit',
  palette: 'Palette (nearest colour)',
  gradient: 'Palette as gradient map',
  duotone: 'Two-tone (duotone)',
  tritone: 'Tritone',
  tint: 'Single-hue tint',
};

export const PALETTES = {
  phosphor: ['#001a00', '#005500', '#00aa22', '#33ff66', '#ccffcc'],
  amber: ['#1a0d00', '#663300', '#cc7700', '#ffb000', '#ffe6a6'],
  handheld: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  cga: ['#000000', '#55ffff', '#ff55ff', '#ffffff'],
  cga2: ['#000000', '#55ff55', '#ff5555', '#ffff55'],
  synthwave: ['#0d0221', '#261447', '#ff3864', '#ff9e7a', '#2de2e6', '#f6f740'],
  sepia: ['#1e140a', '#5a3d22', '#9c7a52', '#d6bf94', '#f5ecd7'],
  ice: ['#020814', '#0b2a4a', '#1f6fa8', '#6cc4f0', '#e8f8ff'],
  vapor: ['#1a1033', '#5a2a82', '#b04bc8', '#ff71ce', '#01cdfe', '#05ffa1'],
  rgb8: ['#000000', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', '#ffffff'],
  grey4: ['#000000', '#555555', '#aaaaaa', '#ffffff'],
  fire: ['#000000', '#3d0000', '#a01800', '#ff6a00', '#ffd000', '#ffffcc'],
  custom: [],
};

export const MONO_FONTS = ['monospace', 'JetBrainsMono Nerd Font Mono', 'Adwaita Mono', 'DejaVu Sans Mono', 'JetBrains Mono', 'Fira Code', 'Hack',
  'Source Code Pro', 'Noto Sans Mono', 'Liberation Mono', 'Ubuntu Mono', 'Iosevka', 'Cascadia Code', 'IBM Plex Mono'];

const opt = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : k]));
const is = (key, ...vals) => (s) => vals.includes(s[key]);

export const SCHEMA = [
  { group: 'Grid & font', controls: [
    { key: 'cols', label: 'Columns', type: 'range', min: 20, max: 640, step: 1, default: 160 },
    { key: 'rowsMode', label: 'Rows', type: 'select', options: { auto: 'Auto (keep aspect)', fixed: 'Fixed' }, default: 'auto' },
    { key: 'rows', label: 'Fixed rows', type: 'range', min: 8, max: 320, step: 1, default: 80, show: is('rowsMode', 'fixed') },
    { key: 'fit', label: 'Fit', type: 'select', options: { cover: 'Cover (crop)', contain: 'Contain (letterbox)', stretch: 'Stretch' }, default: 'cover', show: is('rowsMode', 'fixed') },
    { key: 'zoom', label: 'Zoom (crop region)', type: 'range', min: 1, max: 6, step: 0.01, default: 1 },
    { key: 'panX', label: 'Pan X', type: 'range', min: -1, max: 1, step: 0.01, default: 0, show: (s) => s.zoom > 1 },
    { key: 'panY', label: 'Pan Y', type: 'range', min: -1, max: 1, step: 0.01, default: 0, show: (s) => s.zoom > 1 },
    { key: 'cellW', label: 'Cell width px', type: 'range', min: 3, max: 32, step: 1, default: 8 },
    { key: 'cellH', label: 'Cell height px', type: 'range', min: 4, max: 48, step: 1, default: 16 },
    { key: 'font', label: 'Font', type: 'text', list: MONO_FONTS, default: 'monospace' },
    { key: 'fontScale', label: 'Font scale', type: 'range', min: 0.4, max: 1.6, step: 0.01, default: 1 },
    { key: 'bold', label: 'Bold', type: 'check', default: false },
  ]},
  { group: 'Filters', controls: [
    { key: 'brightness', label: 'Brightness', type: 'range', min: -1, max: 1, step: 0.01, default: 0 },
    { key: 'contrast', label: 'Contrast', type: 'range', min: 0, max: 3, step: 0.01, default: 1 },
    { key: 'gamma', label: 'Gamma', type: 'range', min: 0.2, max: 3, step: 0.01, default: 1 },
    { key: 'blackPoint', label: 'Black point', type: 'range', min: 0, max: 0.9, step: 0.01, default: 0 },
    { key: 'whitePoint', label: 'White point', type: 'range', min: 0.1, max: 1, step: 0.01, default: 1 },
    { key: 'saturation', label: 'Saturation', type: 'range', min: 0, max: 3, step: 0.01, default: 1 },
    { key: 'hue', label: 'Hue shift °', type: 'range', min: -180, max: 180, step: 1, default: 0 },
    { key: 'blur', label: 'Blur', type: 'range', min: 0, max: 4, step: 1, default: 0 },
    { key: 'sharpen', label: 'Sharpen', type: 'range', min: 0, max: 3, step: 0.05, default: 0 },
    { key: 'edgeBoost', label: 'Edge enhance', type: 'range', min: 0, max: 3, step: 0.05, default: 0 },
    { key: 'posterize', label: 'Posterize (0 = off)', type: 'range', min: 0, max: 16, step: 1, default: 0 },
    { key: 'invert', label: 'Invert', type: 'check', default: false },
    { key: 'temporal', label: 'Temporal smoothing', type: 'range', min: 0, max: 0.95, step: 0.01, default: 0 },
    { key: 'hysteresis', label: 'Anti-flicker hysteresis', type: 'range', min: 0, max: 0.6, step: 0.01, default: 0 },
  ]},
  { group: 'Output mode', controls: [
    { key: 'mode', label: 'Mode', type: 'select', options: MODES, default: 'ramp' },
    { key: 'ramp', label: 'Character ramp', type: 'select', options: opt(Object.fromEntries(Object.keys(RAMPS).map((k) => [k, k === 'custom' ? 'Custom…' : `${k}  ${RAMPS[k].trim().slice(0, 14)}`]))), default: 'standard', show: is('mode', 'ramp', 'edge') },
    { key: 'customRamp', label: 'Custom ramp', type: 'text', default: ' .oO@', show: (s) => s.ramp === 'custom' && ['ramp', 'edge'].includes(s.mode) },
    { key: 'sortRamp', label: 'Sort ramp by measured ink', type: 'check', default: false, show: is('mode', 'ramp', 'edge') },
    { key: 'dither', label: 'Dithering', type: 'select', options: DITHERS, default: 'none', show: is('mode', 'ramp', 'braille', 'quadrant', 'halfblock', 'halftone', 'hatch') },
    { key: 'ditherStrength', label: 'Dither strength', type: 'range', min: 0, max: 1, step: 0.01, default: 1, show: (s) => s.dither !== 'none' && ['ramp', 'braille', 'quadrant', 'halfblock', 'halftone', 'hatch'].includes(s.mode) },
    { key: 'edgeThreshold', label: 'Edge threshold', type: 'range', min: 0.01, max: 1, step: 0.01, default: 0.2, show: is('mode', 'edge') },
    { key: 'edgeFill', label: 'Fill between edges', type: 'select', options: { ramp: 'Ramp', blank: 'Blank', dim: 'Dim ramp' }, default: 'ramp', show: is('mode', 'edge') },
    { key: 'shapeContrast', label: 'Shape contrast', type: 'range', min: 0.5, max: 4, step: 0.05, default: 1.5, show: is('mode', 'shape') },
    { key: 'shapeSet', label: 'Glyph set', type: 'select', options: { ascii: 'Printable ASCII', alnum: 'Letters + digits', symbols: 'Symbols / lines', blocks: 'ASCII + blocks' }, default: 'ascii', show: is('mode', 'shape') },
    { key: 'mosaicGap', label: 'Tile gap', type: 'range', min: 0, max: 0.45, step: 0.01, default: 0.08, show: is('mode', 'mosaic') },
    { key: 'mosaicRadius', label: 'Tile rounding', type: 'range', min: 0, max: 0.5, step: 0.01, default: 0.15, show: is('mode', 'mosaic') },
    { key: 'blockRes', label: 'Sub-cells', type: 'select', options: { q: '2×2 quadrants', s: '2×3 sextants' }, default: 'q', show: is('mode', 'quadrant') },
    { key: 'brailleBias', label: 'Dot threshold', type: 'range', min: -0.5, max: 0.5, step: 0.01, default: 0, show: is('mode', 'braille', 'quadrant', 'halfblock') },
    { key: 'dotShape', label: 'Dot shape', type: 'select', options: { circle: 'Circle', diamond: 'Diamond', square: 'Square', line: 'Line' }, default: 'circle', show: is('mode', 'halftone') },
    { key: 'dotScale', label: 'Dot scale', type: 'range', min: 0.3, max: 1.6, step: 0.01, default: 1, show: is('mode', 'halftone') },
    { key: 'matrixSpeed', label: 'Rain speed', type: 'range', min: 0.05, max: 2, step: 0.01, default: 0.5, show: is('mode', 'matrix') },
    { key: 'matrixDensity', label: 'Rain density', type: 'range', min: 0.01, max: 1, step: 0.01, default: 0.35, show: is('mode', 'matrix') },
    { key: 'matrixTrail', label: 'Trail length', type: 'range', min: 2, max: 60, step: 1, default: 18, show: is('mode', 'matrix') },
    { key: 'matrixVideo', label: 'Video influence', type: 'range', min: 0, max: 1, step: 0.01, default: 0.8, show: is('mode', 'matrix') },
    { key: 'matrixChars', label: 'Rain glyphs', type: 'select', options: { ascii: 'ASCII', digits: 'Digits', binary: 'Binary', kana: 'Katakana (needs a CJK font)' }, default: 'ascii', show: is('mode', 'matrix') },
    { key: 'hatchScale', label: 'Hatch spacing', type: 'range', min: 2, max: 8, step: 1, default: 4, show: is('mode', 'hatch') },
  ]},
  { group: 'Colour & shading', controls: [
    { key: 'colorMode', label: 'Colour mode', type: 'select', options: COLOR_MODES, default: 'mono' },
    { key: 'fg', label: 'Foreground', type: 'color', default: '#e6e6e6', show: is('colorMode', 'mono') },
    { key: 'c1', label: 'Shadow colour', type: 'color', default: '#1b1f5e', show: is('colorMode', 'duotone', 'tritone') },
    { key: 'c2', label: 'Mid colour', type: 'color', default: '#e0457b', show: is('colorMode', 'tritone') },
    { key: 'c3', label: 'Highlight colour', type: 'color', default: '#ffe9a3', show: is('colorMode', 'duotone', 'tritone') },
    { key: 'tintColor', label: 'Tint colour', type: 'color', default: '#39ff88', show: is('colorMode', 'tint') },
    { key: 'palette', label: 'Palette', type: 'select', options: opt(Object.fromEntries(Object.keys(PALETTES).map((k) => [k, k === 'custom' ? 'Custom / extracted…' : k]))), default: 'phosphor', show: is('colorMode', 'palette', 'gradient') },
    { key: 'customPalette', label: 'Custom palette (hex)', type: 'text', default: '#000000 #ff0055 #00ffcc #ffffff', show: (s) => s.palette === 'custom' && ['palette', 'gradient'].includes(s.colorMode) },
    { key: 'paletteDither', label: 'Dither colours', type: 'check', default: false, show: is('colorMode', 'palette') },
    { key: 'colorSat', label: 'Colour saturation', type: 'range', min: 0, max: 3, step: 0.01, default: 1, show: is('colorMode', 'original', 'palette') },
    { key: 'colorGain', label: 'Colour brightness', type: 'range', min: 0.2, max: 3, step: 0.01, default: 1 },
    { key: 'toneFloor', label: 'Min glyph brightness', type: 'range', min: 0, max: 1, step: 0.01, default: 0, show: (s) => s.colorMode !== 'mono' },
    { key: 'colorPosterize', label: 'Colour levels (0 = off)', type: 'range', min: 0, max: 8, step: 1, default: 0, show: is('colorMode', 'original') },
    { key: 'bgMode', label: 'Background', type: 'select', options: { solid: 'Solid colour', cell: 'Cell colour (dimmed)', transparent: 'Transparent (PNG)' }, default: 'solid' },
    { key: 'bg', label: 'Background colour', type: 'color', default: '#0a0a0a', show: is('bgMode', 'solid') },
    { key: 'bgDim', label: 'Cell bg amount', type: 'range', min: 0, max: 1, step: 0.01, default: 0.25, show: is('bgMode', 'cell') },
  ]},
  { group: 'Glow & post FX', controls: [
    { key: 'glow', label: 'Glow intensity', type: 'range', min: 0, max: 4, step: 0.01, default: 0 },
    { key: 'glowThreshold', label: 'Glow threshold', type: 'range', min: 0, max: 1, step: 0.01, default: 0.35, show: (s) => s.glow > 0 },
    { key: 'glowRadius', label: 'Glow radius', type: 'range', min: 1, max: 10, step: 0.1, default: 3, show: (s) => s.glow > 0 },
    { key: 'glowTint', label: 'Glow tint', type: 'color', default: '#ffffff', show: (s) => s.glow > 0 },
    { key: 'glowTintAmt', label: 'Glow tint amount', type: 'range', min: 0, max: 1, step: 0.01, default: 0, show: (s) => s.glow > 0 },
    { key: 'persistence', label: 'Phosphor persistence', type: 'range', min: 0, max: 0.97, step: 0.01, default: 0 },
    { key: 'scanlines', label: 'Scanlines', type: 'range', min: 0, max: 1, step: 0.01, default: 0 },
    { key: 'scanlinePeriod', label: 'Scanline period px', type: 'range', min: 2, max: 12, step: 1, default: 3, show: (s) => s.scanlines > 0 },
    { key: 'curvature', label: 'CRT curvature', type: 'range', min: 0, max: 0.4, step: 0.005, default: 0 },
    { key: 'vignette', label: 'Vignette', type: 'range', min: 0, max: 1.5, step: 0.01, default: 0 },
    { key: 'chroma', label: 'Chromatic aberration', type: 'range', min: 0, max: 8, step: 0.1, default: 0 },
    { key: 'grain', label: 'Film grain', type: 'range', min: 0, max: 0.5, step: 0.005, default: 0 },
    { key: 'flicker', label: 'Flicker', type: 'range', min: 0, max: 0.3, step: 0.005, default: 0 },
  ]},
  { group: 'Export', controls: [
    { key: 'exportFps', label: 'Export fps', type: 'range', min: 1, max: 60, step: 1, default: 30 },
    { key: 'liveSeconds', label: 'Length for image / webcam s', type: 'range', min: 1, max: 60, step: 1, default: 5 },
    { key: 'framesAnsi', label: '.frames: ANSI 24-bit colour', type: 'check', default: false },
    { key: 'videoFormat', label: 'Video format', type: 'select', options: { webm: 'WebM (VP9)', mp4: 'MP4 (H.264)' }, default: 'webm' },
    { key: 'videoScale', label: 'Video scale', type: 'range', min: 0.25, max: 1, step: 0.05, default: 1 },
    { key: 'videoBitrate', label: 'Video bitrate Mbps', type: 'range', min: 1, max: 50, step: 1, default: 10 },
    { key: 'loopFade', label: 'Seamless loop crossfade s', type: 'range', min: 0, max: 3, step: 0.1, default: 0 },
    { key: 'gifScale', label: 'GIF scale', type: 'range', min: 0.1, max: 1, step: 0.05, default: 0.4 },
    { key: 'gifFps', label: 'GIF fps', type: 'range', min: 1, max: 30, step: 1, default: 12 },
  ]},
];

export const CONTROLS = SCHEMA.flatMap((g) => g.controls);
export const DEFAULTS = Object.fromEntries(CONTROLS.map((c) => [c.key, c.default]));

export function sanitize(obj) {
  const out = { ...DEFAULTS };
  for (const c of CONTROLS) {
    if (!(c.key in (obj || {}))) continue;
    const v = obj[c.key];
    if (c.type === 'range' && typeof v === 'number' && isFinite(v)) out[c.key] = Math.min(c.max, Math.max(c.min, v));
    else if (c.type === 'check') out[c.key] = !!v;
    else if (c.type === 'select' && v in c.options) out[c.key] = v;
    else if ((c.type === 'text' || c.type === 'color') && typeof v === 'string') out[c.key] = v;
  }
  return out;
}

// Which settings require rebuilding the glyph atlas
export const ATLAS_KEYS = ['cellW', 'cellH', 'font', 'fontScale', 'bold', 'mode', 'ramp', 'customRamp', 'shapeSet', 'matrixChars', 'blockRes', 'hatchScale'];

/** What a first-time visitor sees and what Reset returns to: the 'Default' preset. */
export const START = { ...DEFAULTS, sortRamp: true };
