// Isolated content-script world on Google Meet: runs the SnapDust engine + panel.
// Uses the extension's own CSP, so MediaPipe's WebAssembly works whatever Meet's CSP says.
import { SnapDust } from './engine.js';
import { createPanel } from './panel.js';

const root = document.documentElement;
const BASE = chrome.runtime.getURL('');
const DEFAULTS = { enabled: true, requireSound: false, density: 45000, showPanel: true, plate: null };
let cfg = { ...DEFAULTS };
const engines = new Map(); // id -> engine
let current = null;
let panel = null;

root.dataset.snapdustOn = '1';
chrome.storage.local.get(DEFAULTS, (s) => { cfg = s; root.dataset.snapdustOn = s.enabled ? '1' : '0'; });
chrome.storage.onChanged.addListener((c) => {
  for (const k in c) cfg[k] = c[k].newValue;
  root.dataset.snapdustOn = cfg.enabled ? '1' : '0';
  for (const e of engines.values()) e.updateSettings(cfg);
  if ('enabled' in c) panel?.setActive(cfg.enabled);
  if (panel && !cfg.showPanel) { panel.destroy(); panel = null; }
  else if (!panel && cfg.showPanel && current) { ensurePanel(); panel.setState(current.state); panel.setBackground(current.hasCaptured); }
});

function ensurePanel() {
  if (!panel && cfg.showPanel) {
    panel = createPanel({
      onCapture: () => current?.captureBackground(),
      onSnap: () => current?.toggle(),
      onActive: (on) => chrome.storage.local.set({ enabled: on }), // syncs popup, Studio and every Meet tab
    });
    panel.setActive(cfg.enabled);
  }
  return panel;
}

const reply = (id, type, extra = {}) => window.postMessage({ src: 'snapdust-iso', id, type, ...extra }, location.origin);

window.addEventListener('message', async (e) => {
  if (e.source !== window || e.data?.src !== 'snapdust-main') return;
  const { type, id } = e.data;
  if (type === 'stop') {
    const eng = engines.get(id);
    if (eng) { eng.stop(); eng.renderer.canvas.remove(); engines.delete(id); if (current === eng) current = [...engines.values()].pop() || null; }
    return;
  }
  if (type !== 'start') return;
  const holder = document.querySelector(`video[data-snapdust-in="${id}"]`);
  const stream = holder?.srcObject;
  if (!stream) return reply(id, 'failed', { error: 'no input stream' });
  ensurePanel()?.setState('loading');
  try {
    const eng = new SnapDust({
      base: BASE, settings: cfg,
      openMic: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }),
      on: {
        state: (s) => eng === current && panel?.setState(s),
        pose: (p) => eng === current && panel?.setPose(p),
        capture: (c) => panel?.setCapture(c),
        plate: (url) => chrome.storage.local.set({ plate: url, plateAt: Date.now() }),
      },
    });
    await eng.start(stream);
    const ok = await eng.setPlate(cfg.plate).catch(() => false);
    const c = eng.renderer.canvas;
    c.dataset.snapdustOut = id;
    document.getElementById('snapdust-io')?.append(c);
    engines.set(id, eng); current = eng;
    panel?.setState(eng.state); panel?.setBackground(ok);
    reply(id, 'ready');
  } catch (err) {
    console.warn('[SnapDust]', err);
    panel?.setError(String(err.message || err).slice(0, 120));
    reply(id, 'failed', { error: String(err.message || err) });
  }
});

addEventListener('keydown', (e) => {
  if (e.altKey && e.code === 'KeyS' && current) { e.preventDefault(); current.toggle(); }
}, true);
