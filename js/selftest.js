// Automated smoke test, enabled with ?selftest[&clip=name.mp4][&exports=1][&loop=seconds].
// Renders every mode under several colour modes and posts PNG snapshots and a JSON log to
// tools/serve.py (POST /selftest/<name>). With exports=1 it also runs the Export menu's makers.
import { DEFAULTS, MODES } from './state.js';
import { BUILTIN, resolvePreset } from './presets.js';
import { Source } from './source.js';

const BASE = { ...DEFAULTS, cols: 120 };

const post = (name, body) => fetch('/selftest/' + name, { method: 'POST', body });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function snapshotTasks(only) {
  const tasks = [];
  const wanted = (group) => !only || only === group;
  if (wanted('modes')) {
    for (const mode of Object.keys(MODES)) {
      for (const colorMode of ['mono', 'original', 'duotone']) {
        tasks.push([`mode-${mode}-${colorMode}`, { ...BASE, mode, colorMode }]);
      }
    }
  }
  if (wanted('presets')) {
    for (const name of Object.keys(BUILTIN)) {
      tasks.push([`preset-${name.replace(/\W+/g, '_')}`, resolvePreset(name)]);
    }
  }
  if (wanted('dither')) {
    for (const dither of ['none', 'fs', 'atkinson', 'bayer4', 'r2', 'jjn']) {
      tasks.push([`dither-${dither}`, { ...BASE, dither, ramp: 'standard', cols: 100 }]);
    }
    for (const dither of ['none', 'fs', 'bayer8']) {
      tasks.push([`braille-${dither}`, { ...BASE, mode: 'braille', dither, cols: 100 }]);
    }
  }
  return tasks;
}

async function snapshot(studio, log, name, settings) {
  const { renderer, pipe } = studio;
  studio.setSettings(settings);
  const startedAt = performance.now();
  let result;
  const passes = settings.mode === 'matrix' ? 40 : 2; // the rain needs a few steps to fill in
  for (let i = 0; i < passes; i++) result = studio.process();
  const processedAt = performance.now();
  renderer.render({ ...result, s: studio.settings, time: 1 });
  const renderedAt = performance.now();
  const blob = await new Promise((resolve) => renderer.canvas.toBlob(resolve, 'image/png'));
  await post(name + '.png', blob);
  log.cases.push({
    name,
    grid: `${result.grid.cols}x${result.grid.rows}`,
    px: renderer.size.join('x'),
    cpuMs: +(processedAt - startedAt).toFixed(1),
    drawMs: +(renderedAt - processedAt).toFixed(1),
    ...pipe.timings,
  });
}

async function checkExports(studio, makers, loopFade, log, report) {
  // low rates and one second of stills keep this quick
  const quick = {
    ...BASE,
    cols: 80,
    colorMode: 'original',
    glow: 1,
    loopFade,
    exportFps: 10,
    gifFps: 8,
    gifScale: 0.4,
    liveSeconds: 1,
  };
  const exports = [
    ['export.webm', { videoFormat: 'webm' }, makers.makeVideo],
    ['export.mp4', { videoFormat: 'mp4' }, makers.makeVideo],
    ['export.frames', { framesAnsi: true }, makers.makeFrames],
    ['export.gif', {}, makers.makeGif],
  ];
  for (const [name, settings, make] of exports) {
    try {
      studio.setSettings({ ...quick, ...settings });
      const made = await make();
      if (!made?.blob.size) {
        report(name, 'the export produced nothing');
        continue;
      }
      log.cases.push({ name, bytes: made.blob.size });
      await post(name, made.blob);
    } catch (error) {
      report(name, error);
    }
  }
}

export async function run(studio, { src, afterLoad, makers }) {
  const query = new URLSearchParams(location.search);
  const log = { ok: true, errors: [], cases: [], ua: navigator.userAgent };
  const report = (where, error) => {
    log.ok = false;
    log.errors.push(`${where}: ${error?.stack || error}`);
  };
  window.addEventListener('error', (event) => report('window', event.error || event.message));
  try {
    const clip = query.get('clip');
    if (clip) {
      await src.loadVideo('test-videos/' + clip, clip);
      afterLoad();
      // a refused autoplay is fine: the clip is paused straight away
      await src.video.play().catch(() => {});
      src.video.pause();
      await Source.seek(src.video, Number(query.get('t') || 1.5));
    }
    studio.app.exporting = true; // stops the live render loop from touching the video and canvas
    for (const [name, settings] of snapshotTasks(query.get('only'))) {
      try {
        await snapshot(studio, log, name, settings);
      } catch (error) {
        report(name, error);
      }
      await sleep(10);
    }
    if (query.get('exports')) {
      await checkExports(studio, makers, Number(query.get('loop') || 0), log, report);
    }
    if (studio.app.error) report('app', studio.app.error);
  } catch (error) {
    report('selftest', error);
  }
  await post('log.json', JSON.stringify(log, null, 2));
  await post('done', 'done');
}
