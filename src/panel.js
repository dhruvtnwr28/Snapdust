// Floating SnapDust panel inside Google Meet. Built with DOM APIs + constructable stylesheets
// only, because Meet enforces Trusted Types and a strict CSP (no innerHTML, no inline <style>).
import { gsap } from 'gsap';

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
.wrap { position: fixed; left: 18px; bottom: 96px; z-index: 2147483000; color: #f3ede4; user-select: none; }
.card { width: 300px; border-radius: 18px; padding: 14px; background: rgba(20,18,16,.82);
  backdrop-filter: blur(18px) saturate(140%); -webkit-backdrop-filter: blur(18px) saturate(140%);
  border: 1px solid rgba(232,190,130,.18); box-shadow: 0 18px 50px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.05); }
.head { display: flex; align-items: center; gap: 10px; cursor: grab; }
.head:active { cursor: grabbing; }
.logo { width: 30px; height: 30px; flex: none; }
.title { font-weight: 700; font-size: 14px; letter-spacing: .2px; }
.sub { font-size: 12px; color: #a9a196; margin-top: 1px; }
.grow { flex: 1; min-width: 0; }
.iconbtn { width: 28px; height: 28px; border-radius: 9px; border: 0; background: rgba(255,255,255,.06); color: #d8d0c4;
  cursor: pointer; display: grid; place-items: center; font-size: 15px; }
.iconbtn:hover { background: rgba(255,255,255,.12); }
.status { display: flex; align-items: center; gap: 8px; margin: 12px 0 10px; padding: 9px 11px; border-radius: 12px; background: rgba(255,255,255,.04); font-size: 13px; }
.dot { width: 9px; height: 9px; border-radius: 50%; background: #9fe3b0; box-shadow: 0 0 0 3px rgba(159,227,176,.15); flex: none; }
.dot.dusting, .dot.returning { background: #e8b06a; box-shadow: 0 0 0 3px rgba(232,176,106,.2); }
.dot.invisible { background: transparent; border: 1.5px dashed #b9ada0; box-shadow: none; }
.hand { margin-left: auto; display: flex; align-items: center; gap: 6px; font-size: 11px; color: #8f877c; }
.meter { width: 46px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.08); overflow: hidden; }
.meter i { display: block; height: 100%; width: 0%; background: linear-gradient(90deg,#c9894a,#f0c88d); border-radius: 3px; transition: width .08s; }
.hand.armed { color: #f0c88d; }
.row { display: flex; gap: 8px; }
button.btn { flex: 1; height: 38px; border-radius: 11px; border: 1px solid rgba(232,190,130,.22); background: rgba(255,255,255,.05);
  color: #f3ede4; font-size: 13px; font-weight: 600; cursor: pointer; transition: background .15s, transform .1s; }
button.btn:hover { background: rgba(255,255,255,.1); }
button.btn:active { transform: scale(.97); }
button.primary { background: linear-gradient(180deg,#e9b877,#c98b4c); color: #1d140b; border-color: transparent; }
button.primary:hover { background: linear-gradient(180deg,#f1c68a,#d49758); }
.note { margin-top: 10px; font-size: 11.5px; line-height: 1.45; color: #a9a196; }
.note b { color: #f0c88d; font-weight: 600; }
.warn { color: #f2b28a; }
.count { position: fixed; inset: 0; display: none; place-items: center; z-index: 2147483001; pointer-events: none; }
.count .bubble { padding: 26px 34px; border-radius: 24px; background: rgba(20,18,16,.86); border: 1px solid rgba(232,190,130,.25); text-align: center; }
.count .n { font-size: 64px; font-weight: 800; color: #f0c88d; line-height: 1; }
.count .t { font-size: 14px; color: #d8d0c4; margin-top: 8px; }
.mini { display: none; width: 48px; height: 48px; border-radius: 50%; background: rgba(20,18,16,.85); border: 1px solid rgba(232,190,130,.25);
  box-shadow: 0 10px 30px rgba(0,0,0,.4); cursor: pointer; place-items: center; position: relative; }
.mini .dot { position: absolute; right: 2px; top: 2px; }
.collapsed .card { display: none; } .collapsed .mini { display: grid; }
.sw { width: 40px; height: 23px; border-radius: 99px; border: 0; padding: 0; background: rgba(255,255,255,.14); position: relative; cursor: pointer; flex: none; transition: background .2s; }
.sw::after { content: ""; position: absolute; left: 3px; top: 3px; width: 17px; height: 17px; border-radius: 50%; background: #f3ede4; transition: transform .2s; }
.sw.on { background: #c98b4c; } .sw.on::after { transform: translateX(17px); }
.off .status, .off .row, .off .note { opacity: .4; pointer-events: none; filter: grayscale(.6); }
.offmsg { display: none; margin: 12px 0 2px; font-size: 12.5px; color: #cfc6b9; }
.off .offmsg { display: block; }
.dot.off { background: transparent; border: 1.5px solid #6f675d; box-shadow: none; }
`;

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
  }
  for (const c of kids) el.append(c);
  return el;
}

export function logo(size = 30) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svg = s('svg', { viewBox: '0 0 32 32', width: size, height: size });
  const g = s('linearGradient', { id: 'sdg', x1: '0', y1: '0', x2: '1', y2: '1' });
  g.append(s('stop', { offset: '0', 'stop-color': '#f3cf98' }), s('stop', { offset: '1', 'stop-color': '#b87436' }));
  const defs = s('defs', {}); defs.append(g); svg.append(defs);
  svg.append(s('circle', { cx: 12, cy: 17, r: 9, fill: 'url(#sdg)' }));
  [[23, 10, 2.2], [27, 15, 1.6], [25, 21, 1.3], [29, 9, 1], [21, 5, 1.1], [30, 19, .8], [26, 5, .7]].forEach(([cx, cy, r]) =>
    svg.append(s('circle', { cx, cy, r, fill: '#e7b678', opacity: .55 + r / 5 })));
  return svg;
}

const LABEL = {
  visible: ['Visible', 'Snap your fingers to vanish'],
  dusting: ['Turning to dust…', 'Snap detected'],
  invisible: ['Invisible', 'Snap again to come back'],
  returning: ['Coming back…', 'Snap detected'],
  loading: ['Loading models…', 'First start takes a few seconds'],
};

export function createPanel({ onCapture, onSnap, onActive }) {
  const host = h('div');
  host.id = 'snapdust-panel';
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); root.adoptedStyleSheets = [sheet];

  const dot = h('span', { class: 'dot' });
  const statusText = h('span', {}, LABEL.loading[0]);
  const meterFill = h('i');
  const hand = h('span', { class: 'hand', title: 'Lights up when it sees your snap pose' }, '✋', h('span', { class: 'meter' }, meterFill));
  const note = h('div', { class: 'note' });
  const sub = h('div', { class: 'sub' }, LABEL.loading[1]);
  const capBtn = h('button', { class: 'btn', onclick: () => onCapture() }, 'Capture background');
  const snapBtn = h('button', { class: 'btn primary', onclick: () => onSnap() }, 'Snap ✦');
  const collapse = h('button', { class: 'iconbtn', title: 'Minimise', onclick: () => setCollapsed(true) }, '–');
  const sw = h('button', { class: 'sw on', role: 'switch', 'aria-checked': 'true', title: 'Turn SnapDust on / off', onclick: () => onActive?.(!active) });
  const head = h('div', { class: 'head' }, logo(), h('div', { class: 'grow' }, h('div', { class: 'title' }, 'SnapDust'), sub), sw, collapse);
  const offmsg = h('div', { class: 'offmsg' }, 'Off — your normal camera is being sent. Flip the switch to turn the snap effect back on.');
  const card = h('div', { class: 'card' }, head, offmsg, h('div', { class: 'status' }, dot, statusText, hand), h('div', { class: 'row' }, capBtn, snapBtn), note);
  const miniDot = h('span', { class: 'dot' });
  const mini = h('div', { class: 'mini', title: 'SnapDust', onclick: () => setCollapsed(false) }, logo(28), miniDot);
  const wrap = h('div', { class: 'wrap' }, card, mini);
  const countN = h('div', { class: 'n' }); const countT = h('div', { class: 't' });
  const count = h('div', { class: 'count' }, h('div', { class: 'bubble' }, countN, countT));
  root.append(wrap, count);

  const mount = () => (document.body || document.documentElement).append(host);
  if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);
  gsap.from(card, { y: 24, opacity: 0, duration: 0.6, ease: 'power3.out' });

  function setCollapsed(c) {
    wrap.classList.toggle('collapsed', c);
    gsap.from(c ? mini : card, { scale: 0.85, opacity: 0, duration: 0.35, ease: 'back.out(2)' });
  }

  // drag by the header
  let drag = null;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = wrap.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (!drag) return;
    wrap.style.left = Math.max(0, e.clientX - drag.dx) + 'px';
    wrap.style.top = Math.max(0, e.clientY - drag.dy) + 'px';
    wrap.style.bottom = 'auto';
  });
  head.addEventListener('pointerup', () => (drag = null));

  let hasBg = false;
  let active = true;
  let lastState = 'loading';
  const api = {
    setActive(on) {
      active = !!on;
      sw.classList.toggle('on', active); sw.setAttribute('aria-checked', String(active));
      wrap.classList.toggle('off', !active);
      if (!active) { sub.textContent = 'Turned off'; miniDot.className = 'dot off'; }
      else api.setState(lastState);
      gsap.fromTo(card, { scale: 0.98 }, { scale: 1, duration: 0.3, ease: 'back.out(3)' });
    },
    setState(s) {
      lastState = s;
      if (!active) return;
      const [t, d] = LABEL[s] || [s, ''];
      statusText.textContent = t; sub.textContent = d || 'Working…';
      dot.className = miniDot.className = 'dot ' + s;
      snapBtn.textContent = s === 'invisible' || s === 'returning' ? 'Snap back ✦' : 'Snap ✦';
      gsap.fromTo(dot, { scale: 1.8 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1,.4)' });
    },
    setPose({ ready, armed }) {
      meterFill.style.width = Math.round(ready * 100) + '%';
      hand.classList.toggle('armed', !!armed);
    },
    setBackground(ok) {
      hasBg = ok;
      note.textContent = '';
      if (ok) note.append('Background saved ✓ — you’ll vanish cleanly. Shortcut: ', h('b', {}, 'Alt + S'));
      else note.append(h('span', { class: 'warn' }, 'No background saved. '), 'Press ', h('b', {}, 'Capture background'), ', then step out of view for a moment so you can vanish cleanly.');
    },
    setCapture({ phase, n, warn }) {
      count.style.display = phase === 'done' ? 'none' : 'grid';
      capBtn.disabled = phase !== 'done';
      if (phase === 'countdown') { countN.textContent = n; countT.textContent = 'Step out of the camera’s view'; gsap.fromTo(countN, { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' }); }
      if (phase === 'waiting') { countN.textContent = '…'; countT.textContent = 'Still see you — move fully out of frame'; }
      if (phase === 'capturing') { countN.textContent = '●'; countT.textContent = 'Capturing the empty room'; }
      if (phase === 'done') { api.setBackground(true); if (warn) note.prepend(h('span', { class: 'warn' }, 'You were partly in view — recapture for best results. ')); }
    },
    setError(msg) { statusText.textContent = 'Camera effect off'; sub.textContent = msg; dot.className = 'dot invisible'; },
    get hasBackground() { return hasBg; },
    destroy() { host.remove(); },
  };
  return api;
}
