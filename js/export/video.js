// WebM / MP4 export: WebCodecs encoding + muxing via mediabunny (vendored).
import {
  Output,
  BufferTarget,
  Mp4OutputFormat,
  WebMOutputFormat,
  CanvasSource,
  getFirstEncodableVideoCodec,
} from '../vendor/mediabunny.min.mjs';

export async function createVideoWriter({ width, height, fps, format, bitrate }) {
  if (typeof VideoEncoder === 'undefined')
    throw new Error('WebCodecs VideoEncoder is not available in this browser');
  width -= width % 2;
  height -= height % 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const prefs = format === 'mp4' ? ['avc', 'vp9', 'av1'] : ['vp9', 'vp8', 'av1'];
  const codec = await getFirstEncodableVideoCodec(prefs, { width, height, bitrate });
  if (!codec) throw new Error(`No encodable video codec for ${format} at ${width}×${height}`);
  const output = new Output({
    format:
      format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  let n = 0;
  return {
    codec,
    width,
    height,
    async add(srcCanvas, slots = 1) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(srcCanvas, 0, 0, width, height);
      await source.add(n / fps, slots / fps);
      n += slots;
    },
    async finish() {
      await output.finalize();
      return new Blob([output.target.buffer], {
        type: format === 'mp4' ? 'video/mp4' : 'video/webm',
      });
    },
    async cancel() {
      try {
        await output.cancel();
      } catch {}
    },
  };
}
