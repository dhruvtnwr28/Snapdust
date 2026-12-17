import { gsap } from 'gsap';
const $ = (id) => document.getElementById(id);
const DEFAULTS = { enabled: true, requireSound: false, showPanel: true, density: 45000, plate: null, plateAt: 0 };

chrome.storage.local.get(DEFAULTS, (s) => {
  $('enabled').checked = s.enabled; $('sound').checked = s.requireSound; $('panel').checked = s.showPanel;
  $('density').value = s.density; $('densV').textContent = Math.round(s.density / 1000) + 'k grains';
  setEnabledUI(s.enabled);
  if (s.plate) {
    const img = new Image(); img.src = s.plate; $('thumb').textContent = ''; $('thumb').append(img);
    $('bgTitle').textContent = 'Background saved ✓';
    $('bgSub').textContent = s.plateAt ? 'Captured ' + new Date(s.plateAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Ready';
    $('capture').textContent = 'Recapture';
  }
  gsap.from('body > *', { y: 8, opacity: 0, stagger: 0.05, duration: 0.35, ease: 'power2.out' });
});

function setEnabledUI(on) {
  document.body.classList.toggle('off-all', !on);
  $('status').textContent = on ? 'On — snap to vanish in Google Meet' : 'Off — your camera is untouched';
}
$('enabled').onchange = (e) => { chrome.storage.local.set({ enabled: e.target.checked }); setEnabledUI(e.target.checked); };
$('sound').onchange = (e) => chrome.storage.local.set({ requireSound: e.target.checked });
$('panel').onchange = (e) => chrome.storage.local.set({ showPanel: e.target.checked });
$('density').oninput = (e) => { $('densV').textContent = Math.round(e.target.value / 1000) + 'k grains'; chrome.storage.local.set({ density: +e.target.value }); };
const studio = () => chrome.tabs.create({ url: 'studio.html' });
$('studio').onclick = studio; $('capture').onclick = studio;
