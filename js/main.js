// ASCII Studio — app wiring: render loop, transport, presets, exports.
import { DEFAULTS, START, sanitize, MODES, COLOR_MODES, PALETTES, RAMPS, DITHERS } from './state.js';
import { SettingsUI } from './ui.js';
import { Pipeline, layout, sourceSize, drawScaled } from './pipeline.js';
import { Renderer } from './gl/renderer.js';
import { Source } from './source.js';
import { extractPalette } from './color.js';
import { BUILTIN, userPresets, saveUserPreset, deleteUserPreset, resolvePreset, diff } from './presets.js';
import { gridToText, gridToHTML, FramesWriter } from './export/frames.js';
import { canvasToPng } from './export/png.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_KEY = 'ascii-studio.settings.v2';
const RENDER_ONLY = new Set(['glow', 'glowThreshold', 'glowRadius', 'glowTint', 'glowTintAmt', 'persistence', 'scanlines', 'scanlinePeriod',
  'curvature', 'vignette', 'chroma', 'grain', 'flicker', 'mosaicGap', 'mosaicRadius', 'dotShape', 'dotScale']);
const NO_EFFECT = new Set(['exportFps', 'framesAnsi', 'videoFormat', 'videoScale', 'videoBitrate', 'loopFade', 'gifScale', 'gifFps', 'liveSeconds']);

// ---------- state ----------
let s = sanitize(loadJSON(SETTINGS_KEY) || START);
const out = $('out'), orig = $('orig'), video = $('video');
const app = { needProcess: true, needRender: true, lastVideoTime: -1, result: null, exporting: false, cancel: false, split: 0.5, fps: 0, frames: 0, fpsT: 0, animAcc: 0, lastTs: 0, error: null };
let renderer;
try { renderer = new Renderer(out); } catch (e) { fatal(e); }
const pipe = new Pipeline();
const src = new Source(video);
window.asciiStudio = { get settings() { return s; }, app, pipe, renderer, src, setSettings, process: () => processNow() };

// ---------- demo source (animated plasma) so the app shows something before a file is loaded ----------
const demo = document.createElement('canvas');
demo.width = 320; demo.height = 180;
const demoCtx = demo.getContext('2d');
const demoImg = demoCtx.createImageData(demo.width, demo.height);
function drawDemo(t) {
  const { width: w, height: h } = demo, d = demoImg.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.sin(x * 0.04 + t) + Math.sin(y * 0.06 - t * 1.3) + Math.sin(Math.hypot(x - w / 2, (y - h / 2) * 1.2) * 0.07 - t * 2) + Math.sin((x + y) * 0.03 + t * 0.7);
    const k = (y * w + x) * 4, u = (v + 4) / 8;
    d[k] = 255 * (0.5 + 0.5 * Math.sin(u * 6.28 + 0)); d[k + 1] = 255 * (0.5 + 0.5 * Math.sin(u * 6.28 + 2.1)); d[k + 2] = 255 * (0.5 + 0.5 * Math.sin(u * 6.28 + 4.2)); d[k + 3] = 255;
  }
  demoCtx.putImageData(demoImg, 0, 0);
}
src.kind = 'demo'; src.el = demo; src.name = 'demo';

// ---------- UI ----------
const ui = new SettingsUI($('controls'), s, (key) => {
  if (NO_EFFECT.has(key)) { saveSettings(); return; }
  if (RENDER_ONLY.has(key)) app.needRender = true; else app.needProcess = true;
  saveSettings();
});
function setSettings(next) {
  Object.keys(s).forEach((k) => delete s[k]);
  Object.assign(s, sanitize(next));
  ui.refresh();
  app.needProcess = true;
  saveSettings();
}
let saveTimer;
function saveSettings() { clearTimeout(saveTimer); saveTimer = setTimeout(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify(diff(s))), 300); }
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }

function toast(msg, isError = false, ms = 3500) {
  const t = $('toast');
  t.textContent = msg;
  t.className = isError ? 'error' : '';
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), ms);
}
function fatal(e) { console.error(e); app.error = String(e.message || e); toast(String(e.message || e), true, 10000); }
window.addEventListener('error', (e) => fatal(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => fatal(e.reason));

// ---------- presets ----------
function fillPresets(selected) {
  const sel = $('preset');
  sel.innerHTML = '';
  sel.append(new Option('Presets…', ''));
  const g1 = document.createElement('optgroup'); g1.label = 'Built-in';
  for (const k of Object.keys(BUILTIN)) g1.append(new Option(k, k));
  sel.append(g1);
  const up = Object.keys(userPresets());
  if (up.length) { const g2 = document.createElement('optgroup'); g2.label = 'Saved'; for (const k of up) g2.append(new Option(k, k)); sel.append(g2); }
  sel.value = selected || '';
}
fillPresets();
$('preset').onchange = () => { const p = resolvePreset($('preset').value); if (p) { setSettings(p); renderer.resetHistory(); } };
$('savePreset').onclick = () => {
  const name = prompt('Preset name:');
  if (!name) return;
  saveUserPreset(name, s);
  fillPresets(name);
  toast(`Saved preset “${name}”`);
};
$('delPreset').onclick = () => {
  const name = $('preset').value;
  if (!name || !(name in userPresets())) return toast('Select a saved (non built-in) preset first');
  deleteUserPreset(name);
  fillPresets();
};
$('reset').onclick = () => setSettings(START);
$('exportJson').onclick = () => download(new Blob([JSON.stringify(diff(s), null, 2)], { type: 'application/json' }), 'ascii-studio-settings.json');
$('importJson').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try { setSettings({ ...DEFAULTS, ...JSON.parse(await f.text()) }); toast('Settings loaded'); } catch (err) { toast('Invalid JSON: ' + err.message, true); }
  e.target.value = '';
};
$('randomize').onclick = () => {
  const pick = (o) => { const k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; };
  const r = (a, b) => a + Math.random() * (b - a);
  const mode = pick(MODES), colorMode = pick(COLOR_MODES);
  const hue = () => `hsl(${Math.floor(r(0, 360))} ${Math.floor(r(50, 100))}% ${Math.floor(r(35, 75))}%)`;
  const toHex = (css) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = css; return c.fillStyle; };
  setSettings({
    ...s, mode, colorMode,
    ramp: pick(Object.fromEntries(Object.entries(RAMPS).filter(([k]) => k !== 'custom' && k !== 'katakana'))),
    palette: pick(Object.fromEntries(Object.entries(PALETTES).filter(([k]) => k !== 'custom'))),
    dither: Math.random() < 0.5 ? 'none' : pick(DITHERS),
    contrast: r(0.9, 1.8), gamma: r(0.7, 1.4), saturation: r(0.8, 1.8),
    glow: Math.random() < 0.6 ? r(0.3, 2.5) : 0, glowThreshold: r(0.1, 0.6), glowRadius: r(1.5, 6),
    scanlines: Math.random() < 0.4 ? r(0.1, 0.5) : 0, vignette: Math.random() < 0.5 ? r(0.2, 1) : 0,
    chroma: Math.random() < 0.3 ? r(0.5, 3) : 0, curvature: Math.random() < 0.2 ? r(0.05, 0.2) : 0,
    fg: toHex(hue()), c1: toHex(`hsl(${Math.floor(r(0, 360))} 70% 15%)`), c2: toHex(hue()), c3: toHex(`hsl(${Math.floor(r(0, 360))} 90% 80%)`), tintColor: toHex(hue()),
    bgMode: Math.random() < 0.25 ? 'cell' : 'solid', bg: '#050505', toneFloor: r(0, 0.3),
  });
  renderer.resetHistory();
};
$('extractPalette').onclick = () => {
  const img = pipe.lastImg;
  if (!img) return;
  const pal = extractPalette(img.R, img.G, img.B, 6);
  const next = { ...s, palette: 'custom', customPalette: pal.join(' ') };
  if (!['palette', 'gradient'].includes(s.colorMode)) next.colorMode = 'palette';
  setSettings(next);
  toast('Palette: ' + pal.join(' '));
};

// ---------- sources ----------
async function openFile(file) {
  try {
    await src.loadFile(file);
    afterLoad();
  } catch (e) { fatal(e); }
}
function afterLoad() {
  document.querySelector('splash-screen')?.enter();
  pipe.reset();
  renderer.resetHistory();
  app.needProcess = true;
  app.lastVideoTime = -1;
  if (src.kind === 'video') video.play().catch(() => {});
  updatePlayButton();
  updateWebcamButton();
}
$('file').onchange = $('splashFile').onchange = (e) => { if (e.target.files[0]) openFile(e.target.files[0]); e.target.value = ''; };
$('webcam').onclick = async () => {
  if (src.kind === 'webcam') {
    src.stopWebcam();
    src.kind = 'demo'; src.el = demo; src.name = 'demo';
    return afterLoad();
  }
  try { await src.startWebcam(); afterLoad(); } catch (e) { fatal(e); }
};
function updateWebcamButton() {
  const on = src.kind === 'webcam';
  $('webcam').firstChild.textContent = on ? 'Stop webcam' : 'Webcam';
  $('webcam').querySelector('small').textContent = on ? 'Turns the camera off.' : 'Live ASCII from your camera.';
}
document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
document.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

// ---------- transport ----------
const fmtTime = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`; };
function updatePlayButton() { $('play').textContent = src.kind === 'video' && !video.paused ? '⏸' : '▶'; }
function togglePlay() {
  if (src.kind !== 'video') return;
  if (video.paused) { if (video.currentTime >= src.trimOut - 0.01) video.currentTime = src.trimIn; video.play(); } else video.pause();
  updatePlayButton();
}
function step(dir) {
  if (src.kind !== 'video') return;
  video.pause();
  updatePlayButton();
  video.currentTime = Math.min(src.trimOut, Math.max(src.trimIn, video.currentTime + dir / s.exportFps));
}
$('play').onclick = togglePlay;
$('stepBack').onclick = () => step(-1);
$('stepFwd').onclick = () => step(1);
$('scrub').oninput = () => { if (src.kind === 'video') video.currentTime = $('scrub').value * src.duration; };
$('mute').onclick = () => { video.muted = !video.muted; $('mute').textContent = video.muted ? '🔇' : '🔊'; };
video.onplay = video.onpause = updatePlayButton;
function updateTransport() {
  const d = src.duration;
  if (src.kind === 'video' && d) {
    if (document.activeElement !== $('scrub')) $('scrub').value = video.currentTime / d;
    $('time').textContent = `${fmtTime(video.currentTime)} / ${fmtTime(d)}`;
  } else {
    $('time').textContent = src.kind === 'none' ? '—' : src.kind;
  }
}

// ---------- split view ----------
$('split').onchange = () => { $('splitter').hidden = !$('split').checked; drawSplit(); };
$('splitView').onchange = () => drawSplit();
$('hudToggle').onchange = () => { if (!$('hudToggle').checked) $('hud').textContent = ''; };
{
  const sp = $('splitter');
  let drag = false;
  sp.addEventListener('pointerdown', (e) => { drag = true; sp.setPointerCapture(e.pointerId); });
  sp.addEventListener('pointerup', () => (drag = false));
  sp.addEventListener('pointercancel', () => (drag = false));
  sp.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = $('frame').getBoundingClientRect();
    app.split = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    drawSplit();
  });
}
function drawSplit() {
  const on = $('split').checked && app.result;
  orig.style.display = on ? 'block' : 'none';
  if (!on) return;
  const [W, H] = renderer.size;
  const scale = Math.min(1, 1280 / W);
  const w = Math.round(W * scale), h = Math.round(H * scale);
  if (orig.width !== w || orig.height !== h) { orig.width = w; orig.height = h; }
  const c = orig.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, w, h);
  if ($('splitView').value === 'filtered' && pipe.lastImg) {
    const img = pipe.lastImg;
    const id = new ImageData(img.w, img.h);
    for (let i = 0; i < img.w * img.h; i++) { id.data[i * 4] = img.R[i] * 255; id.data[i * 4 + 1] = img.G[i] * 255; id.data[i * 4 + 2] = img.B[i] * 255; id.data[i * 4 + 3] = 255; }
    const tmp = document.createElement('canvas');
    tmp.width = img.w; tmp.height = img.h;
    tmp.getContext('2d').putImageData(id, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(tmp, 0, 0, w, h);
  } else if (src.el) {
    const [sw, sh] = sourceSize(src.el);
    const lay = layout(s, sw, sh);
    drawScaled(c, src.el, lay.src, lay.dst[0] * w, lay.dst[1] * h, lay.dst[2] * w, lay.dst[3] * h, [document.createElement('canvas'), document.createElement('canvas')]);
  }
  orig.style.clipPath = `inset(0 ${(1 - app.split) * 100}% 0 0)`;
  $('splitter').style.left = app.split * 100 + '%';
}

// fit the output canvas into the viewport, preserving its pixel aspect
function layoutFrame() {
  const vp = $('viewport'), [W, H] = renderer.size;
  if (!W) return;
  const pad = document.fullscreenElement ? 0 : 24;
  const k = Math.min((vp.clientWidth - pad) / W, (vp.clientHeight - pad) / H);
  const f = $('frame');
  const w = Math.floor(W * k) + 'px', h = Math.floor(H * k) + 'px';
  if (f.style.width !== w || f.style.height !== h) { f.style.width = w; f.style.height = h; }
}
window.addEventListener('resize', () => { layoutFrame(); });

// ---------- render loop ----------
// The Default look follows the theme: in light mode its two colours trade places.
// Any look that picks its own colours is left exactly as chosen.
function view() {
  const plain = s.colorMode === 'mono' && s.bgMode === 'solid' && s.fg === DEFAULTS.fg && s.bg === DEFAULTS.bg;
  // invert as well, so bright parts of the picture stay bright instead of turning into dark ink
  return plain && document.documentElement.dataset.theme === 'light' ? { ...s, fg: s.bg, bg: '#ffffff', invert: !s.invert } : s;
}
new MutationObserver(() => { app.needProcess = true; renderer.resetHistory(); }).observe(document.documentElement, { attributeFilter: ['data-theme'] });
function processNow(blend) {
  app.result = pipe.process(src.el, view(), blend);
  return app.result;
}
let demoDrawn = -Infinity;
function tick(ts) {
  requestAnimationFrame(tick);
  if (app.exporting || !renderer) return;
  const dt = Math.min(250, ts - (app.lastTs || ts));
  app.lastTs = ts;
  try {
    if (src.kind === 'demo') {
      // the stand-in plasma is not worth a phone's battery at full rate
      if (ts - demoDrawn > (matchMedia('(pointer: coarse)').matches ? 66 : 0)) { demoDrawn = ts; drawDemo(ts / 1000); app.needProcess = true; }
    }
    else if (src.kind === 'video') {
      if (!video.paused && (src.outPoint || src.inPoint) && (video.currentTime >= src.trimOut || video.currentTime < src.trimIn - 0.05)) video.currentTime = src.trimIn;
      if (video.currentTime !== app.lastVideoTime) { app.lastVideoTime = video.currentTime; app.needProcess = true; }
    } else if (src.kind === 'webcam') app.needProcess = true;
    if (app.result?.animated) {
      app.animAcc += dt;
      if (app.animAcc >= 1000 / s.exportFps) { app.animAcc %= 1000 / s.exportFps; app.needProcess = true; }
    }
    if (app.needProcess && src.el) { processNow(); app.needProcess = false; app.needRender = true; }
    if (s.grain > 0 || s.flicker > 0) app.needRender = true;
    if (app.needRender && app.result) {
      const r0 = performance.now();
      renderer.render({ ...app.result, s: view(), time: ts / 1000 });
      app.gpuMs = performance.now() - r0;
      app.needRender = false;
      layoutFrame();
      if ($('split').checked) drawSplit();
      app.frames++;
    }
    if (ts - app.fpsT > 500) {
      app.fps = (app.frames * 1000) / (ts - app.fpsT);
      app.frames = 0; app.fpsT = ts;
      if ($('hudToggle').checked && app.result) {
        const t = pipe.timings, g = app.result.grid, [W, H] = renderer.size;
        $('hud').textContent = `${app.fps.toFixed(0)} fps  grid ${g.cols}×${g.rows}  out ${W}×${H}\n` +
          `sample ${t.sample.toFixed(1)}  filter ${t.filter.toFixed(1)}  mode ${t.mode.toFixed(1)}  gpu ${(app.gpuMs || 0).toFixed(1)} ms`;
      }
    }
    updateTransport();
  } catch (e) {
    fatal(e);
    app.needProcess = false; app.needRender = false;
  }
}
requestAnimationFrame(tick);

// ---------- exports ----------
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const baseName = () => `${src.name || 'ascii'}-${s.mode}`;

$('exportPng').onclick = async () => {
  if (!app.result) return;
  renderer.render({ ...app.result, s: view(), time: performance.now() / 1000 });
  download(await canvasToPng(out), baseName() + '.png');
};
const currentText = (ansi) => gridToText(app.result.grid, app.result.atlas, { ansi, withBg: ansi && s.bgMode === 'cell' });
$('copyText').onclick = async () => { if (app.result) { await navigator.clipboard.writeText(currentText(false)); toast('Frame copied as text'); } };
$('copyAnsi').onclick = async () => { if (app.result) { await navigator.clipboard.writeText(currentText(true)); toast('Frame copied with ANSI colours'); } };
$('copyHtml').onclick = async () => {
  if (!app.result) return;
  const html = gridToHTML(app.result.grid, app.result.atlas, s);
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([html], { type: 'text/plain' }) })]); }
  catch { await navigator.clipboard.writeText(html); }
  toast('Frame copied as HTML');
};

function modal(title, show = true) { $('modal').hidden = !show; $('modalTitle').textContent = title; $('progress').value = 0; $('modalText').textContent = ''; }
$('cancelExport').onclick = () => { app.cancel = true; };

/**
 * Renders every frame of the export range and hands it to sink(result, k).
 * Video: frame-accurate seeking over the trim range (with optional loop crossfade).
 * Image / demo / webcam: renders `liveSeconds` worth of frames.
 */
async function exportRange(title, fps, sink) {
  if (!src.el) return false;
  app.exporting = true; app.cancel = false;
  const wasPlaying = src.kind === 'video' && !video.paused;
  const resumeAt = video.currentTime;
  video.pause();
  modal(title);
  pipe.reset();
  renderer.resetHistory();
  const t0 = performance.now();
  try {
    let times, fadeN = 0, total;
    if (src.kind === 'video') {
      const start = src.trimIn, end = src.trimOut;
      total = Math.max(1, Math.floor((end - start) * fps + 1e-6));
      fadeN = Math.min(Math.floor(total / 2), Math.round(s.loopFade * fps));
      times = Array.from({ length: total }, (_, k) => start + k / fps);
    } else {
      total = Math.max(1, Math.round(s.liveSeconds * fps));
      times = Array.from({ length: total }, (_, k) => k / fps);
    }
    const count = total - fadeN;
    const tail = fadeN ? await src.tailVideo() : null;
    for (let k = 0; k < count; k++) {
      if (app.cancel) throw new Error('cancelled');
      let blend;
      if (src.kind === 'video') {
        await Source.seek(video, times[k]);
        if (k < fadeN) { await Source.seek(tail, times[total - fadeN + k]); blend = { src: tail, alpha: 1 - k / fadeN }; }
      } else if (src.kind === 'demo') drawDemo(times[k]);
      else if (src.kind === 'webcam') await new Promise((r) => setTimeout(r, 1000 / fps));
      const res = processNow(blend);
      await sink(res, k, times[k] - times[0]);
      if (k % 2 === 0 || k === count - 1) {
        $('progress').value = (k + 1) / count;
        const el = (performance.now() - t0) / 1000;
        $('modalText').textContent = `frame ${k + 1}/${count}  ${el.toFixed(1)}s  ~${((el / (k + 1)) * (count - k - 1)).toFixed(0)}s left`;
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    return true;
  } catch (e) {
    if (e.message === 'cancelled') toast('Export cancelled'); else fatal(e);
    return false;
  } finally {
    modal('', false);
    app.exporting = false;
    pipe.reset();
    renderer.resetHistory();
    if (src.kind === 'video') { await Source.seek(video, resumeAt); if (wasPlaying) video.play(); }
    app.needProcess = true;
  }
}

$('exportFrames').onclick = async () => {
  const fps = s.exportFps;
  const fw = new FramesWriter(fps);
  const ok = await exportRange('Exporting .frames…', fps, (res) => fw.add(gridToText(res.grid, res.atlas, { ansi: s.framesAnsi, withBg: s.framesAnsi && s.bgMode === 'cell' })));
  if (ok) { download(fw.blob(), baseName() + '.frames'); toast(`${fw.count} frames exported as ${baseName()}.frames`); }
};

$('exportGif').onclick = async () => {
  const { GifWriter } = await import('./export/gif.js');
  let gw;
  const ok = await exportRange('Exporting GIF…', s.gifFps, (res, k, t) => {
    renderer.render({ ...res, s: view(), time: t });
    if (!gw) { const [W, H] = renderer.size; gw = new GifWriter(Math.max(2, Math.round(W * s.gifScale)), Math.max(2, Math.round(H * s.gifScale)), s.gifFps); }
    gw.add(out);
  });
  if (ok && gw) download(gw.blob(), baseName() + '.gif');
};

$('exportVideo').onclick = async () => {
  let vw;
  try {
    const { createVideoWriter } = await import('./export/video.js');
    const ok = await exportRange(`Exporting ${s.videoFormat.toUpperCase()}…`, s.exportFps, async (res, k, t) => {
      renderer.render({ ...res, s: view(), time: t });
      if (!vw) {
        const [W, H] = renderer.size;
        vw = await createVideoWriter({ width: Math.round(W * s.videoScale), height: Math.round(H * s.videoScale), fps: s.exportFps, format: s.videoFormat, bitrate: s.videoBitrate * 1e6 });
      }
      await vw.add(out);
    });
    if (ok && vw) {
      modal('Finalizing…');
      const blob = await vw.finish();
      modal('', false);
      download(blob, baseName() + '.' + s.videoFormat);
      toast(`Video exported (${vw.codec}, ${vw.width}×${vw.height})`);
    } else if (vw) await vw.cancel();
  } catch (e) { modal('', false); fatal(e); }
};

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  if (document.querySelector('splash-screen, dialog[open]') || e.target.matches('input[type=text], textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); togglePlay(); }
  else if (k === 'arrowleft') { e.preventDefault(); step(-1); }
  else if (k === 'arrowright') { e.preventDefault(); step(1); }
  else if (k === 's') $('exportPng').click();
  else if (k === 'b') { $('split').checked = !$('split').checked; $('split').onchange(); }
  else if (k === 'h') { document.body.classList.toggle('no-panel'); setTimeout(layoutFrame, 0); }
  else if (k === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else $('viewport').requestFullscreen(); }
});
document.addEventListener('fullscreenchange', () => setTimeout(layoutFrame, 50));

// ---------- simple panel: the few controls that change the look most ----------
for (const [key, label] of [['mode', 'Mode'], ['colorMode', 'Colour'], ['cols', 'Detail'], ['glow', 'Glow']]) {
  const { row } = ui.rows.get(key);
  row.querySelector('.name').textContent = label;
  $('quick').append(row);
}

// ---------- entering the studio: the bars slide in while the splash opens ----------
document.querySelector('splash-screen').addEventListener('enter', () => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const [id, from] of [['topbar', '0 -100%'], ['panel', '100% 0'], ['transport', '0 100%']])
    $(id).animate({ translate: [from, '0 0'] }, { duration: 420, delay: 220, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
});

// ---------- command palette ----------
const palette = document.querySelector('command-palette');
$('commands').onclick = () => palette.open();
// a range input clamps and rounds for us, then its own listener applies the value
const setControl = (input, value) => { input.value = value; input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change')); };
function focusControl(input) {
  document.body.classList.remove('no-panel');
  if (input.closest('#advanced')) $('advanced').open = true;
  const group = input.closest('.group');
  if (group) group.open = true;
  input.scrollIntoView({ block: 'center' });
  input.focus();
}
palette.commands = () => {
  const list = [];
  const add = (group, title, run, number) => list.push({ group, title, run, number });
  const click = (group, title, id) => add(group, title, () => $(id).click());
  click('Import', 'Open file', 'file'); click('Import', src.kind === 'webcam' ? 'Stop webcam' : 'Use webcam', 'webcam'); click('Import', 'Load settings', 'importJson');
  for (const [title, id] of [['PNG', 'exportPng'], ['GIF', 'exportGif'], ['Video', 'exportVideo'], ['.frames', 'exportFrames'], ['Settings', 'exportJson']]) click('Export', `Export ${title}`, id);
  click('Export', 'Copy as text', 'copyText'); click('Export', 'Copy as ANSI', 'copyAnsi'); click('Export', 'Copy as HTML', 'copyHtml');
  click('Look', 'Randomize', 'randomize'); click('Look', 'Reset to default', 'reset');
  add('View', 'Toggle light / dark', () => document.querySelector('#topbar theme-toggle').toggle());
  add('View', 'Show or hide panel', () => { document.body.classList.toggle('no-panel'); setTimeout(layoutFrame, 0); });
  for (const o of $('preset').querySelectorAll('option')) if (o.value) add('Preset', o.value, () => { $('preset').value = o.value; $('preset').onchange(); });
  for (const [, { input, c, row }] of ui.rows) {
    if (row.hidden) continue;
    if (c.type === 'select') for (const [k, v] of Object.entries(c.options)) add(c.label, `${c.label}: ${v}`, () => setControl(input, k));
    else if (c.type === 'check') add('Toggle', c.label, () => input.click());
    else if (c.type === 'range') add('Set', c.label, (n) => (n === undefined ? focusControl(input) : setControl(input, n)), true);
  }
  return list;
};

// ---------- self-test hook (tools/selftest) ----------
if (new URLSearchParams(location.search).has('selftest')) import('./selftest.js').then((m) => m.run(window.asciiStudio, { src, afterLoad, exportRange }));
