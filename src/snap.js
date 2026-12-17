// Hand-snap detector trained on your snap video (training/train_snap.py -> snap-model.json).
// A snap = the "ready" pose (thumb pressed on a straight middle finger) followed, within
// window_ms, by the "snapped" pose (middle finger slammed into the palm). Works even when
// the webcam drops frames, because it only needs to see each pose once.
import model from './snap-model.json';

const PAIRS = { thumb_middle: [4, 12], thumb_index: [4, 8], middle_wrist: [12, 0], middle_mcp: [12, 9], middle_thumbbase: [12, 2], index_wrist: [8, 0], ring_wrist: [16, 0], thumb_wrist: [4, 0] };
const IDX = model.features.map((f) => PAIRS[f]);
const sig = (x) => 1 / (1 + Math.exp(-x));

export function handFeatures(lm, w, h) {
  const dist = (a, b) => Math.hypot((lm[a].x - lm[b].x) * w, (lm[a].y - lm[b].y) * h);
  const size = dist(0, 9) || 1;
  return IDX.map(([a, b]) => dist(a, b) / size);
}

function score(f, m) {
  let s = m.b;
  for (let i = 0; i < f.length; i++) {
    const z = Math.max(-4, Math.min(4, (f[i] - model.mean[i]) / model.std[i]));
    s += m.w[i] * z;
  }
  return sig(s);
}

export class SnapDetector {
  constructor() {
    this.lastReady = -1e9;
    this.ready = 0; this.snapped = 0;
    this.g = model.gates;
    this.fi = Object.fromEntries(model.features.map((f, i) => [f, i]));
  }

  // landmarksList: HandLandmarker result.landmarks. Returns true on the frame a snap completes.
  update(landmarksList, w, h, now) {
    let fired = false, bestReady = 0, bestSnapped = 0;
    for (const lm of landmarksList || []) {
      const f = handFeatures(lm, w, h), I = this.fi, g = this.g;
      const pr = score(f, model.ready), ps = score(f, model.snapped);
      const isReady = pr > 0.7 && f[I.thumb_middle] < g.ready_thumb_middle_max && f[I.middle_wrist] > g.ready_middle_wrist_min;
      const isSnapped = ps > 0.7 && f[I.middle_thumbbase] < g.snapped_middle_thumbbase_max && f[I.middle_wrist] < g.snapped_middle_wrist_max;
      bestReady = Math.max(bestReady, isReady ? pr : pr * 0.5);
      bestSnapped = Math.max(bestSnapped, isSnapped ? ps : ps * 0.5);
      if (isReady) this.lastReady = now;
      else if (isSnapped && now - this.lastReady < model.window_ms) { fired = true; this.lastReady = -1e9; }
    }
    // smoothed values for the UI meter
    this.ready += (bestReady - this.ready) * 0.5;
    this.snapped += (bestSnapped - this.snapped) * 0.5;
    this.armed = now - this.lastReady < model.window_ms;
    return fired;
  }
}

// Optional: sharp high-frequency click on the mic (used only if "require snap sound" is on).
export class SoundDetector {
  async start(stream) {
    this.stream = stream;
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(stream);
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000;
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 512;
    src.connect(hp).connect(this.an);
    this.buf = new Float32Array(512); this.noise = 0.005; this.last = -1e9; this.on = true;
    const tick = () => {
      if (!this.on) return;
      this.an.getFloatTimeDomainData(this.buf);
      let peak = 0, sum = 0;
      for (const v of this.buf) { const a = Math.abs(v); sum += a * a; if (a > peak) peak = a; }
      const rms = Math.sqrt(sum / 512);
      if (peak > 0.12 && rms > this.noise * 5) this.last = performance.now();
      this.noise = this.noise * 0.98 + rms * 0.02;
      setTimeout(tick, 10);
    };
    tick();
  }
  heardWithin(ms) { return performance.now() - this.last < ms; }
  stop() { this.on = false; this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close(); }
}
