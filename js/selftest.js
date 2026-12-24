// Automated smoke test, enabled with ?selftest[&clip=name.mp4][&exports=1].
// Renders every mode under several colour modes, posts PNG snapshots + a JSON log to
// tools/serve.py (POST /selftest/<name>), and optionally runs each exporter on a short range.
import { DEFAULTS, MODES } from './state.js';
import { BUILTIN, resolvePreset } from './presets.js';
import { Source } from './source.js';
import { gridToText, FramesWriter } from './export/frames.js';

const post = (name, body) => fetch('/selftest/' + name, { method: 'POST', body });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function run(studio, { src, afterLoad, exportRange }) {
  const q = new URLSearchParams(location.search);
  const log = { ok: true, errors: [], cases: [], ua: navigator.userAgent };
  const err = (where, e) => { log.ok = false; log.errors.push(`${where}: ${e?.stack || e}`); };
  window.addEventListener('error', (e) => err('window', e.error || e.message));
  try {
    const clip = q.get('clip');
    if (clip) {
      await src.loadVideo('test-videos/' + clip, clip);
      afterLoad();
      await src.video.play().catch(() => {});
      src.video.pause();
      await Source.seek(src.video, Number(q.get('t') || 1.5));
    }
    studio.app.exporting = true; // stop the live render loop from touching the video/canvas
    const { renderer, pipe } = studio;
    const canvas = renderer.canvas;
    const snap = async (name, settings) => {
      studio.setSettings(settings);
      const t0 = performance.now();
      let res;
      for (let i = 0; i < (settings.mode === 'matrix' ? 40 : 2); i++) res = studio.process(); // matrix needs a few steps
      const t1 = performance.now();
      renderer.render({ ...res, s: studio.settings, time: 1 });
      const t2 = performance.now();
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      await post(name + '.png', blob);
      log.cases.push({ name, grid: `${res.grid.cols}x${res.grid.rows}`, px: renderer.size.join('x'), cpuMs: +(t1 - t0).toFixed(1), gpuMs: +(t2 - t1).toFixed(1), ...pipe.timings });
    };
    const only = q.get('only');
    const base = { ...DEFAULTS, cols: 120 };
    const tasks = [];
    if (!only || only === 'modes') for (const mode of Object.keys(MODES)) for (const colorMode of ['mono', 'original', 'duotone'])
      tasks.push([`mode-${mode}-${colorMode}`, { ...base, mode, colorMode }]);
    if (!only || only === 'presets') for (const name of Object.keys(BUILTIN)) tasks.push([`preset-${name.replace(/\W+/g, '_')}`, resolvePreset(name)]);
    if (!only || only === 'dither') for (const dither of ['none', 'fs', 'atkinson', 'bayer4', 'r2', 'jjn']) tasks.push([`dither-${dither}`, { ...base, dither, ramp: 'standard', cols: 100 }]);
    if (!only || only === 'dither') for (const dither of ['none', 'fs', 'bayer8']) tasks.push([`braille-${dither}`, { ...base, mode: 'braille', dither, cols: 100 }]);
    for (const [name, st] of tasks) { try { await snap(name, st); } catch (e) { err(name, e); } await sleep(10); }

    if (q.get('exports')) {
      const { createVideoWriter } = await import('./export/video.js');
      const { GifWriter } = await import('./export/gif.js');
      studio.setSettings({ ...base, colorMode: 'original', glow: 1 });
      const N = 30;
      const frame = async (k) => { if (src.kind === 'video') await Source.seek(src.video, 0.5 + k / 30); return studio.process(); };
      try {
        const fw = new FramesWriter(30);
        for (let k = 0; k < 10; k++) { const r = await frame(k); fw.add(gridToText(r.grid, r.atlas, { ansi: k % 2 === 1 })); }
        await post('export.frames', fw.blob());
      } catch (e) { err('frames', e); }
      for (const format of ['webm', 'mp4']) {
        try {
          let vw;
          for (let k = 0; k < N; k++) {
            const r = await frame(k);
            renderer.render({ ...r, s: studio.settings, time: k / 30 });
            if (!vw) vw = await createVideoWriter({ width: renderer.size[0], height: renderer.size[1], fps: 30, format, bitrate: 6e6 });
            await vw.add(canvas);
          }
          const blob = await vw.finish();
          log.cases.push({ name: 'video-' + format, codec: vw.codec, bytes: blob.size });
          await post('export.' + format, blob);
        } catch (e) { err('video-' + format, e); }
      }
      try {
        let gw;
        for (let k = 0; k < 12; k++) {
          const r = await frame(k);
          renderer.render({ ...r, s: studio.settings, time: k / 12 });
          gw ||= new GifWriter(Math.round(renderer.size[0] * 0.4), Math.round(renderer.size[1] * 0.4), 12);
          gw.add(canvas);
        }
        await post('export.gif', gw.blob());
      } catch (e) { err('gif', e); }
    }
    if (q.get('loop')) {
      // the real export path (as used by the buttons) with a seamless-loop crossfade
      const { createVideoWriter } = await import('./export/video.js');
      studio.setSettings({ ...base, colorMode: 'original', loopFade: Number(q.get('loop')), exportFps: 15, cols: 80 });
      src.inPoint = 0; src.outPoint = 3;
      studio.app.exporting = false;
      let vw;
      const ok = await exportRange('loop', 15, async (res, k, t) => {
        renderer.render({ ...res, s: studio.settings, time: t });
        vw ||= await createVideoWriter({ width: renderer.size[0], height: renderer.size[1], fps: 15, format: 'webm', bitrate: 4e6 });
        await vw.add(canvas);
      });
      if (!ok) err('loop', 'exportRange returned false');
      else await post('loop.webm', await vw.finish());
    }
    if (studio.app.error) err('app', studio.app.error);
  } catch (e) { err('selftest', e); }
  await post('log.json', JSON.stringify(log, null, 2));
  await post('done', 'done');
}
