// Looks: presets, settings files, Randomize and palette extraction.
import { START, MODES, COLOR_MODES, PALETTES, RAMPS, DITHERS } from './state.js';
import {
  BUILTIN,
  userPresets,
  saveUserPreset,
  deleteUserPreset,
  resolvePreset,
  diff,
  parseSettings,
} from './presets.js';
import { extractPalette } from './color.js';
import { $, toast, download } from './dom.js';

/** `settings` is the live object, which setSettings changes in place. */
export function initLooks({ settings, setSettings, renderer, pipe }) {
  function fillPresets(selected) {
    const sel = $('preset');
    sel.innerHTML = '';
    sel.append(new Option('Presets…', ''));
    const group = (label, names) => {
      if (!names.length) return;
      const element = document.createElement('optgroup');
      element.label = label;
      element.append(...names.map((name) => new Option(name, name)));
      sel.append(element);
    };
    group('Built-in', Object.keys(BUILTIN));
    group('Saved', Object.keys(userPresets()));
    sel.value = selected || '';
  }
  fillPresets();
  $('preset').onchange = () => {
    const name = $('preset').value;
    const preset = resolvePreset(name);
    if (!preset) return;
    setSettings(preset);
    $('preset').value = name; // setSettings clears it
    renderer.resetHistory();
  };
  $('savePreset').onclick = () => {
    const name = prompt('Preset name:');
    if (!name) return;
    try {
      saveUserPreset(name, settings);
    } catch (error) {
      return toast(error.message, true);
    }
    fillPresets(name);
    toast(`Saved preset “${name}”`);
  };
  $('delPreset').onclick = () => {
    const name = $('preset').value;
    if (!name || !(name in userPresets()))
      return toast('Select a saved (non built-in) preset first');
    deleteUserPreset(name);
    fillPresets();
  };
  $('reset').onclick = () => setSettings(START);
  $('exportJson').onclick = () =>
    download(
      new Blob([JSON.stringify(diff(settings), null, 2)], { type: 'application/json' }),
      'ascii-studio-settings.json',
    );
  $('importJson').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      setSettings(parseSettings(await f.text()));
      toast('Settings loaded');
    } catch (err) {
      toast('Could not load settings: ' + err.message, true);
    }
    e.target.value = '';
  };
  $('randomize').onclick = () => {
    const pick = (o) => {
      const k = Object.keys(o);
      return k[Math.floor(Math.random() * k.length)];
    };
    const r = (a, b) => a + Math.random() * (b - a);
    const mode = pick(MODES);
    const colorMode = pick(COLOR_MODES);
    const hue = () =>
      `hsl(${Math.floor(r(0, 360))} ${Math.floor(r(50, 100))}% ${Math.floor(r(35, 75))}%)`;
    const toHex = (css) => {
      const c = document.createElement('canvas').getContext('2d');
      c.fillStyle = css;
      return c.fillStyle;
    };
    setSettings({
      ...settings,
      mode,
      colorMode,
      ramp: pick(
        Object.fromEntries(
          Object.entries(RAMPS).filter(([k]) => k !== 'custom' && k !== 'katakana'),
        ),
      ),
      palette: pick(Object.fromEntries(Object.entries(PALETTES).filter(([k]) => k !== 'custom'))),
      dither: Math.random() < 0.5 ? 'none' : pick(DITHERS),
      contrast: r(0.9, 1.8),
      gamma: r(0.7, 1.4),
      saturation: r(0.8, 1.8),
      glow: Math.random() < 0.6 ? r(0.3, 2.5) : 0,
      glowThreshold: r(0.1, 0.6),
      glowRadius: r(1.5, 6),
      scanlines: Math.random() < 0.4 ? r(0.1, 0.5) : 0,
      vignette: Math.random() < 0.5 ? r(0.2, 1) : 0,
      chroma: Math.random() < 0.3 ? r(0.5, 3) : 0,
      curvature: Math.random() < 0.2 ? r(0.05, 0.2) : 0,
      fg: toHex(hue()),
      c1: toHex(`hsl(${Math.floor(r(0, 360))} 70% 15%)`),
      c2: toHex(hue()),
      c3: toHex(`hsl(${Math.floor(r(0, 360))} 90% 80%)`),
      tintColor: toHex(hue()),
      bgMode: Math.random() < 0.25 ? 'cell' : 'solid',
      bg: '#050505',
      toneFloor: r(0, 0.3),
    });
    renderer.resetHistory();
  };
  $('extractPalette').onclick = () => {
    const img = pipe.lastImg;
    if (!img) return;
    const pal = extractPalette(img.R, img.G, img.B, 6);
    const next = { ...settings, palette: 'custom', customPalette: pal.join(' ') };
    if (!['palette', 'gradient'].includes(settings.colorMode)) next.colorMode = 'palette';
    setSettings(next);
    toast('Palette: ' + pal.join(' '));
  };
}
