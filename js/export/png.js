// PNG snapshot of the rendered canvas.
export function canvasToPng(canvas) {
  return new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png'),
  );
}
