// The A/B view: the original (or filtered) picture laid over the left of the output.
import { layout, sourceSize, drawScaled } from './pipeline.js';
import { $ } from './dom.js';

export function initSplit({ app, renderer, pipe, src, settings }) {
  const orig = $('orig');
  $('split').onchange = () => {
    $('splitter').hidden = !$('split').checked;
    drawSplit();
  };
  $('splitView').onchange = () => drawSplit();
  const splitter = $('splitter');
  let dragging = false;
  const drop = () => (dragging = false);
  splitter.addEventListener('pointerdown', (e) => {
    dragging = true;
    splitter.setPointerCapture(e.pointerId);
  });
  splitter.addEventListener('pointerup', drop);
  splitter.addEventListener('pointercancel', drop);
  splitter.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const r = $('frame').getBoundingClientRect();
    app.split = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    drawSplit();
  });

  const scratch = () => document.createElement('canvas');
  const filtered = scratch();
  const halves = [scratch(), scratch()]; // reused on every redraw

  /** The picture after the filters, before it is turned into characters. */
  function drawFiltered(c, w, h) {
    const img = pipe.lastImg;
    const data = new ImageData(img.w, img.h);
    for (let i = 0; i < img.w * img.h; i++)
      data.data.set([img.R[i] * 255, img.G[i] * 255, img.B[i] * 255, 255], i * 4);
    filtered.width = img.w;
    filtered.height = img.h;
    filtered.getContext('2d').putImageData(data, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(filtered, 0, 0, w, h);
  }

  function drawSplit() {
    const on = $('split').checked && app.result;
    orig.style.display = on ? 'block' : 'none';
    if (!on) return;
    const [W, H] = renderer.size;
    const scale = Math.min(1, 1280 / W);
    const w = Math.round(W * scale);
    const h = Math.round(H * scale);
    if (orig.width !== w || orig.height !== h) {
      orig.width = w;
      orig.height = h;
    }
    const c = orig.getContext('2d');
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    if ($('splitView').value === 'filtered' && pipe.lastImg) {
      drawFiltered(c, w, h);
    } else if (src.el) {
      const [sw, sh] = sourceSize(src.el);
      const lay = layout(settings, sw, sh);
      const [dx, dy, dw, dh] = lay.dst;
      drawScaled(c, src.el, lay.src, dx * w, dy * h, dw * w, dh * h, halves);
    }
    orig.style.clipPath = `inset(0 ${(1 - app.split) * 100}% 0 0)`;
    $('splitter').style.left = app.split * 100 + '%';
  }
  return drawSplit;
}
