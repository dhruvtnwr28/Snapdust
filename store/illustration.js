// Illustration used for the store graphics: a cosy room, a person at a desk, crumbling to dust.
// drawScene(canvas, progress) — progress 0 = whole person, ~0.55 = half dust, 1.2 = gone.
(function () {
  function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  function room(ctx, W, H) {
    let g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e9dcc6'); g.addColorStop(1, '#d6c5aa');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // window light
    g = ctx.createRadialGradient(W * 0.18, H * 0.25, 10, W * 0.18, H * 0.25, W * 0.45);
    g.addColorStop(0, 'rgba(255,246,225,.85)'); g.addColorStop(1, 'rgba(255,246,225,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // window frame
    ctx.fillStyle = '#f7efe1'; ctx.fillRect(W * 0.06, H * 0.08, W * 0.22, H * 0.46);
    ctx.fillStyle = '#cfe0e6'; ctx.fillRect(W * 0.075, H * 0.105, W * 0.19, H * 0.41);
    ctx.fillStyle = '#f7efe1'; ctx.fillRect(W * 0.165, H * 0.105, W * 0.01, H * 0.41); ctx.fillRect(W * 0.075, H * 0.3, W * 0.19, H * 0.012);
    // shelf + plant + books
    ctx.fillStyle = '#9b6f48'; ctx.fillRect(W * 0.72, H * 0.3, W * 0.22, H * 0.018);
    const books = ['#7a8f8a', '#c6865a', '#5b6475', '#d9b46c'];
    books.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(W * (0.74 + i * 0.022), H * (0.2 + (i % 2) * 0.02), W * 0.018, H * (0.1 - (i % 2) * 0.02)); });
    ctx.fillStyle = '#b7774f'; ctx.fillRect(W * 0.86, H * 0.24, W * 0.05, H * 0.06);
    ctx.fillStyle = '#5f8a5c';
    for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(W * 0.885 + Math.cos(i) * 22, H * 0.2 - Math.sin(i * 1.7) * 18, 12, 28, i * 0.6, 0, 6.3); ctx.fill(); }
    // chair back
    ctx.fillStyle = '#2f4f57';
    ctx.beginPath(); ctx.roundRect(W * 0.355, H * 0.43, W * 0.29, H * 0.6, 40); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.roundRect(W * 0.37, H * 0.45, W * 0.26, H * 0.6, 34); ctx.fill();
  }

  function person(ctx, W, H) {
    const cx = W * 0.5;
    // hoodie body
    ctx.fillStyle = '#2b2a2e';
    ctx.beginPath();
    ctx.moveTo(cx - W * 0.2, H); ctx.bezierCurveTo(cx - W * 0.2, H * 0.72, cx - W * 0.13, H * 0.62, cx - W * 0.05, H * 0.6);
    ctx.lineTo(cx + W * 0.05, H * 0.6); ctx.bezierCurveTo(cx + W * 0.13, H * 0.62, cx + W * 0.2, H * 0.72, cx + W * 0.2, H); ctx.fill();
    // hood
    ctx.beginPath(); ctx.ellipse(cx, H * 0.4, W * 0.105, H * 0.25, 0, 0, 6.3); ctx.fill();
    // face
    ctx.fillStyle = '#c99573';
    ctx.beginPath(); ctx.ellipse(cx, H * 0.42, W * 0.068, H * 0.16, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#b5815f'; ctx.beginPath(); ctx.ellipse(cx, H * 0.52, W * 0.05, H * 0.05, 0, 0, 3.15); ctx.fill();
    // beard + hair line
    ctx.fillStyle = '#2a1f1a';
    ctx.beginPath(); ctx.ellipse(cx, H * 0.5, W * 0.06, H * 0.09, 0, 0.1, 3.04); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, H * 0.3, W * 0.07, H * 0.06, 0, 3.14, 6.28); ctx.fill();
    // eyes
    ctx.fillStyle = '#231a16';
    ctx.beginPath(); ctx.ellipse(cx - W * 0.025, H * 0.4, 6, 4, 0, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + W * 0.025, H * 0.4, 6, 4, 0, 0, 6.3); ctx.fill();
    // hand mid-snap (right side of image)
    ctx.fillStyle = '#c99573';
    ctx.beginPath(); ctx.ellipse(cx + W * 0.2, H * 0.56, W * 0.04, H * 0.075, -0.3, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + W * 0.215, H * 0.47, W * 0.012, H * 0.05, 0.25, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#2b2a2e'; ctx.beginPath(); ctx.roundRect(cx + W * 0.16, H * 0.62, W * 0.075, H * 0.4, 20); ctx.fill();
  }

  window.drawScene = function (canvas, P) {
    const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d');
    room(ctx, W, H);
    const pc = document.createElement('canvas'); pc.width = W; pc.height = H;
    const p = pc.getContext('2d'); person(p, W, H);
    const src = p.getImageData(0, 0, W, H).data;
    const out = ctx.getImageData(0, 0, W, H); const o = out.data;
    let minX = W, maxX = 0, minY = H, maxY = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (src[(y * W + x) * 4 + 3] > 128) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const delay = (x, y) => {
      const nx = (x - minX) / (maxX - minX), ny = (y - minY) / (maxY - minY);
      const n = vnoise(x / W * 16, y / H * 9) * 0.6 + vnoise(x / W * 55, y / H * 31) * 0.4;
      return ((1 - nx) * 0.62 + ny * 0.38) * 0.66 + n * 0.26;
    };
    // person pixels that haven't crumbled yet (with an ashy edge)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 4; if (src[j + 3] < 10) continue;
      const d = delay(x, y); if (d < P) continue;
      const ash = P > 0 ? Math.max(0, 1 - (d - P) / 0.07) * 0.65 : 0;
      const a = src[j + 3] / 255;
      for (let c = 0; c < 3; c++) { const v = src[j + c] * (1 - ash) + [92, 80, 70][c] * ash; o[j + c] = o[j + c] * (1 - a) + v * a; }
    }
    ctx.putImageData(out, 0, 0);
    // the grains
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const j = (y * W + x) * 4; if (src[j + 3] < 128) continue;
      const t = (P - delay(x, y)) / 0.32; if (t <= 0 || t >= 1) continue;
      const r1 = hash(x, y), r2 = hash(y, x);
      const e = Math.pow(t, 1.45), len = (80 + 340 * r1) * e * (H / 720);
      const ang = Math.atan2(-0.25 - r2 * 0.6, 1);
      const px = x + Math.cos(ang) * len + Math.sin(t * 7 + r1 * 40) * 20 * t, py = y + Math.sin(ang) * len + Math.cos(t * 6 + r2 * 40) * 20 * t;
      const k = Math.min(0.8, t * 1.5);
      const col = [0, 1, 2].map((c) => Math.round(src[j + c] * (1 - k) + [87, 74, 61][c] * (0.8 + 0.4 * r1) * k));
      ctx.fillStyle = `rgba(${col},${Math.pow(1 - t, 1.25)})`;
      const s = Math.max(1, (2.7 - 1.5 * t) * (0.7 + 0.6 * r2) * (H / 720));
      ctx.fillRect(px, py, s, s);
    }
  };
})();
