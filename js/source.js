// Input sources: video file, still image, webcam. Trim in/out and frame-accurate seeking.

export class Source {
  constructor(video) {
    this.video = video;          // persistent <video> element
    this.kind = 'none';          // none | video | image | webcam
    this.el = null;              // element to sample from
    this.url = null;
    this.name = '';
    this.inPoint = 0;
    this.outPoint = 0;
    this.stream = null;
  }

  get duration() { return this.kind === 'video' ? this.video.duration || 0 : 0; }
  get seekable() { return this.kind === 'video'; }
  get trimIn() { return this.inPoint; }
  get trimOut() { return this.outPoint || this.duration; }

  stopWebcam() {
    if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }
  }

  async loadFile(file) {
    this.stopWebcam();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(file);
    this.name = file.name.replace(/\.[^.]+$/, '');
    if (file.type.startsWith('image/')) return this.loadImage(this.url);
    return this.loadVideo(this.url);
  }

  async loadVideo(url, name) {
    this.stopWebcam();
    if (name) this.name = name;
    const v = this.video;
    v.srcObject = null;
    v.src = url;
    v.loop = true; // a trimmed range is looped by the render loop instead
    v.playsInline = true;
    await new Promise((res, rej) => {
      v.onloadeddata = () => res();
      v.onerror = () => rej(new Error('Could not decode this video in the browser (try H.264/VP9/AV1 in MP4/WebM)'));
    });
    this.kind = 'video';
    this.el = v;
    this.inPoint = 0;
    this.outPoint = 0;
  }

  async loadImage(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    this.video.pause();
    this.kind = 'image';
    this.el = img;
  }

  async startWebcam() {
    this.stopWebcam();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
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
          v.requestVideoFrameCallback(() => { fired = true; res(); });
          setTimeout(() => { if (!fired) res(); }, 120); // paused videos may not fire rVFC after seek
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
    await new Promise((res, rej) => { t.onloadeddata = res; t.onerror = rej; });
    this._tail = t;
    return t;
  }
}
