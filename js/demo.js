// The animated plasma shown until a file is opened, so there is something to play with.
export const demo = document.createElement('canvas');
demo.width = 320;
demo.height = 180;
const demoCtx = demo.getContext('2d');
const demoImg = demoCtx.createImageData(demo.width, demo.height);
export function drawDemo(t) {
  const { width: w, height: h } = demo;
  const d = demoImg.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v =
        Math.sin(x * 0.04 + t) +
        Math.sin(y * 0.06 - t * 1.3) +
        Math.sin(Math.hypot(x - w / 2, (y - h / 2) * 1.2) * 0.07 - t * 2) +
        Math.sin((x + y) * 0.03 + t * 0.7);
      const k = (y * w + x) * 4;
      const u = (v + 4) / 8;
      d[k] = 255 * (0.5 + 0.5 * Math.sin(u * 6.28 + 0));
      d[k + 1] = 255 * (0.5 + 0.5 * Math.sin(u * 6.28 + 2.1));
      d[k + 2] = 255 * (0.5 + 0.5 * Math.sin(u * 6.28 + 4.2));
      d[k + 3] = 255;
    }
  demoCtx.putImageData(demoImg, 0, 0);
}
