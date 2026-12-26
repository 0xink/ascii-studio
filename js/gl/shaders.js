// GLSL sources. All passes draw a fullscreen triangle; every FBO shares one orientation
// (row 0 = bottom), and the glyph pass flips so the image's top row lands at the top.

export const VS = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const GLYPH_FS = `#version 300 es
precision highp float;
uniform sampler2D uAtlas, uCells, uFg, uBg;
uniform vec2 uCell, uGrid;
uniform float uAtlasCols;
uniform int uShape, uDotShape;
uniform float uGap, uRadius, uDotScale;
out vec4 outColor;
void main() {
  vec2 size = uGrid * uCell;
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);   // top-left origin
  ivec2 cell = ivec2(floor(px / uCell));
  vec2 local = px - vec2(cell) * uCell;                      // 0..cell (pixel centres at .5)
  vec4 c = texelFetch(uCells, cell, 0);
  vec4 fg = texelFetch(uFg, cell, 0), bg = texelFetch(uBg, cell, 0);
  float mask = 0.0;
  if (uShape == 0) {
    float idx = floor(c.r * 255.0 + 0.5) + floor(c.g * 255.0 + 0.5) * 256.0;
    vec2 a = vec2(mod(idx, uAtlasCols), floor(idx / uAtlasCols));
    mask = texelFetch(uAtlas, ivec2(a * uCell + floor(local)), 0).r;
  } else if (uShape == 1) {
    vec2 p = local - uCell * 0.5;
    float r = c.b * uDotScale * 0.5 * min(uCell.x, uCell.y) * 1.2;
    float d;
    if (uDotShape == 0) d = length(p);
    else if (uDotShape == 1) d = (abs(p.x) + abs(p.y)) * 0.75;
    else if (uDotShape == 2) d = max(abs(p.x), abs(p.y)) * 1.1;
    else {
      d = abs(p.y);
      r = c.b * uDotScale * uCell.y * 0.5;
    }
    mask = clamp(r - d + 0.5, 0.0, 1.0) * step(0.004, c.b);
  } else {
    vec2 p = local - uCell * 0.5;
    vec2 hs = uCell * 0.5 * (1.0 - uGap);
    float rr = uRadius * min(hs.x, hs.y) * 2.0;
    rr = min(rr, min(hs.x, hs.y));
    float d = length(max(abs(p) - hs + rr, 0.0)) - rr;
    mask = clamp(0.5 - d, 0.0, 1.0) * c.b;
  }
  outColor = vec4(mix(bg.rgb, fg.rgb, mask), max(bg.a, mask));
}`;

export const BRIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uThreshold;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 t = 0.5 / uSize;   // 4-tap box downsample
  vec4 c = 0.25 * (texture(uTex, uv + vec2(-t.x, -t.y)) + texture(uTex, uv + vec2(t.x, -t.y)) +
                   texture(uTex, uv + vec2(-t.x, t.y)) + texture(uTex, uv + vec2(t.x, t.y)));
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(uThreshold, min(1.0, uThreshold + 0.25) + 0.001, l);
  outColor = vec4(c.rgb * k, 1.0);
}`;

export const DOWN_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 t = 0.5 / uSize;
  outColor = 0.25 * (texture(uTex, uv + vec2(-t.x, -t.y)) + texture(uTex, uv + vec2(t.x, -t.y)) +
                     texture(uTex, uv + vec2(-t.x, t.y)) + texture(uTex, uv + vec2(t.x, t.y)));
}`;

export const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize, uDir;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 o = uDir / uSize;
  const float w0 = 0.2270270270, w1 = 0.3162162162, w2 = 0.0702702703;
  vec4 c = texture(uTex, uv) * w0;
  c += (texture(uTex, uv + o * 1.3846153846) + texture(uTex, uv - o * 1.3846153846)) * w1;
  c += (texture(uTex, uv + o * 3.2307692308) + texture(uTex, uv - o * 3.2307692308)) * w2;
  outColor = c;
}`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene, uBloom1, uBloom2, uPrev;
uniform vec2 uSize;
uniform float uGlow, uPersist, uTintAmt;
uniform vec3 uTint;
uniform bool uUseGlow, uUsePrev;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec4 s = texture(uScene, uv);
  vec3 c = s.rgb;
  float a = s.a;
  if (uUseGlow) {
    vec3 b = texture(uBloom1, uv).rgb + texture(uBloom2, uv).rgb * 1.2;
    float bl = max(b.r, max(b.g, b.b));
    b = mix(b, uTint * bl, uTintAmt);
    c += b * uGlow;
    a = max(a, clamp(bl * uGlow, 0.0, 1.0));
  }
  if (uUsePrev) {
    vec4 p = texture(uPrev, uv);
    c = max(c, p.rgb * uPersist);
    a = max(a, p.a * uPersist);
  }
  outColor = vec4(c, a);
}`;

export const FINAL_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uCurv, uVignette, uChroma, uScan, uScanPeriod, uGrain, uFlicker, uTime;
uniform bool uPaper;
out vec4 outColor;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 cc = uv * 2.0 - 1.0;
  if (uCurv > 0.0) {
    vec2 off = cc.yx * cc.yx * uCurv;
    cc = cc * (1.0 + off);
    uv = cc * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      outColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
  }
  vec4 c;
  if (uChroma > 0.0) {
    vec2 d = (uv - 0.5) * uChroma / uSize * 2.0;
    vec4 m = texture(uTex, uv);
    c = vec4(texture(uTex, uv + d).r, m.g, texture(uTex, uv - d).b, m.a);
  } else c = texture(uTex, uv);
  if (uPaper) c.rgb = 1.0 - clamp(c.rgb, 0.0, 1.0);
  if (uScan > 0.0) {
    float y = gl_FragCoord.y;
    float s = 0.5 + 0.5 * cos(6.2831853 * y / uScanPeriod);
    c.rgb *= 1.0 - uScan * s;
  }
  if (uVignette > 0.0) {
    float v = 1.0 - dot(cc * 0.75, cc * 0.75);
    float extra = 1.0 + max(0.0, uVignette - 1.0) * (v - 1.0);
    c.rgb *= mix(1.0, clamp(v, 0.0, 1.0), min(1.0, uVignette)) * extra;
  }
  if (uGrain > 0.0) c.rgb += (hash(gl_FragCoord.xy + fract(uTime) * 1000.0) - 0.5) * uGrain;
  if (uFlicker > 0.0) c.rgb *= 1.0 - uFlicker * hash(vec2(floor(uTime * 30.0), 7.0));
  outColor = vec4(clamp(c.rgb, 0.0, 1.0), c.a);
}`;
