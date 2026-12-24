'use strict';
/* Renderer. Tiles are painted into cached chunks; units, light and fog are drawn each frame. */
const TS = 48, CH = 10; // tile pixels in a chunk, tiles per chunk side
const cam = { x: 0, y: 0, z: 1, tz: 1, ax: 0, ay: 0 };
const Z_MIN = .32, Z_MAX = 2.8;
const View = {
  cv: null, c: null, W: 0, H: 0, dpr: 1, chunks: new Map(), dirty: new Set(), light: null, fog: null, fogT: 0, noise: null, ghost: null, sel: 0, glows: {}, low: false,
  init(cv) { this.cv = cv; this.c = cv.getContext('2d', { alpha: false }); this.light = document.createElement('canvas'); this.lc = this.light.getContext('2d'); this.fog = document.createElement('canvas'); this.fc = this.fog.getContext('2d'); this.makeNoise(); this.resize(); },
  resize() { this.dpr = Math.min(window.devicePixelRatio || 1, 2); this.W = innerWidth; this.H = innerHeight; this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr; this.light.width = Math.ceil(this.W / 4); this.light.height = Math.ceil(this.H / 4); },
  makeNoise() { const n = this.noise = document.createElement('canvas'); n.width = n.height = 480; const c = n.getContext('2d'), r = rng(9); for (let i = 0; i < 2600; i++) { const x = r() * 480, y = r() * 480, s = 1 + r() * 5, d = r() < .5; c.fillStyle = d ? `rgba(0,0,0,${.03 + r() * .08})` : `rgba(255,225,200,${.015 + r() * .05})`; for (const ox of [0, -480]) for (const oy of [0, -480]) { c.beginPath(); c.ellipse(x + ox + 0, y + oy, s * 1.6, s, r() * 3, 0, 7); c.fill(); } } },
  glow(col) { if (this.glows[col]) return this.glows[col]; const g = document.createElement('canvas'); g.width = g.height = 128; const c = g.getContext('2d'), k = c.createRadialGradient(64, 64, 0, 64, 64, 64); const n = parseInt(col.slice(1), 16), a = v => `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${v})`; k.addColorStop(0, a(1)); k.addColorStop(.25, a(.62)); k.addColorStop(.6, a(.18)); k.addColorStop(1, a(0)); c.fillStyle = k; c.fillRect(0, 0, 128, 128); return this.glows[col] = g; },
  reset() { this.chunks.clear(); this.dirty.clear(); this.fogT = 0; const c = G.cores[ME]; cam.x = c.x + .5; cam.y = c.y + .5; cam.z = cam.tz = clamp(Math.min(this.W, this.H) / 700, .62, 1.25); },
  touch(i) { const x = i % G.w, y = i / G.w | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (inMap(x + a, y + b)) this.dirty.add(((y + b) / CH | 0) * 100 + ((x + a) / CH | 0)); },
  scale() { return TS * cam.z; },
  toWorld(px, py) { const s = this.scale(); return [(px - this.W / 2) / s + cam.x, (py - this.H / 2) / s + cam.y]; },
  toScreen(x, y) { const s = this.scale(); return [(x - cam.x) * s + this.W / 2, (y - cam.y) * s + this.H / 2]; },
  bound() { cam.x = clamp(cam.x, 0, G.w); cam.y = clamp(cam.y, 0, G.h); },
  zoomAt(px, py, z) { z = clamp(z, Z_MIN, Z_MAX); const [x, y] = this.toWorld(px, py); cam.z = z; const s = this.scale(); cam.x = x - (px - this.W / 2) / s; cam.y = y - (py - this.H / 2) / s; this.bound(); }
};
onTile = i => View.touch(i);

// ---- chunk painting ----
function chunk(cx, cy) {
  const key = cy * 100 + cx; let k = View.chunks.get(key); if (k && !View.dirty.has(key)) return k; if (k && View.budget <= 0) return k; View.budget--;
  if (!k) { k = document.createElement('canvas'); k.width = k.height = CH * TS; View.chunks.set(key, k); } View.dirty.delete(key);
  const c = k.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#120b12'; c.fillRect(0, 0, CH * TS, CH * TS);
  for (const pass of [paintFloor, paintWall]) for (let y = 0; y < CH; y++) for (let x = 0; x < CH; x++) { const X = cx * CH + x, Y = cy * CH + y; if (!inMap(X, Y)) continue; c.save(); c.translate(x * TS, y * TS); pass(c, X, Y, ix(X, Y)); c.restore(); }
  c.globalCompositeOperation = 'source-atop'; c.drawImage(View.noise, 0, 0); c.globalCompositeOperation = 'source-over'; return k;
}
const solidAt = (x, y) => !inMap(x, y) || isSolid(G.type[ix(x, y)]);
const roomAt = (x, y, r, f) => inMap(x, y) && G.room[ix(x, y)] === r && G.owner[ix(x, y)] === f;

function paintFloor(c, X, Y, i) {
  const t = G.type[i]; if (isSolid(t)) return; const h = hash(X, Y), h2 = hash(X + 77, Y + 5), f = G.owner[i], r = G.room[i], A = Art.bind(c), S = TS;
  if (t === T.WATER) { c.fillStyle = '#1c5563'; c.fillRect(0, 0, S, S); c.strokeStyle = 'rgba(150,235,230,.22)'; c.lineWidth = 2; c.beginPath(); c.arc(h * S, h2 * S, 10, .4, 2.4); c.stroke(); }
  else if (t === T.LAVA) { c.fillStyle = '#d8431f'; c.fillRect(0, 0, S, S); A.el(h * 30 + 9, h2 * 30 + 9, 15, 9, '#ff8a2e', h * 3); A.el(h2 * 30 + 9, h * 30 + 9, 8, 5, '#ffd15c', h * 3); A.el(h * 40, 40 - h2 * 20, 10, 6, '#7a2118', h2 * 3); }
  else if (!f || t !== T.FLOOR) { c.fillStyle = h < .5 ? '#5a4147' : '#543c43'; c.fillRect(0, 0, S, S); for (let n = 0; n < 4; n++) { const a = hash(X * 9 + n, Y * 7), b = hash(X * 5, Y * 11 + n); A.el(a * 42 + 3, b * 42 + 3, 2 + a * 3, 1.5 + b * 2, n % 2 ? '#6d5156' : '#432e36'); } }
  else { // laid stone in the owner's colour
    const base = { 1: ['#4d6467', '#475d61', '#54696a'], 2: ['#5b5478', '#554e70', '#625b80'], 3: ['#6b6a45', '#64633f', '#73714c'], 4: ['#94858a', '#8c7d83', '#9c8d92'] }[f], gap = { 1: '#2c3d42', 2: '#352f4c', 3: '#3f3e24', 4: '#5d4e55' }[f];
    c.fillStyle = gap; c.fillRect(0, 0, S, S); const hv = h > .72, slab = (x, y, w, hh, k) => { c.fillStyle = base[k % 3]; c.beginPath(); c.roundRect(x + 1.2, y + 1.2, w - 2.4, hh - 2.4, 4); c.fill(); c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(x + 4, y + 2, w - 9, 1.6); };
    if (hv) { slab(0, 0, S, S / 2, 1); slab(0, S / 2, S / 2, S / 2, 2); slab(S / 2, S / 2, S / 2, S / 2, 0); } else if (h > .4) { slab(0, 0, S / 2, S, 0); slab(S / 2, 0, S / 2, S, 1); } else slab(0, 0, S, S, h * 9 | 0);
    if (!r && h2 > .8) { const C = FACTIONS[f].col; A.poly([24, 14, 34, 24, 24, 34, 14, 24], C + '99'); A.poly([24, 19, 29, 24, 24, 29, 19, 24], gap); }
  }
  if (r) paintRoom(c, A, X, Y, i, r, f, h, h2);
  if (t !== T.WATER && t !== T.LAVA) { // contact shadow under walls
    if (solidAt(X, Y - 1)) { const g = c.createLinearGradient(0, 0, 0, 20); g.addColorStop(0, 'rgba(12,5,12,.62)'); g.addColorStop(1, 'rgba(12,5,12,0)'); c.fillStyle = g; c.fillRect(0, 0, S, 20); }
    if (solidAt(X - 1, Y)) { const g = c.createLinearGradient(0, 0, 11, 0); g.addColorStop(0, 'rgba(12,5,12,.45)'); g.addColorStop(1, 'rgba(12,5,12,0)'); c.fillStyle = g; c.fillRect(0, 0, 11, S); }
  } else { c.fillStyle = 'rgba(20,8,16,.4)'; if (inMap(X, Y - 1) && G.type[i - G.w] !== t) c.fillRect(0, 0, S, 7); }
}
function paintRoom(c, A, X, Y, i, r, f, h, h2) {
  const S = TS, up = roomAt(X, Y - 1, r, f), dn = roomAt(X, Y + 1, r, f), lf = roomAt(X - 1, Y, r, f), rt = roomAt(X + 1, Y, r, f), mid = up && dn && lf && rt;
  const mat = (col, edge) => { c.fillStyle = col; c.fillRect(0, 0, S, S); c.fillStyle = edge; if (!up) c.fillRect(0, 0, S, 4); if (!dn) c.fillRect(0, S - 4, S, 4); if (!lf) c.fillRect(0, 0, 4, S); if (!rt) c.fillRect(S - 4, 0, 4, S); };
  if (r === R.VAULT) { mat('#4c3a4d', '#c08a3a'); c.strokeStyle = 'rgba(255,205,120,.16)'; c.lineWidth = 2; c.strokeRect(8, 8, S - 16, S - 16); }
  if (r === R.NEST) { mat('#4a3b40', '#6e5647'); A.el(24, 27, 20, 16, '#2f2228'); for (let n = 0; n < 11; n++) { const a = n / 11 * 6.28 + h; A.turn(24 + Math.cos(a) * 16, 25 + Math.sin(a) * 12, a + 1.9, () => A.el(0, 0, 8, 2.6, n % 2 ? '#a8835a' : '#c7a06c')); } A.el(24, 26, 11, 7.5, ['#7c4a5c', '#4a6f78', '#7a7048'][h * 3 | 0]); A.el(22, 24, 7, 3.6, 'rgba(255,255,255,.12)'); }
  if (r === R.GARDEN) { mat('#33291f', '#6b5134'); for (let n = 0; n < 7; n++) A.el(hash(X * 3 + n, Y) * 40 + 4, hash(X, Y * 3 + n) * 40 + 4, 5, 3, n % 2 ? '#4c5a2e' : '#3f3324'); }
  if (r === R.PIT) { mat('#b08a5f', '#6e4a33'); for (let n = 0; n < 5; n++) A.curve(hash(X, n) * 40, hash(n, Y) * 44, 20, hash(X + n, Y) * 44, hash(X + n, 3) * 46, hash(Y + n, 9) * 44, 1.5, 'rgba(110,70,45,.4)'); if (mid && (X + Y) % 2 === 0) { A.el(24, 40, 13, 5, 'rgba(50,25,20,.4)'); A.line(24, 39, 24, 12, 5, '#6b4630'); A.line(12, 21, 36, 21, 5, '#7d5439'); A.el(24, 24, 9, 10, '#d8b27c'); A.el(24, 24, 5.5, 6, '#b7453f'); A.el(24, 24, 2.3, 2.5, '#ffe6bf'); A.el(24, 9, 6, 6, '#d8b27c'); } }
  if (r === R.LORE) { mat('#4a2f4f', '#a4784e'); A.turn(24, 24, 0, () => { c.strokeStyle = 'rgba(214,170,255,.2)'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 17, 0, 7); c.stroke(); }); if ((X * 2 + Y) % 3 === 0) { c.fillStyle = '#5b3a29'; c.fillRect(5, 4, 38, 32); c.fillStyle = '#7a5038'; c.fillRect(5, 4, 38, 4); for (const y of [9, 23]) { c.fillStyle = '#2b1a1c'; c.fillRect(8, y, 32, 11); let x = 9, n = 0; while (x < 36) { const w = 3 + hash(X * 7 + n, Y + y) * 4, hh = 7 + hash(Y * 3, n + y) * 3.6; c.fillStyle = ['#c9566c', '#5aa79b', '#d9a34a', '#8a78c9', '#e2d3b5'][hash(n, X + y) * 5 | 0]; c.fillRect(x, y + 11 - hh, w - .8, hh); x += w; n++; } } } }
  if (r === R.FORGE) { mat('#3f3436', '#8a5a3c'); if ((X + Y * 2) % 3 === 0) { A.el(24, 38, 16, 6, 'rgba(0,0,0,.35)'); A.poly([12, 36, 17, 26, 31, 26, 36, 36], '#5b5560'); A.poly([5, 14, 43, 14, 36, 26, 13, 26], '#8d8894'); A.poly([5, 14, 43, 14, 41, 18, 8, 18], '#c4c0ca'); } else if ((X + Y) % 2) { A.el(24, 25, 17, 14, '#241a1d'); A.el(24, 24, 13, 10, '#c43d1c'); A.el(22, 23, 8, 6, '#ff8a35'); A.el(25, 22, 3.5, 2.6, '#ffe28a'); } }
  if (r === R.POOL) { c.fillStyle = '#c9d3dc'; c.fillRect(0, 0, S, S); const a = up ? 0 : 7, b = lf ? 0 : 7; c.fillStyle = '#3f93b8'; c.fillRect(b, a, S - b - (rt ? 0 : 7), S - a - (dn ? 0 : 7)); c.fillStyle = 'rgba(15,40,80,.35)'; if (!up) c.fillRect(b, a, S - b - (rt ? 0 : 7), 6); A.el(h * 26 + 11, h2 * 26 + 11, 8, 3, 'rgba(205,250,255,.45)'); }
  if (r === R.COCOON) { mat('#43303f', '#b89aa9'); c.strokeStyle = 'rgba(255,235,245,.35)'; c.lineWidth = 1; for (let n = 0; n < 6; n++) { const a = n / 6 * 6.28 + h; c.beginPath(); c.moveTo(24, 24); c.lineTo(24 + Math.cos(a) * 24, 24 + Math.sin(a) * 24); c.stroke(); } for (const q of [8, 14, 20]) { c.beginPath(); for (let n = 0; n <= 6; n++) { const a = n / 6 * 6.28 + h; c[n ? 'lineTo' : 'moveTo'](24 + Math.cos(a) * q, 24 + Math.sin(a) * q); } c.stroke(); } }
}
function paintWall(c, X, Y, i) {
  const t = G.type[i]; if (!isSolid(t)) return; const S = TS, h = hash(X, Y), A = Art.bind(c), n = solidAt(X, Y - 1), s = solidAt(X, Y + 1), w = solidAt(X - 1, Y), e = solidAt(X + 1, Y), br = G.brace[i];
  const near = D4.map(([a, b]) => inMap(X + a, Y + b) ? G.owner[ix(X + a, Y + b)] : 0).find(Boolean) || 0;
  const top = t === T.BED ? '#2a2430' : br ? { 0: '#4a3b46', 1: '#3a4c50', 2: '#443d5e', 3: '#4e4c31', 4: '#75656c' }[near] : '#4b323a', lit = t === T.BED ? '#40374a' : br ? { 0: '#75606c', 1: '#6f9290', 2: '#8478ad', 3: '#97945a', 4: '#c3aeb3' }[near] : '#8a5f5a', face = t === T.BED ? '#1a151f' : br ? { 0: '#2e2229', 1: '#263539', 2: '#2c2741', 3: '#34321f', 4: '#54464c' }[near] : '#331f29';
  const fh = s ? 0 : 17, q = 11; // height of the front face, corner radius
  if (fh) { c.fillStyle = face; c.beginPath(); c.roundRect(0, 14, S, S - 14, [0, 0, e ? 0 : 5, w ? 0 : 5]); c.fill(); if (br) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(2, S - fh + 3, 21, 6); c.fillRect(26, S - fh + 3, 20, 6); c.fillRect(2, S - fh + 11, 10, 5); c.fillRect(15, S - fh + 11, 20, 5); } else for (let k = 0; k < 3; k++) A.el(8 + k * 15 + h * 6, S - 7 - hash(X + k, Y) * 4, 4, 3, 'rgba(255,200,180,.08)'); }
  c.fillStyle = top; c.beginPath(); c.roundRect(0, 0, S, S - fh, [n || w ? 0 : q, n || e ? 0 : q, s || e ? 0 : q, s || w ? 0 : q]); c.fill();
  c.save(); c.clip();
  if (t === T.BED) { for (let k = 0; k < 3; k++) { const x = hash(X * 3 + k, Y) * 40, y = hash(X, Y * 3 + k) * 40; A.poly([x, y, x + 15, y - 4, x + 20, y + 8, x + 6, y + 12], k % 2 ? '#332c3b' : '#231d29'); } }
  else if (br) { c.strokeStyle = 'rgba(0,0,0,.22)'; c.lineWidth = 2; c.strokeRect(-2, S / 2 - 1, S + 4, S); c.beginPath(); c.moveTo(X % 2 ? 16 : 32, 0); c.lineTo(X % 2 ? 16 : 32, S / 2); c.moveTo(X % 2 ? 34 : 14, S / 2); c.lineTo(X % 2 ? 34 : 14, S); c.stroke(); }
  else { for (let k = 0; k < 4; k++) { const x = hash(X * 5 + k, Y) * 44, y = hash(X, Y * 5 + k) * 44; A.el(x, y, 3 + h * 4, 2 + h * 2, k % 2 ? '#5b3f45' : '#3d2730', h * 3); } if (h > .8) A.curve(4, 12, 24, 30, 44, 18 + h * 10, 2, '#6d4a45'); }
  if (t === T.AMBER) { const k = .5 + .5 * G.amt[i] / 300; for (let m = 0; m < 6; m++) { const x = hash(X * 7 + m, Y) * 36 + 6, y = hash(X, Y * 7 + m) * (30 - fh * .4) + 6, r = (4 + hash(m, X + Y) * 6) * k; A.el(x + 1, y + 2, r, r * .85, '#6b2f14'); A.el(x, y, r, r * .85, '#e8871e'); A.el(x - r * .15, y - r * .2, r * .65, r * .5, '#ffc04a'); A.el(x - r * .3, y - r * .38, r * .22, r * .18, '#fff3c4'); } }
  if (t === T.GEODE) { A.el(24, 19, 21, 15, '#251a33'); for (let m = 0; m < 7; m++) { const a = m / 7 * 6.28 + h * 3, x = 24 + Math.cos(a) * 11, y = 19 + Math.sin(a) * 7, u = 5 + hash(m, X) * 4; A.poly([x - 4, y + 3, x, y - u, x + 4, y + 3, x, y + 6], '#37b6c9'); A.poly([x - 4, y + 3, x, y - u, x, y + 6], '#a9f6f2'); } }
  c.restore();
  c.strokeStyle = lit; c.lineWidth = 3; c.lineCap = 'round'; const L = (x0, y0, x1, y1) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }; // lit rim where the wall meets open air
  if (!n) L(w ? 0 : q, 1.5, e ? S : S - q, 1.5); if (!s) L(w ? 0 : q, S - fh - 1.5, e ? S : S - q, S - fh - 1.5); if (!w) L(1.5, n ? 0 : q, 1.5, S - fh - (s ? 0 : q)); if (!e) L(S - 1.5, n ? 0 : q, S - 1.5, S - fh - (s ? 0 : q));
  const arc = (x, y, a) => { c.beginPath(); c.arc(x, y, q - 1.5, a, a + 1.57); c.stroke(); }; if (!n && !w) arc(q, q, 3.14); if (!n && !e) arc(S - q, q, 4.71); if (!s && !e) arc(S - q, S - fh - q, 0); if (!s && !w) arc(q, S - fh - q, 1.57);
  if (br && !s && near && (X * 3 + Y) % 5 === 0) { A.el(24, S - 7, 4, 5, FACTIONS[near].col); A.el(24, S - 8, 2, 2.6, '#fff'); } // wall lamp
}

// ---- frame ----
function render(now, dt) {
  const V = View, c = V.c, t = now / 1000; V.budget = 3; if (V.chunks.size < 4) V.budget = 60;
  const s0 = V.scale() * V.dpr, shake = FX.shake > 0 ? (FX.shake -= dt, FX.shake * 10) : 0;
  const ox = V.W / 2 * V.dpr - cam.x * s0 + (Math.random() - .5) * shake, oy = V.H / 2 * V.dpr - cam.y * s0 + (Math.random() - .5) * shake;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0d070d'; c.fillRect(0, 0, V.cv.width, V.cv.height);
  const [x0, y0] = V.toWorld(0, 0), [x1, y1] = V.toWorld(V.W, V.H), see = (x, y, p = 1) => x > x0 - p && x < x1 + p && y > y0 - p && y < y1 + p;
  for (let y = Math.max(0, y0 / CH | 0); y <= Math.min((G.h - 1) / CH | 0, y1 / CH | 0); y++) for (let x = Math.max(0, x0 / CH | 0); x <= Math.min((G.w - 1) / CH | 0, x1 / CH | 0); x++) { const k = chunk(x, y), a = Math.round(ox + x * CH * s0), b = Math.round(oy + y * CH * s0); c.drawImage(k, a, b, Math.round(ox + (x + 1) * CH * s0) - a, Math.round(oy + (y + 1) * CH * s0) - b); }
  c.setTransform(s0, 0, 0, s0, ox, oy); const A = Art.bind(c), L = []; // L: lights [x, y, radius, colour, strength]
  const X0 = Math.max(0, x0 | 0), X1 = Math.min(G.w - 1, x1 | 0), Y0 = Math.max(0, y0 | 0), Y1 = Math.min(G.h - 1, y1 | 0), F = G.fac[ME];
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { // living tile details
    const i = y * G.w + x; if (!G.seen[i]) { if (G.mark[i] & 2) markBox(c, x, y, t); continue; } const ty = G.type[i], r = G.room[i], h = hash(x, y);
    if (G.mark[i] & 2) markBox(c, x, y, t);
    if (ty === T.AMBER) { if (h > .45) L.push([x + .5, y + .5, 1.3, '#ffa63c', .5]); if (Math.sin(t * 1.4 + h * 40) > .985) twinkle(A, x + h * .8, y + .3, .12); }
    else if (ty === T.GEODE) L.push([x + .5, y + .5, 2, '#4fd6e8', .7]);
    else if (ty === T.LAVA) { if ((x + y) % 2) L.push([x + .5, y + .5, 2.6, '#ff5a26', .8]); const p = (t * .5 + h * 7) % 2; if (p < .5) A.el(x + h, y + .5, p * .22, p * .16, 'rgba(255,214,110,' + (1 - p * 2) + ')'); }
    else if (ty === T.WATER) { const p = (t * .3 + h) % 1; c.strokeStyle = `rgba(170,240,235,${.25 * (1 - p)})`; c.lineWidth = .03; c.beginPath(); c.ellipse(x + h, y + .5, p * .5, p * .28, 0, 0, 7); c.stroke(); if (h > .7) L.push([x + .5, y + .5, 1.6, '#3f9aa5', .4]); }
    else if (ty === T.PASSAGE) { passage(c, A, x, y, t); L.push([x + .5, y + .5, 3.4, '#58e0c4', .9]); }
    else if (ty === T.STAIR) { stair(A, x, y); L.push([x + .5, y + .5, 3.6, '#fff0c8', .9]); }
    if (G.brace[i] && (x * 3 + y) % 5 === 0 && inMap(x, y + 1) && G.owner[i + G.w]) L.push([x + .5, y + 1, 2.7, FACTIONS[G.owner[i + G.w]].col, .75]);
    if (r === R.GARDEN) { const n = Math.floor(G.food[i] + .3); for (let k = 0; k < 3; k++) if (k < n) shroom(A, x + .24 + k * .26, y + .42 + (k % 2) * .34 + hash(x + k, y) * .1, .8 + hash(k, x) * .4, k + (h * 3 | 0), t); if ((x + y) % 2) L.push([x + .5, y + .5, 1.8, '#e0a070', .45]); }
    if (r === R.VAULT) { const f = G.owner[i], v = G.fac[f]; if (v) { const list = rooms(f, R.VAULT), k = list.indexOf(i), fill = clamp((v.amber - k * 250) / 250, 0, 1); pile(A, x, y, fill); if (fill > .2) L.push([x + .5, y + .5, 1.5, '#ffb84a', .5]); } }
    if (r === R.POOL) { L.push([x + .5, y + .5, 1.7, '#7fd4ff', .6]); const p = (t * .4 + h * 3) % 1; c.strokeStyle = `rgba(225,252,255,${.5 * (1 - p)})`; c.lineWidth = .025; c.beginPath(); c.ellipse(x + .2 + h * .6, y + .5, p * .4, p * .22, 0, 0, 7); c.stroke(); }
    if (r === R.FORGE && (x + y) % 2 && (x + y * 2) % 3) { L.push([x + .5, y + .5, 2.2, '#ff7a35', .65 + Math.sin(t * 9 + h * 9) * .08]); if (Math.random() < .02) fxBurst(x + .5, y + .4, '#ffb347', 1, .8, -1.5, 1); }
    if (r === R.LORE && h > .6) { const p = t * .8 + h * 20; A.el(x + .5 + Math.sin(p) * .3, y + .3 + Math.cos(p * .7) * .2, .035, .035, '#e6c8ff'); L.push([x + .5, y + .5, 1.8, '#b98aff', .5]); }
    else if (G.owner[i] && !r && h > .86) L.push([x + .5, y + .5, 2.6, FACTIONS[G.owner[i]].col, .3]);
  }
  if (V.ghost) ghostTiles(c, V.ghost, t);
  // things that stand up, sorted by depth
  const D = []; for (const tr of G.traps) if (see(tr.x, tr.y) && G.seen[ix(tr.x, tr.y)]) D.push([tr.k === 'snare' ? tr.y - 1 : tr.y + .8, () => trap(c, A, tr, t, L)]);
  for (const f in G.cores) { const k = G.cores[f]; if (see(k.x, k.y, 3) && G.seen[ix(k.x, k.y)]) D.push([k.y + .9, () => wick(c, A, k, +f, t, L)]); }
  if (G.rally && see(G.rally.x, G.rally.y, 2)) D.push([G.rally.y + .6, () => banner(c, A, G.rally, t, L)]);
  for (const u of G.units) { if (u.held || !see(u.x, u.y) || (u.f !== ME && !G.vis[ix(u.x, u.y)])) continue; D.push([u.y, () => unit(c, A, u, t, L)]); }
  D.sort((a, b) => a[0] - b[0]); for (const d of D) d[1]();
  for (const s of FX.shots) if (onView(s.x, s.y)) { A.el(s.x, s.y, .1, .1, s.c); A.el(s.x, s.y, .05, .05, '#fff'); L.push([s.x, s.y, 1.4, s.c, .8]); }
  for (const p of FX.parts) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= .97; p.vy *= .97; c.globalAlpha = clamp(p.t / p.l, 0, 1); A.el(p.x, p.y, p.s, p.s, p.c); } c.globalAlpha = 1; FX.parts = FX.parts.filter(p => p.t > 0);
  if (V.low !== true) lights(c, L, s0, ox, oy);
  fog(c, dt);
  // above the dark: glow, beams, numbers
  c.setTransform(s0, 0, 0, s0, ox, oy); c.globalCompositeOperation = 'lighter';
  for (const [x, y, r, col, a] of L) if (a >= .75) { c.globalAlpha = .2 * a; c.drawImage(V.glow(col), x - r * .6, y - r * .6, r * 1.2, r * 1.2); }
  for (const b of FX.beams) { b.t -= dt; const a = clamp(b.t * 6, 0, 1); c.globalAlpha = a; c.strokeStyle = b.c; c.lineCap = 'round'; for (const w of b.big ? [.5, .2, .08] : [.18, .06]) { c.lineWidth = w; c.globalAlpha = a * (w > .15 ? .4 : 1); c.beginPath(); c.moveTo(b.x, b.y); if (b.big) for (let k = 1; k < 6; k++) c.lineTo(b.x + (hash(k, b.t * 50 | 0) - .5) * .9, b.y + (b.ty - b.y) * k / 6); c.lineTo(b.tx, b.ty); c.stroke(); } } FX.beams = FX.beams.filter(b => b.t > 0);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.textAlign = 'center';
  for (const e of FX.texts) { e.t -= dt; e.y -= dt * .6; c.globalAlpha = clamp(e.t * 2, 0, 1); c.font = '700 .34px "Alegreya Sans",sans-serif'; c.lineWidth = .09; c.strokeStyle = '#1a0d14'; c.lineJoin = 'round'; c.strokeText(e.s, e.x, e.y); c.fillStyle = e.c; c.fillText(e.s, e.x, e.y); } FX.texts = FX.texts.filter(e => e.t > 0); c.globalAlpha = 1;
  if (V.aim) { const [x, y, r, col] = V.aim; c.strokeStyle = col; c.lineWidth = .06; c.setLineDash([.25, .16]); c.lineDashOffset = -t; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.setLineDash([]); c.globalAlpha = .12; A.el(x, y, r, r, col); c.globalAlpha = 1; }
  if (V.carry) { const u = UID.get(V.carry.id); if (u) { const [x, y] = V.toWorld(V.carry.px, V.carry.py), ok = walkable(x, y, ME) && G.owner[ix(x, y)] === ME; c.globalAlpha = .8; c.strokeStyle = ok ? '#8ff0c8' : '#ff7a6b'; c.lineWidth = .05; c.beginPath(); c.ellipse(x, y, .45, .2, 0, 0, 7); c.stroke(); c.globalAlpha = 1; c.save(); c.translate(x, y - .35 + Math.sin(t * 6) * .04); c.scale(1.15, 1.15); Art.draw(c, u.k, { t, walk: 1, hit: 0 }); c.restore(); } }
  if (G.alarm && G.t - G.alarm.t < 2.5) { const [px, py] = V.toScreen(G.alarm.x, G.alarm.y); if (px < 0 || py < 0 || px > V.W || py > V.H) { c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); const a = Math.atan2(py - V.H / 2, px - V.W / 2), x = clamp(px, 34, V.W - 34), y = clamp(py, 90, V.H - 130); c.save(); c.translate(x, y); c.rotate(a); c.globalAlpha = .6 + Math.sin(t * 8) * .4; Art.bind(c).poly([18, 0, -8, -13, -2, 0, -8, 13], '#ff6a50'); c.restore(); c.globalAlpha = 1; } }
}
function markBox(c, x, y, t) { c.fillStyle = `rgba(255,196,120,${.2 + Math.sin(t * 3 + x + y) * .05})`; c.fillRect(x, y, 1, 1); c.strokeStyle = '#ffcf8a'; c.lineWidth = .05; c.beginPath(); for (const [a, b, d, e] of [[.1, .1, 1, 1], [.9, .1, -1, 1], [.1, .9, 1, -1], [.9, .9, -1, -1]]) { c.moveTo(x + a + d * .2, y + b); c.lineTo(x + a, y + b); c.lineTo(x + a, y + b + e * .2); } c.stroke(); }
function ghostTiles(c, g, t) { for (const i of g.tiles) { const x = i % G.w, y = i / G.w | 0, ok = g.ok(i); c.fillStyle = ok ? g.col + '66' : 'rgba(255,90,80,.16)'; c.fillRect(x + .03, y + .03, .94, .94); if (ok) { c.strokeStyle = g.col; c.lineWidth = .04; c.strokeRect(x + .05, y + .05, .9, .9); } } }
function twinkle(A, x, y, s) { A.poly([x, y - s, x + s * .2, y - s * .2, x + s, y, x + s * .2, y + s * .2, x, y + s, x - s * .2, y + s * .2, x - s, y, x - s * .2, y - s * .2], '#fff6d0'); }
function shroom(A, x, y, s, k, t) { const b = Math.sin(t * 1.5 + x * 5) * .01, C = [['#e8704f', '#ffb08a'], ['#d9a13f', '#ffe08a'], ['#c65a86', '#ffa8c4']][k % 3]; A.el(x, y + .02, .1 * s, .035 * s, 'rgba(0,0,0,.35)'); A.line(x, y, x + b, y - .16 * s, .07 * s, '#f0dfc2'); A.path(C[0], c => { c.moveTo(x - .14 * s + b, y - .14 * s); c.quadraticCurveTo(x + b, y - .38 * s, x + .14 * s + b, y - .14 * s); c.closePath(); }); A.el(x - .03 * s + b, y - .21 * s, .035 * s, .022 * s, C[1]); }
function pile(A, x, y, f) { if (f <= 0) return; const n = Math.ceil(f * 11); A.el(x + .5, y + .72, .12 + f * .32, .05 + f * .12, 'rgba(30,10,10,.4)'); for (let k = 0; k < n; k++) { const q = hash(x * 13 + k, y), w = hash(y * 13, x + k), r = .07 + q * .05, px = x + .5 + (q - .5) * .7 * (1 - k / 16), py = y + .74 - k * .035 - w * .06; A.el(px, py + .015, r, r * .85, '#8a4310'); A.el(px, py, r * .94, r * .8, '#f09a26'); A.el(px - r * .25, py - r * .3, r * .4, r * .28, '#ffe08a'); } }
function passage(c, A, x, y, t) { A.el(x + .5, y + .55, .72, .56, '#241a2a'); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; A.turn(x + .5 + Math.cos(a) * .66, y + .52 + Math.sin(a) * .5, a, () => A.el(0, 0, .13, .1, k % 2 ? '#6d5a66' : '#89747c')); } A.el(x + .5, y + .54, .5, .37, '#0e2f33'); c.lineCap = 'round'; for (let k = 0; k < 4; k++) { c.strokeStyle = ['#45c9ae', '#7ff0d6', '#2b8f86', '#c8fff0'][k]; c.lineWidth = .045; c.beginPath(); for (let q = 0; q <= 10; q++) { const a = t * -1.2 + k * 1.57 + q * .22, r = .44 - q * .037; c[q ? 'lineTo' : 'moveTo'](x + .5 + Math.cos(a) * r, y + .54 + Math.sin(a) * r * .74); } c.stroke(); } }
function stair(A, x, y) { A.el(x + .5, y + .5, .8, .66, '#3a2c33'); for (let k = 0; k < 5; k++) { A.poly([x + .02 + k * .05, y + .92 - k * .2, x + .98 - k * .05, y + .92 - k * .2, x + .93 - k * .05, y + .76 - k * .2, x + .07 + k * .05, y + .76 - k * .2], ['#8d7a78', '#a8938c', '#c4aea0', '#dfcab4', '#fff0cf'][k]); } }
function wick(c, A, k, f, t, L) {
  const x = k.x + .5, y = k.y + .5, C = FACTIONS[f], b = Math.sin(t * 7) * .04 + Math.sin(t * 11.3) * .03, life = k.alive ? .55 + .45 * k.hp / k.mhp : 0;
  A.el(x, y + .5, 1.25, .62, 'rgba(10,4,10,.45)'); for (let n = 0; n < 8; n++) { const a = n / 8 * 6.28; A.el(x + Math.cos(a) * 1.15, y + .32 + Math.sin(a) * .62, .17, .13, '#2c2430'); A.el(x + Math.cos(a) * 1.15, y + .28 + Math.sin(a) * .62, .14, .1, k.alive ? C.col : '#57505a'); }
  A.path('#51424e', c => { c.moveTo(x - .85, y - .1); c.quadraticCurveTo(x - .7, y + .68, x - .28, y + .72); c.lineTo(x + .28, y + .72); c.quadraticCurveTo(x + .7, y + .68, x + .85, y - .1); }); A.path('#7b6673', c => { c.moveTo(x - .8, y - .08); c.quadraticCurveTo(x - .66, y + .6, x - .3, y + .68); c.quadraticCurveTo(x - .5, y + .3, x - .5, y - .05); }); A.el(x, y - .1, .87, .33, '#9a8390'); A.el(x, y - .1, .7, .24, '#2a1520'); if (!k.alive) { A.el(x, y - .1, .5, .15, '#4a404a'); return; } A.el(x, y - .08, .6, .19, C.flame[2]);
  const fl = (w, h, col, o) => A.path(col, c => { const s = Math.sin(t * 5 + o) * .1; c.moveTo(x - w, y - .1); c.bezierCurveTo(x - w * 1.15, y - h * .5, x - w * .2 + s, y - h * .55, x + s + b, y - h); c.bezierCurveTo(x + w * .3 + s, y - h * .6, x + w * 1.2, y - h * .45, x + w, y - .1); c.quadraticCurveTo(x, y + .12, x - w, y - .1); });
  fl(.52, (1.75 + b) * life + .2, C.flame[2], 0); fl(.38, (1.3 + b) * life + .15, C.flame[1], 1.4); fl(.22, (.85 + b) * life + .1, C.flame[0], 2.7); A.el(x - .09, y - .28, .035, .06, '#3a1220'); A.el(x + .11, y - .28, .035, .06, '#3a1220'); // the wick has eyes
  if (Math.random() < .12) fxBurst(x + (Math.random() - .5) * .5, y - 1, C.flame[1], 1, .4, -1.6, 1.3);
  L.push([x, y - .3, 9.5 + b * 4, C.flame[1], 1], [x, y - .3, 4, C.flame[0], .7]); if (k.hit > 0) L.push([x, y, 6, '#ff3020', 1]);
  if (k.hp < k.mhp) bar(c, x, y - 2.1, 1.7, k.hp / k.mhp, C.col);
}
function banner(c, A, b, t, L) { const x = b.x + .5, y = b.y + .8; A.el(x, y, .3, .1, 'rgba(0,0,0,.4)'); A.line(x, y, x, y - 1.7, .08, '#c9a064'); const w = Math.sin(t * 4) * .08; A.path('#ff5c43', c => { c.moveTo(x, y - 1.65); c.quadraticCurveTo(x + .5, y - 1.8 + w, x + 1, y - 1.55 + w); c.lineTo(x + .78, y - 1.25 + w); c.lineTo(x + 1, y - .95 + w); c.quadraticCurveTo(x + .5, y - 1.15 - w, x, y - .95); }); A.el(x + .4, y - 1.3 + w * .3, .14, .16, '#ffe3b0'); A.el(x, y - 1.75, .08, .08, '#ffe3b0'); L.push([x, y - 1, 3, '#ff8a5c', .8]); }
function trap(c, A, k, t, L) { const x = k.x + .5, y = k.y + .5, C = FACTIONS[k.f].col, lit = k.a > 0;
  if (k.k === 'snare') { A.el(x, y, .4, .3, '#2a1c26'); for (let n = 0; n < 9; n++) { const a = n / 9 * 6.28, r = .28, h = lit ? .42 : .17; A.poly([x + Math.cos(a) * r - .05, y + Math.sin(a) * r * .7, x + Math.cos(a) * r * .7, y + Math.sin(a) * r * .7 - h, x + Math.cos(a) * r + .05, y + Math.sin(a) * r * .7], n % 2 ? '#d8c39a' : '#a98c66'); } A.el(x, y, .07, .05, C); }
  if (k.k === 'vent') { A.el(x, y + .04, .42, .32, '#2a1c20'); A.el(x, y, .38, .28, '#6b4a42'); A.el(x, y, .26, .18, lit ? '#ffe08a' : '#e0521f'); for (const n of [-.14, 0, .14]) A.line(x + n, y - .16, x + n, y + .16, .045, '#33211f'); A.el(x + .3, y + .16, .05, .04, C); L.push([x, y, lit ? 4 : 1.3, '#ff7a35', lit ? 1 : .5]); }
  if (k.k === 'prism') { const b = Math.sin(t * 2 + x) * .05; A.el(x, y + .3, .34, .15, 'rgba(0,0,0,.4)'); A.poly([x - .3, y + .3, x - .16, y, x + .16, y, x + .3, y + .3], '#5a4a58'); A.poly([x - .16, y, x + .16, y, x + .1, y + .3, x - .1, y + .3], '#7d6a78'); A.poly([x, y - .95 + b, x + .2, y - .5 + b, x, y - .1 + b, x - .2, y - .5 + b], C); A.poly([x, y - .95 + b, x - .2, y - .5 + b, x - .03, y - .45 + b], '#ffffffcc'); L.push([x, y - .4, lit ? 3.4 : 2.2, C, .85]); }
  if (k.k === 'gate') { const v = solidAt(k.x, k.y - 1) && solidAt(k.x, k.y + 1); if (v) { A.poly([x - .16, y - .62, x + .16, y - .62, x + .16, y + .5, x - .16, y + .5], '#54464f'); A.poly([x - .16, y - .62, x + .16, y - .62, x + .16, y - .5, x - .16, y - .5], '#a8959c'); for (const q of [-.3, .02, .32]) A.line(x - .16, y + q, x + .16, y + q, .05, C); } else { A.poly([x - .5, y - .5, x + .5, y - .5, x + .5, y + .42, x - .5, y + .42], '#54464f'); A.poly([x - .5, y - .5, x + .5, y - .5, x + .5, y - .36, x - .5, y - .36], '#a8959c'); for (const q of [-.25, 0, .25]) A.line(x + q, y - .3, x + q, y + .36, .05, '#3a2e37'); A.poly([x, y - .22, x + .16, y + .02, x, y + .26, x - .16, y + .02], C); } }
  if (k.hp < k.mhp) bar(c, x, y - .75, .8, k.hp / k.mhp, C); }
function bar(c, x, y, w, f, col) { c.fillStyle = '#1a0d14'; c.fillRect(x - w / 2 - .03, y - .03, w + .06, .15); c.fillStyle = f < .3 ? '#ff5a48' : col; c.fillRect(x - w / 2, y, w * clamp(f, 0, 1), .09); }
function unit(c, A, u, t, L) {
  const K = KINDS[u.k], z = K.size; if (u.carried) { const d = UID.get(u.carried); if (d) { u.x = d.x - d.face * .3; u.y = d.y + .02; } }
  if (u.st === 'cocoon') { const p = 1 - u.cocoonT / 45, w = Math.sin(t * (2 + p * 8)) * .03 * p; A.el(u.x, u.y + .2, .3, .1, 'rgba(0,0,0,.4)'); A.turn(u.x, u.y - .15, w * 3, () => { A.el(0, 0, .27, .4, '#d9c4cf'); A.el(-.05, -.04, .18, .32, '#f7e8ee'); for (const q of [-.22, -.06, .1, .24]) A.curve(-.24, q, 0, q + .1, .24, q - .02, .025, '#b497a6'); }); L.push([u.x, u.y, 1.2 + p, '#ffc4dc', .4 + p * .4]); return; }
  const C = FACTIONS[u.f]; if (u.veil > 0) c.globalAlpha = .38;
  A.el(u.x, u.y + .02, .3 * z, .11 * z, 'rgba(8,3,8,.45)'); c.strokeStyle = C.col; c.lineWidth = V_sel(u) ? .07 : .035; c.beginPath(); c.ellipse(u.x, u.y + .02, (V_sel(u) ? .46 : .32) * z, (V_sel(u) ? .19 : .13) * z, 0, 0, 7); c.stroke();
  const walk = u.anim === 'walk', a = { t: t + u.id * .7, walk: walk ? 1 : 0, hit: u.swing > 0 ? Math.sin(u.swing / .3 * 3.14) : 0 };
  c.save(); c.translate(u.x, u.y - (walk ? Math.abs(Math.sin(a.t * 11)) * .05 : 0)); if (u.st === 'down') { c.rotate(-1.4 * u.face); c.globalAlpha *= clamp(u.downT / 5, .2, 1); } else if (u.st === 'sleep' && !u.path) c.translate(0, .12); c.scale(u.face * z, z * (u.st === 'sleep' && !u.path ? .72 : 1 + Math.sin(a.t * 2.5) * .015)); if (u.hurt > 0) c.filter = 'brightness(1.9)'; Art.draw(c, u.k, a); c.restore(); if (u.hurt > 0) c.filter = 'none'; c.globalAlpha = 1;
  if (u.load) A.el(u.x - .2 * u.face, u.y - .45, .11, .1, '#ffb636'); if (u.st === 'down') return;
  const top = u.y - z * 1.02; if (u.st === 'sleep' && !u.path) { const p = t * .6 % 1; c.globalAlpha = 1 - p; c.fillStyle = '#dcd3ff'; c.font = '700 .3px "Alegreya Sans",sans-serif'; c.textAlign = 'center'; c.fillText('z', u.x + .25 + p * .15, top + .2 - p * .4); c.globalAlpha = 1; }
  if (u.hp < u.mhp - 1 || V_sel(u)) bar(c, u.x, top - .1, .7 * z, u.hp / u.mhp, C.col); if (u.haste > 0) L.push([u.x, u.y, 1.6, '#ff7a4c', .8]);
  if (u.f === ME && u.k !== 'delver' && (u.mood < 30 || u.hunger > 90)) { A.el(u.x + .3, top, .13, .13, '#ff5c43'); A.line(u.x + .3, top - .06, u.x + .3, top + .01, .04, '#fff'); A.el(u.x + .3, top + .07, .022, .022, '#fff'); }
  L.push([u.x, u.y - .3, u.f === SURFACE ? 2.6 : u.k === 'delver' ? 1.8 : 1.9, u.f === SURFACE ? '#ffe2a8' : u.k === 'delver' ? '#ffd9a0' : C.col, .55]);
}
const V_sel = u => View.sel === u.id;
function lights(c, L, s, ox, oy) { const V = View, l = V.lc, k = 1 / (4 * V.dpr); l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.fillStyle = '#6b5876'; l.fillRect(0, 0, V.light.width, V.light.height); l.setTransform(s * k, 0, 0, s * k, ox * k, oy * k); l.globalCompositeOperation = 'lighter'; for (const [x, y, r, col, a] of L) { l.globalAlpha = Math.min(1, a * .85); l.drawImage(V.glow(col), x - r, y - r, r * 2, r * 2); } l.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'multiply'; c.imageSmoothingEnabled = true; c.drawImage(V.light, 0, 0, V.light.width * 4 * V.dpr, V.light.height * 4 * V.dpr); c.globalCompositeOperation = 'source-over'; c.setTransform(s, 0, 0, s, ox, oy); }
function fog(c, dt) { const V = View, w = G.w + 2, h = G.h + 2; if (V.fog.width !== w || V.fog.height !== h) { V.fog.width = w; V.fog.height = h; V.fa = new Float32Array(w * h).fill(1); V.fi = V.fc.createImageData(w, h); V.fogT = 0; } if ((V.fogT -= dt) <= 0) { V.fogT = .05; const d = V.fi.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, inn = x && y && x < w - 1 && y < h - 1, j = inn ? (y - 1) * G.w + x - 1 : 0, want = !inn ? 1 : G.vis[j] ? 0 : G.seen[j] ? .5 : .97; V.fa[i] += (want - V.fa[i]) * .2; d[i * 4] = 16; d[i * 4 + 1] = 8; d[i * 4 + 2] = 17; d[i * 4 + 3] = V.fa[i] * 255; } V.fc.putImageData(V.fi, 0, 0); } c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(V.fog, -1, -1, w, h); }

// ---- small pictures for buttons, made with the same art ----
const Pic = {
  make(size, fn) { const k = document.createElement('canvas'); k.width = k.height = size * 2; const c = k.getContext('2d'); c.scale(size * 2, size * 2); fn(c, Art.bind(c)); return k; },
  unit(k, s = 44) { return this.make(s, (c, A) => { const z = k === 'lanternjaw' || k === 'captain' ? .78 : k === 'cindermoth' ? .9 : .92; A.el(.5, .9, .3, .07, 'rgba(0,0,0,.35)'); c.translate({ pikeward: .34, shellback: .46 }[k] || .48, .92); if (k === 'shellback') c.scale(.88, .88); c.scale(z, z); Art.draw(c, k, { t: .4, walk: 0, hit: 0 }); }); },
  room(r, s = 52) { return this.make(s, (c, A) => { const g = G; G = { w: 3, h: 3, type: new Uint8Array(9).fill(T.FLOOR), owner: new Uint8Array(9).fill(ME), room: new Uint8Array(9).fill(r) }; c.save(); c.beginPath(); c.roundRect(0, 0, 1, 1, .12); c.clip(); c.scale(1 / TS, 1 / TS); const i = { 4: [1, 1], 5: [0, 0], 6: [0, 0] }[r] || [1, 1]; G.w = 4; G.h = 4; G.type = new Uint8Array(16).fill(4); G.owner = new Uint8Array(16).fill(1); G.room = new Uint8Array(16).fill(r); const p = { 4: [1, 1], 5: [0, 0], 6: [0, 0] }[r] || i; paintRoom(c, Art.bind(c), p[0], p[1], p[1] * 4 + p[0], r, ME, .4, .5); c.restore(); if (r === R.VAULT) pile(Art.bind(c), 0, 0, 1); if (r === R.GARDEN) for (let k = 0; k < 3; k++) shroom(Art.bind(c), .26 + k * .25, .55 + (k % 2) * .25, 1.2, k, 0); if (r === R.COCOON) { A.el(.5, .5, .2, .3, '#d9c4cf'); A.el(.46, .47, .13, .23, '#f7e8ee'); } if (r === R.PIT) { G = g; } G = g; }); },
  trap(k, s = 52) { return this.make(s, (c, A) => { const g = G; G = { w: 3, h: 3, type: new Uint8Array(9).fill(T.FLOOR) }; c.translate(0, k === 'prism' ? .2 : .03); trap(c, A, { k, f: ME, x: 0, y: 0, hp: 1, mhp: 1, a: 0 }, 0, []); G = g; }); },
  power(k, s = 52) { return this.make(s, (c, A) => { const P = { 
    spark: () => { A.poly([.58, .06, .24, .56, .46, .56, .38, .94, .76, .4, .53, .4, .7, .06], '#ffd76a'); A.poly([.58, .06, .24, .56, .4, .52], '#fff3c4'); },
    hatch: () => { A.el(.5, .56, .3, .36, '#e8d3b8'); A.el(.43, .46, .14, .2, '#fff3df'); A.poly([.2, .52, .32, .44, .42, .56, .54, .44, .66, .56, .8, .48, .8, .56, .66, .64, .54, .52, .42, .64, .32, .52], '#6a4c61'); },
    rally: () => { c.translate(.28, .92); c.scale(.52, .52); banner(c, A, { x: -.5, y: -.8 }, 0, []); },
    mend: () => { A.path('#7fdc93', c => { c.moveTo(.5, .9); c.bezierCurveTo(-.05, .55, .1, .1, .5, .32); c.bezierCurveTo(.9, .1, 1.05, .55, .5, .9); }); A.el(.32, .4, .08, .1, '#d4ffd9', .6); },
    farsight: () => { A.path('#f5e8d0', c => { c.moveTo(.06, .5); c.quadraticCurveTo(.5, .05, .94, .5); c.quadraticCurveTo(.5, .95, .06, .5); }); A.el(.5, .5, .2, .2, '#45c9ae'); A.el(.5, .5, .1, .1, '#1a0f16'); A.el(.56, .43, .045, .045, '#fff'); },
    frenzy: () => { for (const [x, col] of [[.12, '#c2402c'], [.32, '#ff7a4c'], [.52, '#ffc27a']]) A.poly([x, .18, x + .3, .5, x, .82, x + .14, .82, x + .44, .5, x + .14, .18], col); },
    veil: () => { A.path('#6f58b5', c => { c.moveTo(.5, .08); c.quadraticCurveTo(.9, .2, .84, .9); c.lineTo(.68, .78); c.lineTo(.5, .92); c.lineTo(.32, .78); c.lineTo(.16, .9); c.quadraticCurveTo(.1, .2, .5, .08); }); A.path('#2a1d44', c => { c.ellipse(.5, .44, .2, .2, 0, 0, 7); }); A.el(.42, .44, .045, .055, '#e6dcff'); A.el(.58, .44, .045, .055, '#e6dcff'); },
    cavein: () => { A.poly([.04, .06, .96, .06, .84, .26, .6, .2, .46, .34, .26, .22], '#7a5550'); A.poly([.3, .5, .48, .42, .56, .6, .4, .7], '#a87a6b'); A.poly([.62, .42, .78, .46, .74, .62, .6, .58], '#8d6652'); A.poly([.1, .94, .24, .74, .5, .84, .74, .72, .92, .94], '#b98c78'); } }; P[k](); }); },
  tool(k, s = 30) { return this.make(s, (c, A) => ({ 
    hand: () => { A.path('#f3dcc0', c => { c.moveTo(.3, .92); c.quadraticCurveTo(.1, .66, .12, .5); c.quadraticCurveTo(.2, .42, .3, .58); c.lineTo(.3, .2); c.quadraticCurveTo(.36, .1, .43, .2); c.lineTo(.44, .1); c.quadraticCurveTo(.52, .02, .58, .12); c.lineTo(.59, .18); c.quadraticCurveTo(.67, .1, .73, .22); c.lineTo(.74, .3); c.quadraticCurveTo(.84, .24, .87, .36); c.quadraticCurveTo(.92, .74, .74, .92); }); for (const x of [.44, .59, .74]) A.line(x, .3, x, .48, .025, '#a37b63'); },
    dig: () => { A.line(.2, .9, .66, .32, .1, '#a87546'); A.path('#dfe5e6', c => { c.moveTo(.3, .12); c.quadraticCurveTo(.78, .04, .94, .62); c.quadraticCurveTo(.7, .3, .3, .12); }); A.curve(.34, .13, .72, .16, .88, .48, .03, '#fff'); },
    rooms: () => { A.path('#c79a6a', c => { c.moveTo(.1, .92); c.lineTo(.1, .46); c.quadraticCurveTo(.5, -.1, .9, .46); c.lineTo(.9, .92); }); A.path('#3a2230', c => { c.moveTo(.27, .92); c.lineTo(.27, .54); c.quadraticCurveTo(.5, .18, .73, .54); c.lineTo(.73, .92); }); A.el(.5, .66, .1, .13, '#ffc46b'); },
    powers: () => { A.path('#ff5c43', c => { c.moveTo(.5, .04); c.bezierCurveTo(.56, .34, .9, .4, .82, .7); c.bezierCurveTo(.76, .96, .26, .98, .18, .7); c.bezierCurveTo(.12, .46, .4, .38, .5, .04); }); A.path('#ffc27a', c => { c.moveTo(.5, .42); c.bezierCurveTo(.56, .58, .7, .62, .66, .78); c.bezierCurveTo(.6, .94, .4, .94, .34, .78); c.bezierCurveTo(.3, .64, .46, .58, .5, .42); }); },
    traps: () => { A.path('#8d9aa2', c => { c.moveTo(.5, .06); c.lineTo(.88, .2); c.quadraticCurveTo(.9, .74, .5, .95); c.quadraticCurveTo(.1, .74, .12, .2); }); A.path('#c5d0d4', c => { c.moveTo(.5, .06); c.lineTo(.12, .2); c.quadraticCurveTo(.1, .74, .5, .95); }); A.poly([.5, .28, .66, .5, .5, .72, .34, .5], '#45c9ae'); },
    sell: () => { A.path('#8b5f52', c => { c.roundRect(.2, .32, .6, .6, .08); }); A.line(.12, .26, .88, .26, .1, '#c98f77'); A.line(.4, .14, .6, .14, .09, '#c98f77'); for (const x of [.36, .5, .64]) A.line(x, .46, x, .78, .05, '#e8bca6'); },
    lore: () => { A.poly([.06, .2, .48, .3, .48, .88, .06, .76], '#f0dfc0'); A.poly([.94, .2, .52, .3, .52, .88, .94, .76], '#d8c3a0'); for (const y of [.4, .52, .64]) { A.line(.15, y, .4, y + .06, .03, '#9a7a6a'); A.line(.6, y + .06, .85, y, .03, '#8a6a5a'); } },
    folk: () => { c.translate(.46, .98); c.scale(.98, .98); Art.draw(c, 'sporeling', { t: 0, walk: 0, hit: 0 }); },
    amber: () => { A.el(.5, .56, .36, .34, '#b85c12'); A.el(.48, .5, .34, .31, '#f09a26'); A.el(.38, .38, .13, .09, '#ffe9a8', -.5); A.line(.52, .52, .6, .66, .05, '#8a4310'); A.line(.5, .62, .66, .56, .03, '#8a4310'); },
    parts: () => { for (let n = 0; n < 8; n++) A.turn(.5, .5, n * .785, () => A.poly([.28, -.09, .46, -.06, .46, .06, .28, .09], '#c98a5a')); A.el(.5, .5, .33, .33, '#c98a5a'); A.el(.5, .5, .15, .15, '#3a2230'); },
    food: () => { c.translate(.5, .95); c.scale(2.7, 2.5); shroom(A, 0, 0, 1, 0, 0); },
    nest: () => { A.el(.5, .6, .44, .28, '#a8835a'); A.el(.5, .54, .34, .17, '#3a2630'); A.el(.4, .48, .1, .13, '#f3e4cb'); A.el(.59, .48, .1, .13, '#bfe3d8'); },
    raid: () => { A.line(.16, .88, .8, .2, .08, '#e8e2dc'); A.line(.84, .88, .2, .2, .08, '#c9c0ba'); A.line(.14, .66, .36, .86, .08, '#d98a4a'); A.line(.86, .66, .64, .86, .08, '#d98a4a'); } })[k]()); }
};
