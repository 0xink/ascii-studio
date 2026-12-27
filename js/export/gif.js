// Animated GIF via gifenc (vendored).
import { gifDelay } from './timing.js';
import { GIFEncoder, quantize, applyPalette } from '../vendor/gifenc.esm.js';

export class GifWriter {
  constructor(w, h, fps) {
    this.w = w;
    this.h = h;
    this.fps = fps;
    this.shown = 0; // frame times written so far
    this.enc = GIFEncoder();
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.palette = null;
  }
  add(srcCanvas, slots = 1) {
    const { ctx, w, h } = this;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // transparent parts would otherwise keep showing the frame before
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(srcCanvas, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    // one palette per frame keeps colour modes accurate; GIF allows 256 colours
    const palette = quantize(data, 256);
    const index = applyPalette(data, palette);
    const delay = gifDelay(this.shown, slots, this.fps);
    this.enc.writeFrame(index, w, h, { palette, delay });
    this.shown += slots;
  }
  blob() {
    this.enc.finish();
    return new Blob([this.enc.bytes()], { type: 'image/gif' });
  }
}
