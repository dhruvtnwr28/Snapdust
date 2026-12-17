// Runs in Google Meet's page world. Tiny on purpose: it only swaps the camera track.
// The heavy work (MediaPipe + WebGL) runs in the extension's isolated content-script world
// (content.js), which isn't bound by Meet's CSP. The two worlds share the DOM, so the
// camera goes over in a hidden <video> and the result comes back as a <canvas>.
const md = navigator.mediaDevices;
const origGUM = md.getUserMedia.bind(md);
let enabled = document.documentElement.dataset.snapdustOn !== '0';

const box = () => {
  let b = document.getElementById('snapdust-io');
  if (!b) { b = document.createElement('div'); b.id = 'snapdust-io'; b.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-10px;top:-10px'; document.documentElement.append(b); }
  return b;
};
const post = (type, data) => window.postMessage({ src: 'snapdust-main', type, ...data }, location.origin);
const waitFor = (id) => new Promise((resolve) => {
  const on = (e) => {
    if (e.source !== window || e.data?.src !== 'snapdust-iso' || e.data.id !== id) return;
    removeEventListener('message', on); clearTimeout(t); resolve(e.data);
  };
  const t = setTimeout(() => { removeEventListener('message', on); resolve({ type: 'failed', error: 'timeout' }); }, 30000);
  addEventListener('message', on);
});

md.getUserMedia = async function (constraints) {
  const stream = await origGUM(constraints);
  const vt = stream.getVideoTracks()[0];
  enabled = document.documentElement.dataset.snapdustOn !== '0';
  if (!constraints?.video || !vt || !enabled) return stream;

  const id = Math.random().toString(36).slice(2);
  const holder = document.createElement('video');
  holder.muted = true; holder.dataset.snapdustIn = id;
  holder.srcObject = new MediaStream([vt]);
  box().append(holder);
  post('start', { id });
  const res = await waitFor(id);
  holder.remove();
  const canvas = res.type === 'ready' && document.querySelector(`canvas[data-snapdust-out="${id}"]`);
  if (!canvas) { console.warn('[SnapDust] effect unavailable, using normal camera:', res.error); return stream; }

  const out = canvas.captureStream(30).getVideoTracks()[0];
  const stopOut = out.stop.bind(out);
  let stopped = false;
  const stopAll = () => { if (stopped) return; stopped = true; stopOut(); vt.stop(); post('stop', { id }); };
  out.stop = stopAll;
  vt.addEventListener('ended', stopAll);
  // Meet reads these to show / select the camera: answer with the real camera's details
  out.getSettings = () => ({ ...vt.getSettings(), width: canvas.width, height: canvas.height, frameRate: 30 });
  out.getCapabilities = () => vt.getCapabilities?.() || {};
  out.getConstraints = () => vt.getConstraints();
  out.applyConstraints = (c) => vt.applyConstraints(c);
  try { Object.defineProperty(out, 'label', { get: () => vt.label }); } catch {}
  return new MediaStream([out, ...stream.getAudioTracks()]);
};
