// WebGL2 renderer: all per-pixel work (invisibility, dissolve, dust grains) runs on the GPU.
// Texture convention: every texture stores the image top row at t=0 ("image space").
// Only the final pass to the screen flips Y.

const LIFE = 0.32; // how long (in progress units) one grain lives after leaving the body
export const P_MAX = 1.25; // progress value at which everything has dissolved

const COMMON = `
uniform vec4 uBounds; // body bbox in image uv: minx, miny, maxx, maxy
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
// When (in progress units) the pixel at uv crumbles away. Sweeps from the right/top of the body,
// broken up by noise so it flakes off in patches like ash.
float delayAt(vec2 uv){
  vec2 n = clamp((uv - uBounds.xy) / max(uBounds.zw - uBounds.xy, vec2(1e-3)), 0.0, 1.0);
  float sweep = (1.0 - n.x) * 0.62 + n.y * 0.38;
  float noise = vnoise(uv * vec2(16.0, 9.0)) * 0.6 + vnoise(uv * vec2(55.0, 31.0)) * 0.4;
  return sweep * 0.66 + noise * 0.26;
}`;

const VS_QUAD = `#version 300 es
in vec2 aPos; out vec2 vUv;
uniform float uFlip;
void main(){ vUv = aPos * 0.5 + 0.5; if (uFlip > 0.5) vUv.y = 1.0 - vUv.y; gl_Position = vec4(aPos, 0, 1); }`;

const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uCam, uMask, uPlate, uFill;
uniform float uP; uniform vec3 uGain; uniform float uDebugMask;
${COMMON}
void main(){
  vec3 cam = texture(uCam, vUv).rgb;
  float m = smoothstep(0.10, 0.45, texture(uMask, vUv).r);
  // background = what we've actually seen behind you; anything never seen is filled
  // smoothly from the surrounding room (push-pull fill over the plate's mipmaps)
  vec4 pl = texture(uPlate, vUv);
  vec4 f3 = textureLod(uFill, vUv, 3.0), f5 = textureLod(uFill, vUv, 5.0), f7 = textureLod(uFill, vUv, 7.0);
  vec3 c3 = f3.rgb / max(f3.a, 1e-4), c5 = f5.rgb / max(f5.a, 1e-4), c7 = f7.rgb / max(f7.a, 1e-4);
  vec3 fill = mix(mix(c7, c5, smoothstep(0.02, 0.2, f5.a)), c3, smoothstep(0.15, 0.5, f3.a));
  vec3 bg = clamp(mix(fill, pl.rgb, smoothstep(0.3, 0.7, pl.a)) * uGain, 0.0, 1.0);
  float d = delayAt(vUv);
  float gone = smoothstep(d - 0.012, d + 0.012, uP);
  // pixels just about to crumble turn grey-brown, like ash
  float ashy = (uP > 0.0001) ? (1.0 - clamp((d - uP) / 0.07, 0.0, 1.0)) * (1.0 - gone) * m : 0.0;
  vec3 ash = vec3(0.36, 0.31, 0.27) * (0.75 + 0.5 * hash(floor(vUv * 300.0)));
  cam = mix(cam, ash, ashy * 0.65);
  vec3 col = mix(cam, bg, m * gone);
  if (uDebugMask > 0.5) col = mix(col, vec3(1.0, 0.45, 0.1), m * 0.35);
  o = vec4(col, 1.0);
}`;

// Learn the background over time where you are NOT (used until a background is captured).
const FS_LEARN = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uCam, uMask, uPrev; uniform float uRate;
void main(){
  vec4 prev = texture(uPrev, vUv);
  float bg = smoothstep(0.6, 1.0, texture(uMask, vUv).g);
  float w = bg * (prev.a < 0.5 ? 1.0 : uRate);   // first sighting: take it fully
  o = vec4(mix(prev.rgb, texture(uCam, vUv).rgb, w), max(prev.a, step(0.5, bg))); // alpha = "seen"
}`;

// Premultiplied copy of the plate (small) whose mipmaps give the hole fill.
const FS_PREMUL = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uPlate;
void main(){ vec4 p = texture(uPlate, vUv); o = vec4(p.rgb * p.a, p.a); }`;

// Average several empty-room frames into the background plate.
const FS_ACCUM = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uCam, uPrev; uniform float uW;
void main(){ o = vec4(mix(texture(uPrev, vUv).rgb, texture(uCam, vUv).rgb, uW), 1.0); }`;

const VS_DUST = `#version 300 es
in vec4 aP; // x,y = origin in image uv; z,w = randoms
uniform float uP, uScale; uniform vec2 uRes; uniform sampler2D uSnap;
out vec4 vCol;
${COMMON}
void main(){
  vec2 uv = aP.xy;
  float t = (uP - delayAt(uv)) / ${LIFE.toFixed(3)};
  if (t <= 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float e = pow(t, 1.45);
  vec2 dir = normalize(vec2(1.0, -0.25 - aP.w * 0.6));
  vec2 off = dir * (80.0 + 340.0 * aP.z) * e;
  off += vec2(sin(t * 7.0 + aP.z * 40.0), cos(t * 6.0 + aP.w * 40.0)) * 20.0 * t;
  vec2 px = uv * uRes + off * uScale;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
  vec3 c = texture(uSnap, uv).rgb;
  c = mix(c, vec3(0.34, 0.29, 0.24) * (0.8 + 0.4 * aP.z), clamp(t * 1.5, 0.0, 0.8));
  vCol = vec4(c, pow(1.0 - t, 1.25));
  gl_PointSize = max(1.0, uScale * (2.7 - 1.5 * t) * (0.7 + 0.6 * aP.w));
}`;

const FS_DUST = `#version 300 es
precision mediump float;
in vec4 vCol; out vec4 o;
void main(){
  float r = length(gl_PointCoord - 0.5);
  o = vec4(vCol.rgb, vCol.a * smoothstep(0.5, 0.15, r));
}`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = new Proxy({}, { get: (c, k) => (k in c ? c[k] : (c[k] = gl.getUniformLocation(p, k))) });
  return { p, u };
}

export class Renderer {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.canvas = document.createElement('canvas');
    this.canvas.width = w; this.canvas.height = h;
    const gl = (this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, desynchronized: true }));
    if (!gl) throw new Error('WebGL2 not available');

    this.progComp = compile(gl, VS_QUAD, FS_COMPOSITE);
    this.progLearn = compile(gl, VS_QUAD, FS_LEARN);
    this.progAccum = compile(gl, VS_QUAD, FS_ACCUM);
    this.progDust = compile(gl, VS_DUST, FS_DUST);
    this.progPremul = compile(gl, VS_QUAD, FS_PREMUL);

    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    this.texCam = this.tex();
    this.texSnap = this.tex();
    this.texMask = this.tex();
    // ping-pong background plates
    this.plates = [this.tex(w, h), this.tex(w, h)];
    this.fbos = this.plates.map((t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.cur = 0; // index of the current plate
    this.plateReady = false;
    // hole-fill texture (quarter size, mipmapped)
    this.fw = Math.max(16, w >> 2); this.fh = Math.max(16, h >> 2);
    this.texFill = this.tex(this.fw, this.fh);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.fboFill = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboFill);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texFill, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.dustBuf = gl.createBuffer();
    this.dustCount = 0;
    this.bounds = [0, 0, 1, 1];
  }

  tex(w, h) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return t;
  }

  uploadCam(source) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texCam);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  snapshot(source) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texSnap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  uploadMask(u8, mw, mh) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texMask);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, mw, mh, 0, gl.RG, gl.UNSIGNED_BYTE, u8);
  }

  bindTex(unit, tex, prog, name) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(prog.u[name], unit);
  }

  quadPass(prog, fbo, flip, vw = this.w, vh = this.h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, vw, vh);
    gl.uniform1f(prog.u.uFlip, flip ? 1 : 0);
    const loc = gl.getAttribLocation(prog.p, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(loc);
  }

  // Keep learning the room behind you (only when no background was captured).
  learn(rate) {
    const gl = this.gl, P = this.progLearn, next = 1 - this.cur;
    gl.useProgram(P.p);
    this.bindTex(0, this.texCam, P, 'uCam');
    this.bindTex(1, this.texMask, P, 'uMask');
    this.bindTex(2, this.plates[this.cur], P, 'uPrev');
    gl.uniform1f(P.u.uRate, rate);
    this.quadPass(P, this.fbos[next], false);
    this.cur = next; this.plateReady = true;
  }

  // Rebuild the hole-fill mip chain from the current plate.
  updateFill() {
    const gl = this.gl, P = this.progPremul;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); // never sample texFill while drawing into it
    this.bindTex(0, this.plates[this.cur], P, 'uPlate');
    this.quadPass(P, this.fboFill, false, this.fw, this.fh);
    gl.bindTexture(gl.TEXTURE_2D, this.texFill);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  clearPlates() {
    const gl = this.gl;
    for (const f of [...this.fbos, this.fboFill]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.plateReady = false;
  }

  // Blend the current camera frame into the plate with weight w (for averaging N frames).
  accumulate(w) {
    const gl = this.gl, P = this.progAccum, next = 1 - this.cur;
    gl.useProgram(P.p);
    this.bindTex(0, this.texCam, P, 'uCam');
    this.bindTex(1, this.plates[this.cur], P, 'uPrev');
    gl.uniform1f(P.u.uW, w);
    this.quadPass(P, this.fbos[next], false);
    this.cur = next; this.plateReady = true;
  }

  setPlateFromImage(img) {
    const gl = this.gl;
    // draw through a canvas so any size is resampled to the output size
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
    c.getContext('2d').drawImage(img, 0, 0, this.w, this.h);
    gl.bindTexture(gl.TEXTURE_2D, this.plates[this.cur]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    this.plateReady = true;
  }

  readPlate() {
    const gl = this.gl, px = new Uint8ClampedArray(this.w * this.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos[this.cur]);
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
    c.getContext('2d').putImageData(new ImageData(px, this.w, this.h), 0, 0);
    return c;
  }

  setDust(particles, count, bounds) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dustBuf);
    gl.bufferData(gl.ARRAY_BUFFER, particles.subarray(0, count * 4), gl.STATIC_DRAW);
    this.dustCount = count;
    this.bounds = bounds;
  }

  render({ p, gain, debugMask }) {
    const gl = this.gl, C = this.progComp;
    gl.useProgram(C.p);
    this.bindTex(0, this.texCam, C, 'uCam');
    this.bindTex(1, this.texMask, C, 'uMask');
    this.bindTex(2, this.plates[this.cur], C, 'uPlate');
    this.bindTex(3, this.texFill, C, 'uFill');
    gl.uniform1f(C.u.uP, p);
    gl.uniform3f(C.u.uGain, gain[0], gain[1], gain[2]);
    gl.uniform1f(C.u.uDebugMask, debugMask ? 1 : 0);
    gl.uniform4fv(C.u.uBounds, this.bounds);
    this.quadPass(C, null, true);

    if (p > 0.0001 && p < P_MAX && this.dustCount) {
      const D = this.progDust;
      gl.useProgram(D.p);
      this.bindTex(0, this.texSnap, D, 'uSnap');
      gl.uniform1f(D.u.uP, p);
      gl.uniform1f(D.u.uScale, this.h / 720);
      gl.uniform2f(D.u.uRes, this.w, this.h);
      gl.uniform4fv(D.u.uBounds, this.bounds);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const loc = gl.getAttribLocation(D.p, 'aP');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dustBuf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, this.dustCount);
      gl.disableVertexAttribArray(loc);
      gl.disable(gl.BLEND);
    }
  }
}
