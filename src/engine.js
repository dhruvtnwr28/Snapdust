// SnapDust engine: camera stream in -> processed stream out.
// Per frame: small segmentation (CPU-light) + hand tracking + GPU compositing.
import { ImageSegmenter, HandLandmarker } from './vendor/tasks-vision.mjs';
import { gsap } from 'gsap';
import { Renderer, P_MAX } from './gl.js';
import { SnapDetector, SoundDetector } from './snap.js';

// Keep the dust animation on real time even when frames are slow or the tab is hidden.
gsap.ticker.lagSmoothing(0);

const SEG_W = 256; // segmentation runs at this width (the model's own input size)
const MAX_OUT = 1280; // output long side
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let modelsPromise = null;

// MediaPipe normally injects its wasm glue with a <script> tag, which Google Meet's
// Trusted Types policy can block. We bundle the glue instead and hand it over directly,
// so no script tag (and no Trusted Types policy) is ever needed.
import ModuleFactory from './vendor/mediapipe-glue.mjs';

export function loadModels(base) {
  if (!modelsPromise) modelsPromise = (async () => {
    const fileset = { wasmLoaderPath: '', wasmBinaryPath: base + 'wasm/vision_wasm_internal.wasm' };
    const make = (Task, file, extra, delegate) => {
      self.ModuleFactory = ModuleFactory; // MediaPipe clears it after each task, so set it every time
      return Task.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: base + 'models/' + file, delegate }, runningMode: 'VIDEO', ...extra,
      });
    };
    const both = async (d) => [
      await make(ImageSegmenter, 'selfie_segmenter.tflite', { outputConfidenceMasks: true, outputCategoryMask: false }, d),
      await make(HandLandmarker, 'hand_landmarker.task', { numHands: 2, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.4 }, d),
    ];
    let seg, hands;
    try { [seg, hands] = await both('GPU'); } catch (e) { console.warn('[SnapDust] GPU delegate failed, using CPU', e); [seg, hands] = await both('CPU'); }
    return { seg, hands };
  })();
  return modelsPromise;
}

export class SnapDust {
  /**
   * @param {object} o
   * @param {string} o.base   extension base URL (…/)
   * @param {object} o.settings { requireSound, density, debugMask }
   * @param {() => Promise<MediaStream>} o.openMic
   * @param {object} o.on     callbacks: state, pose, stats, capture, plate
   */
  constructor({ base, settings = {}, openMic, on = {} }) {
    this.base = base;
    this.settings = { requireSound: false, density: 45000, debugMask: false, ...settings };
    this.openMic = openMic;
    this.on = on;
    this.state = 'visible';
    this.anim = { p: 0 };
    this.gain = [1, 1, 1];
    this.detector = new SnapDetector();
    this.lastToggle = -1e9;
    this.lastTs = 0;
    this.frameNo = 0;
    this.handEvery = 1;
    this.procAvg = 16;
    this.hasCaptured = false;
    this.active = this.settings.enabled !== false; // on/off switch: off = plain camera passthrough
  }

  emit(name, ...a) { try { this.on[name]?.(...a); } catch (e) { console.error(e); } }

  async start(inputStream) {
    this.models = await loadModels(this.base);
    this.video = document.createElement('video');
    this.video.muted = true; this.video.playsInline = true;
    this.video.srcObject = inputStream;
    await this.video.play();
    const vw = this.video.videoWidth || 640, vh = this.video.videoHeight || 480;
    const k = Math.min(1, MAX_OUT / Math.max(vw, vh));
    this.w = Math.round(vw * k / 2) * 2; this.h = Math.round(vh * k / 2) * 2;

    this.sw = SEG_W; this.sh = Math.round(SEG_W * this.h / this.w);
    this.small = document.createElement('canvas');
    this.small.width = this.sw; this.small.height = this.sh;
    this.sctx = this.small.getContext('2d', { willReadFrequently: true });
    const n = this.sw * this.sh;
    this.smooth = new Float32Array(n);
    this.tmp = new Float32Array(n);
    this.mask8 = new Uint8Array(n * 2); // R = person (dilated), G = "safely empty" (learnable)
    this.streak = new Uint8Array(n);

    this.renderer = new Renderer(this.w, this.h);
    this.running = true;
    if (this.settings.requireSound) this.startSound();

    const step = () => {
      if (!this.running) return;
      this.process();
      if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(step);
      else requestAnimationFrame(step);
    };
    step();
    // rVFC/rAF pause in background tabs; keep the call's video alive anyway.
    this.watchdog = setInterval(() => { if (this.running && performance.now() - this.lastProc > 120) this.process(); }, 50);

    this.outStream = this.renderer.canvas.captureStream(30);
    this.emit('state', this.state);
    return this.outStream;
  }

  stop() {
    this.running = false;
    clearInterval(this.watchdog);
    this.sound?.stop(); this.sound = null;
    gsap.killTweensOf(this.anim);
    this.video.srcObject = null;
  }

  /** On/off switch. Off = your normal camera goes straight through (no detection, no effect). */
  setActive(on) {
    on = !!on;
    if (this.active === on) return;
    this.active = on;
    if (!on) {
      gsap.killTweensOf(this.anim);
      this.anim.p = 0;
      this.pendingSnap = 0;
      this.detector.lastReady = -1e9;
      if (this.state !== 'visible') this.setState('visible');
    }
    this.emit('active', on);
  }

  updateSettings(s) {
    Object.assign(this.settings, s);
    if ('enabled' in s) this.setActive(s.enabled !== false);
    if (this.settings.requireSound && !this.sound && this.running) this.startSound();
    if (!this.settings.requireSound && this.sound) { this.sound.stop(); this.sound = null; }
  }

  async startSound() {
    try { const s = new SoundDetector(); await s.start(await this.openMic()); this.sound = s; }
    catch (e) { console.warn('[SnapDust] mic unavailable, hand-only detection', e); }
  }

  // ---------------- per-frame ----------------
  process() {
    const t0 = performance.now();
    this.lastProc = t0;
    if (this.video.readyState < 2) return;
    const ts = Math.max(Math.round(t0), this.lastTs + 1); this.lastTs = ts;
    this.frameNo++;

    if (!this.active && !this.capturing) { // switched off: just pass the camera through
      this.renderer.uploadCam(this.video);
      this.renderer.render({ p: 0, gain: this.gain, debugMask: false });
      return;
    }

    // 1) person mask at 256px
    this.sctx.drawImage(this.video, 0, 0, this.sw, this.sh);
    this.models.seg.segmentForVideo(this.small, ts, (res) => {
      this.processMask(res.confidenceMasks[0].getAsFloat32Array());
    });
    this.renderer.uploadMask(this.mask8, this.sw, this.sh);

    // 2) hand snap
    if (this.frameNo % this.handEvery === 0 && !this.capturing) {
      const r = this.models.hands.detectForVideo(this.video, ts);
      const fired = this.detector.update(r.landmarks, this.video.videoWidth, this.video.videoHeight, t0);
      this.emit('pose', { ready: this.detector.ready, snapped: this.detector.snapped, armed: this.detector.armed, hand: (r.landmarks || []).length > 0 });
      if (fired) this.onHandSnap(t0);
    }
    if (this.pendingSnap) {
      if (this.sound && this.sound.last > this.pendingSnap - 500) { this.pendingSnap = 0; this.toggle(); }
      else if (t0 - this.pendingSnap > 500) this.pendingSnap = 0;
    }

    // 3) exposure match between the saved background and the live room
    if (this.hasCaptured && this.frameNo % 6 === 0) this.updateGain();

    // 4) GPU: camera -> (learn background) -> composite + dust
    this.renderer.uploadCam(this.video);
    if (this.accum) {
      this.renderer.accumulate(1 / (this.accum.i + 1));
      this.accumSmall();
      if (++this.accum.i >= this.accum.n) { const done = this.accum.done; this.accum = null; done(); }
    } else if (!this.hasCaptured && this.frameNo > 8) { // skip the camera's warm-up frames
      this.renderer.learn(0.08);
      if (this.frameNo % 3 === 0) this.renderer.updateFill();
    }
    if (document.hidden) gsap.ticker.tick(); // rAF is paused in background tabs
    this.renderer.render({ p: this.anim.p, gain: this.gain, debugMask: this.settings.debugMask });

    // adaptive: if we're slow, track the hand every other frame
    const dt = performance.now() - t0;
    this.procAvg = this.procAvg * 0.9 + dt * 0.1;
    this.handEvery = this.procAvg > 26 ? 2 : 1;
    if (this.frameNo % 15 === 0) {
      const now = performance.now();
      if (this.fpsT) this.emit('stats', { fps: Math.round(15000 / (now - this.fpsT)), ms: Math.round(this.procAvg) });
      this.fpsT = now;
    }
  }

  processMask(m) {
    const { sw, sh, smooth, tmp, mask8 } = this;
    const n = sw * sh;
    // fast attack, slow release: the mask keeps covering you while you move
    for (let i = 0; i < n; i++) { const v = m[i], s = smooth[i] * 0.8; smooth[i] = v > s ? v : s; }
    // dilate (max filter r=2) so hair / edges are fully covered when invisible
    const R = 2;
    for (let y = 0; y < sh; y++) {
      const row = y * sw;
      for (let x = 0; x < sw; x++) {
        let mx = 0;
        for (let k = -R; k <= R; k++) { const xx = x + k; if (xx >= 0 && xx < sw) { const v = smooth[row + xx]; if (v > mx) mx = v; } }
        tmp[row + x] = mx;
      }
    }
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let mx = 0;
        for (let k = -R; k <= R; k++) { const yy = y + k; if (yy >= 0 && yy < sh) { const v = tmp[yy * sw + x]; if (v > mx) mx = v; } }
        const i = y * sw + x;
        // only learn background where it has been clearly empty for 10+ frames in a row
        this.streak[i] = mx < 0.04 ? Math.min(255, this.streak[i] + 1) : 0;
        mask8[i * 2] = mx * 255;
        mask8[i * 2 + 1] = this.streak[i] >= 10 ? 255 : 0;
      }
    }
  }

  coverage() {
    let c = 0; const s = this.smooth;
    for (let i = 0; i < s.length; i++) if (s[i] > 0.5) c++;
    return c / s.length;
  }

  updateGain() {
    if (!this.plateSmall) return;
    const cur = this.sctx.getImageData(0, 0, this.sw, this.sh).data, pl = this.plateSmall, s = this.smooth;
    let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0, n = 0;
    for (let i = 0, j = 0; i < s.length; i++, j += 4) {
      if (s[i] > 0.08) continue;
      a0 += cur[j]; a1 += cur[j + 1]; a2 += cur[j + 2];
      b0 += pl[j]; b1 += pl[j + 1]; b2 += pl[j + 2]; n++;
    }
    if (n < s.length * 0.1) return;
    const g = [a0 / (b0 || 1), a1 / (b1 || 1), a2 / (b2 || 1)].map((v) => Math.max(0.6, Math.min(1.6, v)));
    for (let c = 0; c < 3; c++) this.gain[c] += (g[c] - this.gain[c]) * 0.15;
  }

  // ---------------- snap -> dust ----------------
  onHandSnap(now) {
    if (!this.settings.requireSound) return this.toggle();
    if (this.sound?.heardWithin(500)) return this.toggle();
    if (!this.sound) return this.toggle(); // mic refused: fall back to hand-only
    this.pendingSnap = now;
  }

  toggle() {
    if (!this.active) return;
    const now = performance.now();
    if (now - this.lastToggle < 1200) return;
    this.lastToggle = now;
    if (this.state === 'visible') this.vanish();
    else if (this.state === 'invisible') this.reappear();
  }

  buildDust() {
    const { sw, sh, smooth } = this;
    let inside = 0, minX = sw, minY = sh, maxX = 0, maxY = 0;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      if (smooth[y * sw + x] > 0.5) { inside++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
    if (inside < 50) return false;
    const per = Math.max(1, Math.min(10, Math.round(this.settings.density / inside)));
    const buf = new Float32Array(inside * per * 4);
    let k = 0;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      if (smooth[y * sw + x] <= 0.5) continue;
      for (let r = 0; r < per; r++) {
        buf[k++] = (x + Math.random()) / sw; buf[k++] = (y + Math.random()) / sh;
        buf[k++] = Math.random(); buf[k++] = Math.random();
      }
    }
    this.renderer.setDust(buf, inside * per, [minX / sw, minY / sh, (maxX + 1) / sw, (maxY + 1) / sh]);
    this.renderer.snapshot(this.video);
    return true;
  }

  setState(s) { this.state = s; this.emit('state', s); }

  vanish() {
    if (this.state !== 'visible' || !this.buildDust()) return;
    this.setState('dusting');
    gsap.to(this.anim, { p: P_MAX, duration: 3.6, ease: 'power1.in', onComplete: () => this.setState('invisible') });
  }

  reappear() {
    if (this.state !== 'invisible') return;
    this.buildDust();
    this.setState('returning');
    gsap.to(this.anim, { p: 0, duration: 3, ease: 'power2.out', onComplete: () => this.setState('visible') });
  }

  // ---------------- background ----------------
  async captureBackground({ countdown = 3 } = {}) {
    if (this.capturing) return;
    this.capturing = true;
    try {
      for (let i = countdown; i > 0; i--) { this.emit('capture', { phase: 'countdown', n: i }); await sleep(1000); }
      const t0 = performance.now();
      while (this.coverage() > 0.015 && performance.now() - t0 < 8000) { this.emit('capture', { phase: 'waiting' }); await sleep(150); }
      const stillThere = this.coverage() > 0.015;
      this.emit('capture', { phase: 'capturing' });
      this.accSmall = new Float32Array(this.sw * this.sh * 4);
      await new Promise((done) => { this.accum = { i: 0, n: 24, done }; });
      this.hasCaptured = true;
      this.plateSmall = Uint8ClampedArray.from(this.accSmall);
      this.gain = [1, 1, 1];
      const url = this.renderer.readPlate().toDataURL('image/jpeg', 0.9);
      this.emit('plate', url);
      this.emit('capture', { phase: 'done', warn: stillThere });
    } finally { this.capturing = false; }
  }

  accumSmall() {
    const d = this.sctx.getImageData(0, 0, this.sw, this.sh).data, a = this.accSmall, w = 1 / (this.accum.i + 1);
    for (let i = 0; i < a.length; i++) a[i] += (d[i] - a[i]) * w;
  }

  /** Load a saved background (data URL). Returns false if it doesn't fit this camera. */
  async setPlate(url) {
    if (!url) return false;
    const img = new Image();
    img.src = url;
    await img.decode();
    if (Math.abs(img.width / img.height - this.w / this.h) > 0.03) return false;
    this.renderer.setPlateFromImage(img);
    const c = document.createElement('canvas'); c.width = this.sw; c.height = this.sh;
    const cx = c.getContext('2d'); cx.drawImage(img, 0, 0, this.sw, this.sh);
    this.plateSmall = cx.getImageData(0, 0, this.sw, this.sh).data;
    this.hasCaptured = true;
    this.gain = [1, 1, 1];
    return true;
  }

  clearPlate() { this.hasCaptured = false; this.plateSmall = null; this.gain = [1, 1, 1]; this.renderer.clearPlates(); }
}
