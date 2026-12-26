// Built-in looks and user presets (localStorage).
import { DEFAULTS, sanitize } from './state.js';

export const BUILTIN = {
  Default: { sortRamp: true },
  'Terminal Green': {
    colorMode: 'mono',
    fg: '#33ff66',
    bg: '#020a03',
    ramp: 'standard',
    glow: 1.1,
    glowThreshold: 0.25,
    glowRadius: 3,
    scanlines: 0.25,
    vignette: 0.6,
    contrast: 1.2,
  },
  'Amber CRT': {
    colorMode: 'gradient',
    palette: 'amber',
    toneFloor: 0.25,
    colorGain: 1.15,
    bg: '#0d0700',
    ramp: 'long',
    glow: 1.1,
    glowThreshold: 0.3,
    glowRadius: 4,
    scanlines: 0.35,
    scanlinePeriod: 3,
    curvature: 0.12,
    vignette: 0.55,
    chroma: 1.2,
    persistence: 0.4,
    grain: 0.04,
  },
  'Neon Glow': {
    colorMode: 'original',
    colorSat: 2,
    colorGain: 1.3,
    toneFloor: 0.2,
    bg: '#000000',
    ramp: 'standard',
    glow: 2.2,
    glowThreshold: 0.15,
    glowRadius: 5,
    contrast: 1.4,
    chroma: 2,
  },
  'Newspaper Halftone': {
    mode: 'halftone',
    colorMode: 'mono',
    fg: '#111111',
    bg: '#f3eee2',
    invert: true,
    dotShape: 'circle',
    dotScale: 1.15,
    cols: 140,
    cellW: 8,
    cellH: 8,
    contrast: 1.3,
  },
  'Braille HD': {
    mode: 'braille',
    colorMode: 'mono',
    fg: '#dfe7ff',
    bg: '#05060a',
    dither: 'atkinson',
    cols: 240,
    cellW: 6,
    cellH: 12,
  },
  'Wide 320×80': {
    cols: 320,
    rowsMode: 'fixed',
    rows: 80,
    fit: 'cover',
    cellW: 8,
    cellH: 20,
    ramp: 'wall',
    colorMode: 'mono',
    fg: '#4e4e4e',
    bg: '#000000',
    contrast: 1.3,
    exportFps: 10,
    temporal: 0.3,
    hysteresis: 0.15,
  },
  'Colour Mosaic': {
    mode: 'mosaic',
    colorMode: 'original',
    cols: 96,
    cellW: 12,
    cellH: 12,
    mosaicGap: 0.12,
    mosaicRadius: 0.3,
    colorSat: 1.4,
    bg: '#08080a',
  },
  'Duotone Poster': {
    mode: 'ramp',
    colorMode: 'duotone',
    c1: '#1b1f5e',
    c3: '#ffd36e',
    ramp: 'blocks',
    dither: 'bayer4',
    bgMode: 'cell',
    bgDim: 0.35,
    contrast: 1.3,
  },
  'Synthwave Blocks': {
    mode: 'quadrant',
    blockRes: 's',
    colorMode: 'palette',
    palette: 'synthwave',
    paletteDither: true,
    cols: 160,
    glow: 0.45,
    glowThreshold: 0.7,
    glowRadius: 2.5,
    scanlines: 0.2,
  },
  'Digital Rain': {
    mode: 'matrix',
    colorMode: 'mono',
    fg: '#22ff66',
    bg: '#000000',
    glow: 1.4,
    glowThreshold: 0.2,
    matrixVideo: 0.85,
    matrixDensity: 0.5,
    matrixSpeed: 0.6,
    contrast: 1.4,
  },
  'Ink Hatching': {
    mode: 'hatch',
    colorMode: 'mono',
    fg: '#1a1a1a',
    bg: '#f4f1ea',
    invert: true,
    cellW: 8,
    cellH: 16,
    hatchScale: 4,
    contrast: 1.4,
    dither: 'bayer4',
  },
  'Edge Sketch': {
    mode: 'edge',
    colorMode: 'mono',
    fg: '#e8e8e8',
    bg: '#101014',
    edgeThreshold: 0.12,
    edgeFill: 'dim',
    ramp: 'standard',
    blur: 1,
  },
  'Shape Match': {
    mode: 'shape',
    colorMode: 'original',
    shapeContrast: 1.8,
    cols: 180,
    bg: '#000000',
  },
  Thermal: {
    mode: 'halfblock',
    colorMode: 'gradient',
    palette: 'fire',
    cols: 200,
    glow: 0.35,
    glowThreshold: 0.75,
    glowRadius: 2,
  },
};

const KEY = 'ascii-studio.presets';

export function userPresets() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
export function saveUserPreset(name, settings) {
  // the built-in one would always win, so the saved one could never be loaded
  if (Object.hasOwn(BUILTIN, name)) {
    throw new Error(`“${name}” is a built-in preset: pick another name`);
  }
  const all = userPresets();
  all[name] = diff(settings);
  localStorage.setItem(KEY, JSON.stringify(all));
}
export function deleteUserPreset(name) {
  const all = userPresets();
  delete all[name];
  localStorage.setItem(KEY, JSON.stringify(all));
}
export function resolvePreset(name) {
  const p = BUILTIN[name] ?? userPresets()[name];
  return p ? sanitize({ ...DEFAULTS, ...p }) : null;
}
/** The settings in an exported file. Throws if the file holds something else. */
export function parseSettings(text) {
  const loaded = JSON.parse(text);
  const keys = Object.keys(loaded);
  // {} is fine: it is what exporting the defaults gives
  if (keys.length && !keys.some((key) => Object.hasOwn(DEFAULTS, key))) {
    throw new Error('there are no ascii-studio settings in it');
  }
  return { ...DEFAULTS, ...loaded };
}
/** Only the values that differ from defaults (compact JSON). */
export function diff(settings) {
  return Object.fromEntries(
    Object.entries(settings).filter(([k, v]) => k in DEFAULTS && DEFAULTS[k] !== v),
  );
}
