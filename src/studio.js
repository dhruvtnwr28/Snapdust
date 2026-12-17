import { gsap } from 'gsap';
import { SnapDust } from './engine.js';

const $ = (id) => document.getElementById(id);
const DEFAULTS = { enabled: true, requireSound: false, density: 45000, plate: null };
const LABEL = { visible: 'Visible', dusting: 'Turning to dust…', invisible: 'Invisible', returning: 'Coming back…', loading: 'Loading models…' };
let eng = null;
let settings = { ...DEFAULTS };

function setState(s) {
  if (settings.enabled === false && eng) { $('state').textContent = 'Off'; $('dot').className = 'dot off'; return; }
  $('state').textContent = LABEL[s] || s;
  $('dot').className = 'dot ' + s;
  $('snap').textContent = s === 'invisible' || s === 'returning' ? 'Snap back ✦' : 'Snap ✦';
  gsap.fromTo('#dot', { scale: 1.8 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1,.4)' });
}

function showPlate(url) {
  const t = $('thumb'); t.textContent = '';
  if (url) { const img = new Image(); img.src = url; t.append(img); gsap.from(img, { opacity: 0, duration: 0.5 }); }
  else t.textContent = 'Not captured yet';
}

chrome.storage.local.get(DEFAULTS, (s) => {
  settings = s;
  $('sound').checked = s.requireSound;
  $('density').value = s.density; $('densV').textContent = Math.round(s.density / 1000) + 'k grains';
  showPlate(s.plate);
  showEnabled(s.enabled);
});

function showEnabled(on) {
  $('enabled').checked = on;
  $('onHint').textContent = on ? 'On — snaps turn you to dust' : 'Off — plain camera, snaps ignored';
  document.body.classList.toggle('is-off', !on);
  if (!on) { $('state').textContent = eng ? 'Off' : $('state').textContent; $('dot').className = 'dot off'; }
  else if (eng) setState(eng.state);
}
$('enabled').onchange = (e) => chrome.storage.local.set({ enabled: e.target.checked });
chrome.storage.onChanged.addListener((c) => {
  if (!c.enabled) return;
  settings.enabled = c.enabled.newValue;
  eng?.setActive(c.enabled.newValue);
  showEnabled(c.enabled.newValue);
});

$('sound').onchange = (e) => { chrome.storage.local.set({ requireSound: e.target.checked }); eng?.updateSettings({ requireSound: e.target.checked }); };
$('debug').onchange = (e) => eng?.updateSettings({ debugMask: e.target.checked });
$('density').oninput = (e) => { const v = +e.target.value; $('densV').textContent = Math.round(v / 1000) + 'k grains'; chrome.storage.local.set({ density: v }); eng?.updateSettings({ density: v }); };
$('clear').onclick = () => { chrome.storage.local.set({ plate: null }); eng?.clearPlate(); showPlate(null); };
$('snap').onclick = () => eng?.toggle();
$('capture').onclick = () => eng?.captureBackground();
addEventListener('keydown', (e) => {
  if (!eng || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.code === 'Space' || (e.altKey && e.code === 'KeyS')) { e.preventDefault(); eng.toggle(); }
}, true);

$('go').onclick = async () => {
  $('go').disabled = true; $('go').textContent = 'Starting…';
  setState('loading');
  try {
    const cam = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    eng = window.__sd = new SnapDust({
      base: chrome.runtime.getURL(''),
      settings,
      openMic: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }),
      on: {
        state: setState,
        stats: ({ fps, ms }) => ($('fps').textContent = `${fps} fps · ${ms} ms/frame`),
        pose: ({ ready, snapped, armed, hand }) => {
          $('mReady').style.width = Math.round(ready * 100) + '%';
          $('mSnap').style.width = Math.round(snapped * 100) + '%';
          const a = $('armed');
          a.textContent = armed ? 'Ready — snap now!' : hand ? 'Hand found' : 'No hand in view';
          a.className = 'armed small ' + (armed ? 'on' : hand ? 'hand' : '');
        },
        capture: ({ phase, n, warn }) => {
          const c = $('count');
          c.style.display = phase === 'done' ? 'none' : 'grid';
          $('capture').disabled = phase !== 'done';
          if (phase === 'countdown') { $('countN').textContent = n; $('countT').textContent = 'Step out of the camera’s view'; gsap.fromTo('#countN', { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' }); }
          if (phase === 'waiting') { $('countN').textContent = '…'; $('countT').textContent = 'Still see you — move fully out of frame'; }
          if (phase === 'capturing') { $('countN').textContent = '●'; $('countT').textContent = 'Capturing the empty room — stay out'; }
          if (phase === 'done') $('bgNote').textContent = warn ? 'You were partly in view — capture again for best results.' : 'Saved ✓ — used here and in Google Meet.';
        },
        plate: (url) => { chrome.storage.local.set({ plate: url, plateAt: Date.now() }); showPlate(url); },
      },
    });
    const out = await eng.start(cam);
    if (settings.plate && !(await eng.setPlate(settings.plate))) $('bgNote').textContent = 'Saved background doesn’t match this camera — capture again.';
    const v = $('out'); v.srcObject = out; await v.play();
    $('snap').disabled = $('capture').disabled = false;
    $('debug').checked && eng.updateSettings({ debugMask: true });
    gsap.to('#start', { opacity: 0, duration: 0.5, onComplete: () => ($('start').style.display = 'none') });
  } catch (e) {
    console.error(e);
    $('go').disabled = false; $('go').textContent = 'Try again';
    $('state').textContent = 'Error: ' + (e.message || e);
  }
};
