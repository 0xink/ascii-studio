// ASCII Studio: settings, sources, transport and the render loop. The rest is wired in from here.
import { DEFAULTS, START, sanitize } from './state.js';
import { SettingsUI } from './ui.js';
import { Pipeline } from './pipeline.js';
import { Renderer } from './gl/renderer.js';
import { Source } from './source.js';
import { diff } from './presets.js';
import { demo, drawDemo } from './demo.js';
import { $, showError, toast } from './dom.js';
import { icon } from './icons.js';
import { shortcut } from './keys.js';
import { initLooks } from './looks.js';
import { initSplit } from './split.js';
import { initExports } from './exports.js';
import { initCommands } from './commands.js';
import { needsWebGL2 } from '../ui/needs-webgl2.js';

const SETTINGS_KEY = 'ascii-studio.settings.v2';
const RENDER_ONLY = new Set([
  'glow',
  'glowThreshold',
  'glowRadius',
  'glowTint',
  'glowTintAmt',
  'persistence',
  'scanlines',
  'scanlinePeriod',
  'curvature',
  'vignette',
  'chroma',
  'grain',
  'flicker',
  'mosaicGap',
  'mosaicRadius',
  'dotShape',
  'dotScale',
]);
const NO_EFFECT = new Set([
  'exportFps',
  'framesAnsi',
  'videoFormat',
  'videoScale',
  'videoBitrate',
  'loopFade',
  'gifScale',
  'gifFps',
  'liveSeconds',
]);

// changed in place and never replaced, so other modules can hold on to it
const settings = sanitize(loadJSON(SETTINGS_KEY) || START);
const out = $('out');
const video = $('video');
const app = {
  needProcess: true,
  needRender: true,
  result: null,
  lastVideoTime: -1,
  exporting: false,
  cancel: false,
  split: 0.5, // share of the picture showing the A side
  // frame counting for the HUD and animated modes
  fps: 0,
  frames: 0,
  fpsT: 0,
  animAcc: 0,
  lastTs: 0,
  error: null,
};
function createRenderer() {
  try {
    return new Renderer(out);
  } catch (error) {
    // asked for only now: asking first would fix the context's options before Renderer can
    if (!out.getContext('webgl2')) needsWebGL2();
    else fail(error);
    throw error;
  }
}
const renderer = createRenderer();
const pipe = new Pipeline();
const src = new Source(video);
window.asciiStudio = {
  settings,
  app,
  pipe,
  renderer,
  src,
  setSettings,
  process: () => processNow(),
};

const showDemo = () => {
  src.kind = 'demo';
  src.el = demo;
  src.name = 'demo';
};
showDemo();

const ui = new SettingsUI($('controls'), settings, (key) => {
  $('preset').value = '';
  if (NO_EFFECT.has(key)) {
    saveSettings();
    return;
  }
  if (RENDER_ONLY.has(key)) app.needRender = true;
  else app.needProcess = true;
  saveSettings();
});
function setSettings(next) {
  Object.keys(settings).forEach((k) => delete settings[k]);
  Object.assign(settings, sanitize(next));
  $('preset').value = '';
  ui.refresh();
  app.needProcess = true;
  saveSettings();
}
let saveTimer;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(
    () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(diff(settings))),
    300,
  );
}
function loadJSON(k) {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
}

function fail(e) {
  app.error = String(e.message || e);
  showError(e);
}
window.addEventListener('error', (e) => fail(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => fail(e.reason));

async function openFile(file) {
  if (app.exporting) return toast('Finish or cancel the export first', true);
  try {
    await src.loadFile(file);
    afterLoad();
  } catch (e) {
    fail(e);
  }
}
function afterLoad() {
  document.querySelector('splash-screen')?.enter();
  pipe.reset();
  renderer.resetHistory();
  app.needProcess = true;
  app.lastVideoTime = -1;
  if (src.kind === 'video') video.play().catch(() => {});
  updatePlayButton();
  updateVideoControls();
  updateWebcamButton();
}
$('file').onchange = $('splashFile').onchange = (e) => {
  if (e.target.files[0]) openFile(e.target.files[0]);
  e.target.value = '';
};
$('webcam').onclick = async () => {
  if (src.kind === 'webcam') {
    src.stopWebcam();
    showDemo();
    return afterLoad();
  }
  try {
    await src.startWebcam();
    afterLoad();
  } catch (e) {
    fail(e);
  }
};
function updateWebcamButton() {
  const on = src.kind === 'webcam';
  $('webcam').firstChild.textContent = on ? 'Stop webcam' : 'Webcam';
  $('webcam').querySelector('small').textContent = on
    ? 'Turns the camera off.'
    : 'Live ASCII from your camera.';
}
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
document.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const f = e.dataTransfer.files[0];
  if (f) openFile(f);
});

const fmtTime = (t) => {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`;
};
function updatePlayButton() {
  $('play').innerHTML = icon(src.kind === 'video' && !video.paused ? 'pause' : 'play');
}
function togglePlay() {
  if (src.kind !== 'video') return;
  if (video.paused) video.play();
  else video.pause();
  updatePlayButton();
}
function step(dir) {
  if (src.kind !== 'video') return;
  video.pause();
  updatePlayButton();
  video.currentTime = Math.min(
    src.duration,
    Math.max(0, video.currentTime + dir / settings.exportFps),
  );
}
$('play').onclick = togglePlay;
$('stepBack').onclick = () => step(-1);
$('stepFwd').onclick = () => step(1);
// the timeline follows the video except while it is being dragged
let scrubbing = false;
$('scrub').onpointerdown = () => (scrubbing = true);
window.addEventListener('pointerup', () => (scrubbing = false));
window.addEventListener('pointercancel', () => (scrubbing = false));
$('scrub').oninput = () => {
  if (src.kind === 'video') video.currentTime = $('scrub').value * src.duration;
};
function updateMuteButton() {
  $('mute').innerHTML = icon(video.muted ? 'muted' : 'sound');
}
$('mute').onclick = () => {
  video.muted = !video.muted;
  updateMuteButton();
};
$('stepBack').innerHTML = icon('back');
$('stepFwd').innerHTML = icon('forward');
function updateVideoControls() {
  for (const id of ['play', 'stepBack', 'stepFwd', 'scrub', 'mute']) {
    $(id).disabled = src.kind !== 'video';
  }
}
updatePlayButton();
updateVideoControls();
updateMuteButton();
video.onplay = video.onpause = updatePlayButton;
function updateTransport() {
  const d = src.duration;
  if (src.kind === 'video' && d) {
    if (!scrubbing) $('scrub').value = video.currentTime / d;
    $('time').textContent = `${fmtTime(video.currentTime)} / ${fmtTime(d)}`;
  } else {
    $('time').textContent = src.kind === 'none' ? '—' : src.kind;
  }
}

initLooks({ settings, setSettings, renderer, pipe });
const drawSplit = initSplit({ app, renderer, pipe, src, settings });
$('hudToggle').onchange = () => {
  if (!$('hudToggle').checked) $('hud').textContent = '';
};

// fit the output canvas into the viewport, preserving its pixel aspect
function layoutFrame() {
  const vp = $('viewport');
  const [W, H] = renderer.size;
  if (!W) return;
  const pad = document.fullscreenElement ? 0 : 24;
  const k = Math.min((vp.clientWidth - pad) / W, (vp.clientHeight - pad) / H);
  const f = $('frame');
  const w = Math.floor(W * k) + 'px';
  const h = Math.floor(H * k) + 'px';
  if (f.style.width !== w || f.style.height !== h) {
    f.style.width = w;
    f.style.height = h;
  }
}
window.addEventListener('resize', () => {
  layoutFrame();
});

// The Default look follows the theme: in light mode its two colours trade places.
// Any look that picks its own colours is left exactly as chosen.
function view() {
  const plain =
    settings.colorMode === 'mono' &&
    settings.bgMode === 'solid' &&
    settings.fg === DEFAULTS.fg &&
    settings.bg === DEFAULTS.bg;
  const light = document.documentElement.dataset.theme === 'light';
  if (!plain || !light) return settings;
  // invert as well, so bright parts of the picture stay bright instead of turning into dark ink
  return { ...settings, fg: settings.bg, bg: '#ffffff', invert: !settings.invert };
}
new MutationObserver(() => {
  app.needProcess = true;
  renderer.resetHistory();
}).observe(document.documentElement, { attributeFilter: ['data-theme'] });
function processNow(blend) {
  app.result = pipe.process(src.el, view(), blend);
  return app.result;
}
let demoDrawn = -Infinity;
function tick(ts) {
  requestAnimationFrame(tick);
  if (app.exporting) return;
  const dt = Math.min(250, ts - (app.lastTs || ts));
  app.lastTs = ts;
  try {
    if (src.kind === 'demo') {
      // the stand-in plasma is not worth a phone's battery at full rate
      if (ts - demoDrawn > (matchMedia('(pointer: coarse)').matches ? 66 : 0)) {
        demoDrawn = ts;
        drawDemo(ts / 1000);
        app.needProcess = true;
      }
    } else if (src.kind === 'video') {
      if (video.currentTime !== app.lastVideoTime) {
        app.lastVideoTime = video.currentTime;
        app.needProcess = true;
      }
    } else if (src.kind === 'webcam') app.needProcess = true;
    if (app.result?.animated) {
      app.animAcc += dt;
      if (app.animAcc >= 1000 / settings.exportFps) {
        app.animAcc %= 1000 / settings.exportFps;
        app.needProcess = true;
      }
    }
    if (app.needProcess && src.el) {
      processNow();
      app.needProcess = false;
      app.needRender = true;
    }
    if (settings.grain > 0 || settings.flicker > 0) app.needRender = true;
    if (app.needRender && app.result) {
      const r0 = performance.now();
      renderer.render({ ...app.result, s: view(), time: ts / 1000 });
      app.drawMs = performance.now() - r0;
      app.needRender = false;
      layoutFrame();
      if ($('split').checked) drawSplit();
      app.frames++;
    }
    if (ts - app.fpsT > 500) {
      app.fps = (app.frames * 1000) / (ts - app.fpsT);
      app.frames = 0;
      app.fpsT = ts;
      if ($('hudToggle').checked && app.result) {
        const t = pipe.timings;
        const g = app.result.grid;
        const [W, H] = renderer.size;
        const ms = (value) => value.toFixed(1);
        const spent = `sample ${ms(t.sample)}  filter ${ms(t.filter)}  mode ${ms(t.mode)}`;
        $('hud').textContent =
          `${app.fps.toFixed(0)} fps  grid ${g.cols}×${g.rows}  out ${W}×${H}\n` +
          `${spent}  draw ${ms(app.drawMs || 0)} ms`;
      }
    }
    updateTransport();
  } catch (e) {
    fail(e);
    app.needProcess = false;
    app.needRender = false;
  }
}
requestAnimationFrame(tick);

const makers = initExports({
  app,
  src,
  video,
  pipe,
  renderer,
  out,
  settings,
  view,
  processNow,
  fail,
});

const actions = {
  play: togglePlay,
  back: () => step(-1),
  forward: () => step(1),
  snapshot: () => $('exportPng').click(),
  split: () => {
    $('split').checked = !$('split').checked;
    $('split').onchange();
  },
  panel: () => {
    document.body.classList.toggle('no-panel');
    setTimeout(layoutFrame, 0);
  },
  fullscreen: () =>
    document.fullscreenElement ? document.exitFullscreen() : $('viewport').requestFullscreen(),
};
document.addEventListener('keydown', (e) => {
  if (app.exporting || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('splash-screen, dialog[open]')) return;
  // the control itself, even when it sits inside a component's shadow root
  const action = shortcut(e.key, e.composedPath()[0]);
  if (!action) return;
  e.preventDefault();
  actions[action]();
});
document.addEventListener('fullscreenchange', () => setTimeout(layoutFrame, 50));

for (const [key, label] of [
  ['mode', 'Mode'],
  ['colorMode', 'Colour'],
  ['cols', 'Detail'],
  ['glow', 'Glow'],
]) {
  const { row } = ui.rows.get(key);
  row.querySelector('.name').textContent = label;
  $('quick').append(row);
}

document.querySelector('splash-screen')?.addEventListener('enter', () => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const [id, from] of [
    ['topbar', '0 -100%'],
    ['panel', '100% 0'],
    ['transport', '0 100%'],
  ])
    $(id).animate(
      { translate: [from, '0 0'] },
      { duration: 420, delay: 220, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
    );
});
initCommands({ app, ui, src, togglePanel: actions.panel });

// tools/selftest.sh drives the app through this
if (new URLSearchParams(location.search).has('selftest'))
  import('./selftest.js').then((m) => m.run(window.asciiStudio, { src, afterLoad, makers }));
