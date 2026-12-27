// Input sources: video file, still image, webcam. Plus frame-accurate seeking for exports.

function decodeVideo(video, url) {
  return new Promise((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () =>
      reject(
        new Error('Could not decode this video in the browser (try H.264/VP9/AV1 in MP4/WebM)'),
      );
    video.src = url;
  });
}

async function decodeImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => {
    throw new Error('Could not read this image');
  });
  return img;
}

export class Source {
  constructor(video) {
    this.video = video; // persistent <video> element
    this.kind = 'none'; // none | video | image | webcam | demo
    this.el = null; // element to sample from
    this.url = null;
    this.name = '';
    this.stream = null;
  }

  get duration() {
    return this.kind === 'video' ? this.video.duration || 0 : 0;
  }

  stopWebcam() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      this.video.srcObject = null;
    }
  }

  /** Opens a picked file. If the browser cannot read it, whatever was showing stays. */
  async loadFile(file) {
    const url = URL.createObjectURL(file);
    const isImage = file.type.startsWith('image/');
    try {
      await (isImage ? decodeImage(url) : decodeVideo(document.createElement('video'), url));
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    this.name = file.name.replace(/\.[^.]+$/, '');
    await (isImage ? this.loadImage(url) : this.loadVideo(url));
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = url;
  }

  async loadVideo(url, name) {
    this.stopWebcam();
    if (name) this.name = name;
    const v = this.video;
    v.srcObject = null;
    v.loop = true;
    v.playsInline = true;
    await decodeVideo(v, url);
    this.kind = 'video';
    this.el = v;
  }

  async loadImage(url) {
    const img = await decodeImage(url);
    this.stopWebcam();
    this.video.pause();
    this.kind = 'image';
    this.el = img;
  }

  /** A second call while the permission prompt is open joins the first one. */
  startWebcam() {
    this.opening ??= this.openWebcam().finally(() => (this.opening = null));
    return this.opening;
  }

  async openWebcam() {
    this.stopWebcam();
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const v = this.video;
    v.removeAttribute('src');
    v.srcObject = this.stream;
    await v.play();
    this.kind = 'webcam';
    this.el = v;
    this.name = 'webcam';
  }

  /** Seek a video element and wait until the frame at t is decoded. */
  static seek(v, t) {
    return new Promise((res) => {
      const target = Math.max(0, Math.min(t, (v.duration || t) - 1e-3));
      if (Math.abs(v.currentTime - target) < 1e-4 && v.readyState >= 2) return res();
      const done = () => {
        v.removeEventListener('seeked', done);
        if (v.requestVideoFrameCallback) {
          let fired = false;
          v.requestVideoFrameCallback(() => {
            fired = true;
            res();
          });
          setTimeout(() => {
            if (!fired) res();
          }, 120); // paused videos may not fire rVFC after seek
        } else res();
      };
      v.addEventListener('seeked', done);
      v.currentTime = target;
    });
  }

  /** Separate hidden video element on the same file (for the loop crossfade tail). */
  async tailVideo() {
    if (this._tail && this._tail.src === this.video.src) return this._tail;
    const t = document.createElement('video');
    t.muted = true;
    t.src = this.video.src;
    await new Promise((res, rej) => {
      t.onloadeddata = res;
      t.onerror = () =>
        rej(new Error('Could not decode the second copy of the video for the loop crossfade'));
    });
    this._tail = t;
    return t;
  }
}
