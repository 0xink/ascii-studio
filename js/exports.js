// The Export menu: PNG, text, .frames, GIF and video.
import { Source } from './source.js';
import { gridToText, gridToHTML, FramesWriter } from './export/frames.js';
import { canvasToPng } from './export/png.js';
import { drawDemo } from './demo.js';
import { $, toast, download } from './dom.js';

/** `view` returns the settings as drawn (themed); `fail` records an error and shows it. */
export function initExports({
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
}) {
  const baseName = () => `${src.name || 'ascii'}-${settings.mode}`;
  const drawFrame = (result, time) => renderer.render({ ...result, s: view(), time });

  /** One frame as plain text, or with ANSI colour codes. */
  function frameText({ grid, atlas }, ansi) {
    return gridToText(grid, atlas, { ansi, withBg: ansi && settings.bgMode === 'cell' });
  }

  function showProgress(title) {
    $('modal').hidden = false;
    $('modalTitle').textContent = title;
    $('progress').value = 0;
    $('modalText').textContent = '';
  }
  const hideProgress = () => ($('modal').hidden = true);
  $('cancelExport').onclick = () => (app.cancel = true);

  /**
   * Draws every frame of the export and hands each to sink(result, seconds).
   * A video is sought frame by frame, with an optional loop crossfade. Anything else is
   * recorded for `liveSeconds`. Resolves to false if it was cancelled or failed.
   */
  async function renderFrames(title, fps, sink) {
    if (!src.el) return false;
    app.exporting = true;
    app.cancel = false;
    const wasPlaying = src.kind === 'video' && !video.paused;
    const resumeAt = video.currentTime;
    video.pause();
    showProgress(title);
    pipe.reset();
    renderer.resetHistory();
    const startedAt = performance.now();
    try {
      const isVideo = src.kind === 'video';
      const seconds = isVideo ? src.duration : settings.liveSeconds;
      const total = Math.max(1, Math.floor(seconds * fps + 1e-6));
      // a loop drops its last frames and fades them into the first ones instead
      const fade = isVideo
        ? Math.min(Math.floor(total / 2), Math.round(settings.loopFade * fps))
        : 0;
      const count = total - fade;
      const tail = fade ? await src.tailVideo() : null;
      for (let k = 0; k < count; k++) {
        if (app.cancel) throw new Error('cancelled');
        let blend;
        if (src.kind === 'video') {
          await Source.seek(video, k / fps);
          if (k < fade) {
            await Source.seek(tail, (total - fade + k) / fps);
            blend = { src: tail, alpha: 1 - k / fade };
          }
        } else if (src.kind === 'demo') {
          drawDemo(k / fps);
        } else if (src.kind === 'webcam') {
          await new Promise((resolve) => setTimeout(resolve, 1000 / fps));
        }
        await sink(processNow(blend), k / fps);
        if (k % 2 === 0 || k === count - 1) {
          showCount(k + 1, count, startedAt);
          await new Promise((resolve) => setTimeout(resolve, 0)); // let the dialog repaint
        }
      }
      return true;
    } catch (error) {
      if (error.message === 'cancelled') toast('Export cancelled');
      else fail(error);
      return false;
    } finally {
      hideProgress();
      app.exporting = false;
      pipe.reset();
      renderer.resetHistory();
      if (src.kind === 'video') {
        await Source.seek(video, resumeAt);
        if (wasPlaying) video.play();
      }
      app.needProcess = true;
    }
  }

  function showCount(done, count, startedAt) {
    const elapsed = (performance.now() - startedAt) / 1000;
    const left = (elapsed / done) * (count - done);
    $('progress').value = done / count;
    $('modalText').textContent =
      `frame ${done}/${count}  ${elapsed.toFixed(1)}s  ~${left.toFixed(0)}s left`;
  }

  // Each maker resolves to null if the export was cancelled or failed.

  async function makeFrames() {
    const fps = settings.exportFps;
    const writer = new FramesWriter(fps);
    const done = await renderFrames('Exporting .frames…', fps, (result) => {
      writer.add(frameText(result, settings.framesAnsi));
    });
    return done ? { blob: writer.blob(), count: writer.count } : null;
  }

  async function makeGif() {
    const { GifWriter } = await import('./export/gif.js');
    let writer;
    const done = await renderFrames('Exporting GIF…', settings.gifFps, (result, time) => {
      drawFrame(result, time);
      if (!writer) {
        const [width, height] = renderer.size;
        const scaled = (length) => Math.max(2, Math.round(length * settings.gifScale));
        writer = new GifWriter(scaled(width), scaled(height), settings.gifFps);
      }
      writer.add(out);
    });
    return done && writer ? { blob: writer.blob() } : null;
  }

  async function makeVideo() {
    const { createVideoWriter } = await import('./export/video.js');
    const { videoFormat: format, exportFps: fps } = settings;
    const openWriter = () => {
      const [width, height] = renderer.size;
      return createVideoWriter({
        width: Math.round(width * settings.videoScale),
        height: Math.round(height * settings.videoScale),
        fps,
        format,
        bitrate: settings.videoBitrate * 1e6,
      });
    };
    let writer;
    const title = `Exporting ${format.toUpperCase()}…`;
    const done = await renderFrames(title, fps, async (result, time) => {
      drawFrame(result, time);
      writer ||= await openWriter();
      await writer.add(out);
    });
    if (!done || !writer) {
      await writer?.cancel();
      return null;
    }
    showProgress('Finalizing…');
    try {
      const blob = await writer.finish();
      return { blob, format, codec: writer.codec, width: writer.width, height: writer.height };
    } finally {
      hideProgress();
    }
  }

  $('exportPng').onclick = async () => {
    if (!app.result) return;
    drawFrame(app.result, performance.now() / 1000);
    download(await canvasToPng(out), baseName() + '.png');
  };
  $('copyText').onclick = async () => {
    if (!app.result) return;
    await navigator.clipboard.writeText(frameText(app.result, false));
    toast('Frame copied as text');
  };
  $('copyAnsi').onclick = async () => {
    if (!app.result) return;
    await navigator.clipboard.writeText(frameText(app.result, true));
    toast('Frame copied with ANSI colours');
  };
  $('copyHtml').onclick = async () => {
    if (!app.result) return;
    const html = gridToHTML(app.result.grid, app.result.atlas, settings);
    const as = (type) => new Blob([html], { type });
    try {
      const item = new ClipboardItem({
        'text/html': as('text/html'),
        'text/plain': as('text/plain'),
      });
      await navigator.clipboard.write([item]);
    } catch {
      await navigator.clipboard.writeText(html); // not every browser can copy HTML
    }
    toast('Frame copied as HTML');
  };
  $('exportFrames').onclick = async () => {
    const frames = await makeFrames();
    if (!frames) return;
    download(frames.blob, baseName() + '.frames');
    toast(`${frames.count} frames exported as ${baseName()}.frames`);
  };
  $('exportGif').onclick = async () => {
    const gif = await makeGif();
    if (gif) download(gif.blob, baseName() + '.gif');
  };
  $('exportVideo').onclick = async () => {
    const clip = await makeVideo();
    if (!clip) return;
    download(clip.blob, `${baseName()}.${clip.format}`);
    toast(`Video exported (${clip.codec}, ${clip.width}×${clip.height})`);
  };

  return { makeFrames, makeGif, makeVideo };
}
