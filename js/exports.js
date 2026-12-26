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
    // the light theme draws in dark ink, which needs its white paper along to stay readable
    const withBg = ansi && (settings.bgMode === 'cell' || view() !== settings);
    return gridToText(grid, atlas, { ansi, withBg });
  }

  // inert as well as covered, or Tab would still reach the controls behind the dialog
  function lockPage(locked) {
    $('modal').hidden = !locked;
    for (const part of document.querySelectorAll('#topbar, main')) part.inert = locked;
  }

  function showProgress(title) {
    lockPage(true);
    $('modalTitle').textContent = title;
    $('progress').value = 0;
    $('modalText').textContent = '';
  }
  $('cancelExport').onclick = () => (app.cancel = true);

  /**
   * Draws every frame of the export and hands each to sink(result, seconds, slots), where
   * `slots` is how many frame times it lasts: more than one if a webcam outpaces the drawing.
   * A video is sought frame by frame, with an optional loop crossfade. Anything else is
   * recorded for `liveSeconds`. `finish` runs last, while the page is still locked.
   * Resolves to what `finish` returns, or false if it was cancelled or failed.
   */
  async function renderFrames(title, fps, sink, finish = () => true) {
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
    let recordingFrom;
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
      for (let k = 0, slots = 1; k < count; k += slots) {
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
          // wait until the frame is due, so the time spent drawing does not slow the recording
          recordingFrom ??= performance.now();
          const wait = recordingFrom + (k * 1000) / fps - performance.now();
          await new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)));
          // the picture taken now stands for every frame time that has passed
          const due = Math.floor(((performance.now() - recordingFrom) * fps) / 1000) + 1;
          slots = Math.max(1, Math.min(count, due) - k);
        }
        await sink(processNow(blend), k / fps, slots);
        if (src.kind === 'webcam' || k % 2 === 0 || k === count - 1) {
          showCount(k + slots, count, startedAt);
          await new Promise((resolve) => setTimeout(resolve, 0)); // let the dialog repaint
        }
      }
      return await finish();
    } catch (error) {
      if (error.message === 'cancelled') toast('Export cancelled');
      else fail(error);
      return false;
    } finally {
      lockPage(false);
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
    const done = await renderFrames('Exporting .frames…', fps, (result, _time, slots) => {
      writer.add(frameText(result, settings.framesAnsi), slots);
    });
    return done ? { blob: writer.blob(), count: writer.count } : null;
  }

  async function makeGif() {
    const { GifWriter } = await import('./export/gif.js');
    let writer;
    const done = await renderFrames('Exporting GIF…', settings.gifFps, (result, time, slots) => {
      drawFrame(result, time);
      if (!writer) {
        const [width, height] = renderer.size;
        const scaled = (length) => Math.max(2, Math.round(length * settings.gifScale));
        writer = new GifWriter(scaled(width), scaled(height), settings.gifFps);
      }
      writer.add(out, slots);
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
    const addFrame = async (result, time, slots) => {
      drawFrame(result, time);
      writer ||= await openWriter();
      await writer.add(out, slots);
    };
    const blob = await renderFrames(title, fps, addFrame, () => {
      showProgress('Finalizing…');
      return writer.finish();
    });
    if (!blob) {
      await writer?.cancel();
      return null;
    }
    return { blob, format, codec: writer.codec, width: writer.width, height: writer.height };
  }

  // one export at a time: they share the video, the canvas and the dialog
  let busy = false;
  const alone = (make) => async () => {
    if (busy) {
      toast('An export is already running', true);
      return null;
    }
    busy = true;
    try {
      return await make();
    } finally {
      busy = false;
    }
  };
  const makers = {
    makeFrames: alone(makeFrames),
    makeGif: alone(makeGif),
    makeVideo: alone(makeVideo),
  };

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
    const html = gridToHTML(app.result.grid, app.result.atlas, view());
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
    const frames = await makers.makeFrames();
    if (!frames) return;
    download(frames.blob, baseName() + '.frames');
    toast(`${frames.count} frames exported as ${baseName()}.frames`);
  };
  $('exportGif').onclick = async () => {
    const gif = await makers.makeGif();
    if (gif) download(gif.blob, baseName() + '.gif');
  };
  $('exportVideo').onclick = async () => {
    const clip = await makers.makeVideo();
    if (!clip) return;
    download(clip.blob, `${baseName()}.${clip.format}`);
    toast(`Video exported (${clip.codec}, ${clip.width}×${clip.height})`);
  };

  return makers;
}
