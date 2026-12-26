// WebGL2 renderer: glyph pass → (bloom) → composite + persistence → final post FX → canvas.
import * as SH from './shaders.js';
import { hexToRgb, luma } from '../color.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: false,
    });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    this.gl = gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.progs = {};
    for (const [k, fs] of Object.entries({
      glyph: SH.GLYPH_FS,
      bright: SH.BRIGHT_FS,
      down: SH.DOWN_FS,
      blur: SH.BLUR_FS,
      composite: SH.COMPOSITE_FS,
      final: SH.FINAL_FS,
    }))
      this.progs[k] = this.program(SH.VS, fs);
    this.tex = {
      atlas: this.texture(),
      cells: this.texture(),
      fg: this.texture(),
      bg: this.texture(),
    };
    this.fbos = {};
    this.histIdx = 0;
    this.atlasKey = null;
    this.size = [0, 0];
  }

  program(vs, fs) {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  texture(filter = this.gl.NEAREST) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  fbo(name, w, h) {
    const gl = this.gl;
    let f = this.fbos[name];
    if (f && f.w === w && f.h === h) return f;
    if (f) {
      gl.deleteTexture(f.tex);
      gl.deleteFramebuffer(f.fb);
    }
    const tex = this.texture(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    f = this.fbos[name] = { tex, fb, w, h };
    return f;
  }

  pass(prog, target, w, h, setup) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.p);
    let unit = 0;
    const bind = (name, tex) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(prog.u[name], unit++);
    };
    setup(prog.u, bind);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  upload(tex, w, h, data) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  resetHistory() {
    this.historyDirty = true;
  }

  /** Render a grid. frame = { grid, atlas, shape, s, time } */
  render({ grid, atlas, shape, s, time = 0 }) {
    const gl = this.gl;
    const { cols, rows } = grid;
    const W = cols * atlas.cellW;
    const H = rows * atlas.cellH;
    if (W > this.maxTex || H > this.maxTex)
      throw new Error(
        `Output ${W}×${H}px exceeds the GPU limit (${this.maxTex}px). Reduce columns or cell size.`,
      );
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this.size = [W, H];

    if (this.atlasKey !== atlas.key) {
      gl.bindTexture(gl.TEXTURE_2D, this.tex.atlas);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
      this.atlasKey = atlas.key;
    }
    // cells: R,G = glyph index, B = aux
    const n = cols * rows;
    if (!this.cellBuf || this.cellBuf.length !== n * 4) this.cellBuf = new Uint8Array(n * 4);
    const cb = this.cellBuf;
    for (let i = 0; i < n; i++) {
      const g = grid.glyph[i];
      cb[i * 4] = g & 255;
      cb[i * 4 + 1] = g >> 8;
      cb[i * 4 + 2] = grid.aux[i];
      cb[i * 4 + 3] = 255;
    }
    this.upload(this.tex.cells, cols, rows, cb);
    // Glow adds light, which only washes out a light page. On light backgrounds the whole chain
    // runs on inverted colours and the final pass flips them back, so the glow spreads ink instead.
    const paper = s.glow > 0 && s.bgMode === 'solid' && luma(...hexToRgb(s.bg)) > 128;
    const ink = (rgba) => (paper ? rgba.map((v, i) => ((i & 3) === 3 ? v : 255 - v)) : rgba);
    this.upload(this.tex.fg, cols, rows, ink(grid.fg));
    this.upload(this.tex.bg, cols, rows, ink(grid.bg));

    const scene = this.fbo('scene', W, H);
    this.pass(this.progs.glyph, scene, W, H, (u, bind) => {
      bind('uAtlas', this.tex.atlas);
      bind('uCells', this.tex.cells);
      bind('uFg', this.tex.fg);
      bind('uBg', this.tex.bg);
      gl.uniform2f(u.uCell, atlas.cellW, atlas.cellH);
      gl.uniform2f(u.uGrid, cols, rows);
      gl.uniform1f(u.uAtlasCols, atlas.cols);
      gl.uniform1i(u.uShape, shape);
      gl.uniform1i(u.uDotShape, { circle: 0, diamond: 1, square: 2, line: 3 }[s.dotShape] ?? 0);
      gl.uniform1f(u.uGap, s.mosaicGap);
      gl.uniform1f(u.uRadius, s.mosaicRadius);
      gl.uniform1f(u.uDotScale, s.dotScale);
    });

    // bloom: bright-pass at 1/2, blur; then 1/4, blur
    const useGlow = s.glow > 0;
    let b1;
    let b2;
    if (useGlow) {
      const w2 = Math.max(1, W >> 1);
      const h2 = Math.max(1, H >> 1);
      const w4 = Math.max(1, W >> 2);
      const h4 = Math.max(1, H >> 2);
      const a1 = this.fbo('b1a', w2, h2);
      const c1 = this.fbo('b1b', w2, h2);
      const a2 = this.fbo('b2a', w4, h4);
      const c2 = this.fbo('b2b', w4, h4);
      this.pass(this.progs.bright, a1, w2, h2, (u, bind) => {
        bind('uTex', scene.tex);
        gl.uniform2f(u.uSize, w2, h2);
        gl.uniform1f(u.uThreshold, s.glowThreshold);
      });
      const blur = (a, c, w, h, r) => {
        for (let it = 0; it < 2; it++) {
          this.pass(this.progs.blur, c, w, h, (u, bind) => {
            bind('uTex', a.tex);
            gl.uniform2f(u.uSize, w, h);
            gl.uniform2f(u.uDir, r, 0);
          });
          this.pass(this.progs.blur, a, w, h, (u, bind) => {
            bind('uTex', c.tex);
            gl.uniform2f(u.uSize, w, h);
            gl.uniform2f(u.uDir, 0, r);
          });
        }
      };
      this.pass(this.progs.down, a2, w4, h4, (u, bind) => {
        bind('uTex', a1.tex);
        gl.uniform2f(u.uSize, w4, h4);
      });
      blur(a1, c1, w2, h2, s.glowRadius * 0.5);
      blur(a2, c2, w4, h4, s.glowRadius);
      b1 = a1;
      b2 = a2;
    }

    const usePrev = s.persistence > 0 && !this.historyDirty;
    this.historyDirty = false;
    const cur = this.fbo('hist' + this.histIdx, W, H);
    const prev = this.fbo('hist' + (1 - this.histIdx), W, H);
    this.histIdx = 1 - this.histIdx;
    this.pass(this.progs.composite, cur, W, H, (u, bind) => {
      bind('uScene', scene.tex);
      bind('uBloom1', (b1 || scene).tex);
      bind('uBloom2', (b2 || scene).tex);
      bind('uPrev', prev.tex);
      gl.uniform2f(u.uSize, W, H);
      gl.uniform1f(u.uGlow, s.glow);
      gl.uniform1f(u.uPersist, s.persistence);
      gl.uniform1f(u.uTintAmt, s.glowTintAmt);
      gl.uniform3fv(
        u.uTint,
        hexToRgb(s.glowTint).map((v) => v / 255),
      );
      gl.uniform1i(u.uUseGlow, useGlow ? 1 : 0);
      gl.uniform1i(u.uUsePrev, usePrev ? 1 : 0);
    });

    this.pass(this.progs.final, null, W, H, (u, bind) => {
      bind('uTex', cur.tex);
      gl.uniform1i(u.uPaper, paper ? 1 : 0);
      gl.uniform2f(u.uSize, W, H);
      gl.uniform1f(u.uCurv, s.curvature);
      gl.uniform1f(u.uVignette, s.vignette);
      gl.uniform1f(u.uChroma, s.chroma);
      gl.uniform1f(u.uScan, s.scanlines);
      gl.uniform1f(u.uScanPeriod, s.scanlinePeriod);
      gl.uniform1f(u.uGrain, s.grain);
      gl.uniform1f(u.uFlicker, s.flicker);
      gl.uniform1f(u.uTime, time);
    });
  }
}
