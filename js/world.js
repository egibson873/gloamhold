'use strict';
/* World state, map generation, path finding, visibility and saving.
   G is plain data (typed arrays aside), so it can be saved as JSON. Units refer to each other by id. */
let G = null;
const FX = { parts: [], shots: [], texts: [], beams: [], sounds: [] }; // purely visual, never saved
const ROOMT = {}; // ROOMT[faction][room] = [tile indexes], rebuilt when dirty
let roomsDirty = true, UID = new Map(), RES = new Map();
let onTile = () => {}; // renderer hook: tile changed
let onNews = () => {}; // ui hook: (text, kind, x, y)

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hyp = (x, y) => Math.sqrt(x * x + y * y);
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const pick = a => a[Math.random() * a.length | 0];
const ix = (x, y) => (y | 0) * G.w + (x | 0);
const inMap = (x, y) => x >= 0 && y >= 0 && x < G.w && y < G.h;
const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const D8 = [...D4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

function newGame(cfg) {
  const n = cfg.w * cfg.h, r = rng(cfg.seed);
  G = {
    v: 1, cfg, w: cfg.w, h: cfg.h, t: 0, nid: 1,
    type: new Uint8Array(n).fill(T.EARTH), owner: new Uint8Array(n), room: new Uint8Array(n), hp: new Float32Array(n), amt: new Float32Array(n),
    mark: new Uint8Array(n), brace: new Uint8Array(n), seen: new Uint8Array(n), vis: new Uint8Array(n), food: new Float32Array(n),
    units: [], cores: {}, traps: [], fac: {}, reveal: [], rally: null,
    raid: { on: cfg.raidsOn !== false, power: cfg.raidPower || 1, timer: cfg.raid.first, n: 0, won: 0, live: false, queue: [], warned: false },
    lore: { known: [...cfg.known], cur: null, pts: 0, done: 0 },
    stat: { dug: 0, earned: 0, killed: 0, lost: 0, taken: [], boss: 0 }, pay: 240, arrive: 12, over: null
  };
  UID.clear(); RES.clear(); for (const k in FX) FX[k].length = 0;
  generate(cfg, r);
  roomsDirty = true; rebuildRooms(); updateVision();
}

const facNew = amber => ({ amber, glow: 100, parts: 0, alive: true, brain: 0, spawn: 20, assault: 200 });

function generate(cfg, r) {
  const { w, h } = cfg, at = p => [Math.round(p[0] * (w - 1)), Math.round(p[1] * (h - 1))];
  const blob = (cx, cy, size, type, only) => { // random-walk blob
    let x = cx, y = cy;
    for (let k = 0; k < size; k++) {
      if (x > 1 && y > 1 && x < w - 2 && y < h - 2 && (only === undefined || G.type[ix(x, y)] === only)) G.type[ix(x, y)] = type;
      const d = D4[r() * 4 | 0]; x = clamp(x + d[0], 2, w - 3); y = clamp(y + d[1], 2, h - 3);
    }
  };
  const area = w * h, spot = () => [3 + r() * (w - 6) | 0, 3 + r() * (h - 6) | 0];
  for (let i = 0; i < area / 170; i++) blob(...spot(), 16, T.BED);
  for (let i = 0; i < area / 700; i++) blob(...spot(), 26, T.WATER);
  for (let i = 0; i < area / 1100; i++) blob(...spot(), 18, T.LAVA);
  for (let i = 0; i < area / 420; i++) blob(...spot(), 22, T.FLOOR); // natural caves
  for (let i = 0; i < area / 130 * (cfg.veins || 1); i++) blob(...spot(), 9, T.AMBER, T.EARTH);
  for (let i = 0; i < area / 900; i++) blob(...spot(), 2, T.GEODE, T.EARTH);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 1 || y < 1 || x > w - 2 || y > h - 2 || ((x < 2 || y < 2 || x > w - 3 || y > h - 3) && r() < .5)) G.type[ix(x, y)] = T.BED;

  const clear = (cx, cy, rad, type) => { for (let y = cy - rad; y <= cy + rad; y++) for (let x = cx - rad; x <= cx + rad; x++) if (x > 0 && y > 0 && x < w - 1 && y < h - 1) G.type[ix(x, y)] = type; };
  const own = (x0, y0, x1, y1, f, room = 0) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x > 1 && y > 1 && x < w - 2 && y < h - 2) { const i = ix(x, y); G.type[i] = T.FLOOR; G.owner[i] = f; if (room) G.room[i] = room; } };
  const core = (f, x, y, hp) => { G.cores[f] = { x, y, hp, mhp: hp, alive: true, hit: 0, cd: 0 }; };

  // your hold
  const [mx, my] = at(cfg.me);
  clear(mx, my, 6, T.EARTH);
  own(mx - 2, my - 2, mx + 2, my + 2, ME); core(ME, mx, my, 1200);
  blob(mx + 5, my + 4, 9, T.AMBER, T.EARTH); blob(mx - 5, my - 4, 9, T.AMBER, T.EARTH);
  G.fac[ME] = facNew(cfg.amber);
  // rivals
  for (const v of cfg.rivals || []) {
    let [x, y] = at(v.at); x = clamp(x, 11, w - 12); y = clamp(y, 11, h - 12);
    clear(x, y, 10, T.EARTH);
    own(x - 2, y - 2, x + 2, y + 2, v.f); core(v.f, x, y, 700 + v.lv * 150);
    own(x - 9, y, x + 9, y, v.f); own(x, y - 9, x, y + 9, v.f);
    own(x - 9, y - 2, x - 5, y + 2, v.f, R.NEST); own(x + 5, y - 2, x + 9, y + 2, v.f, R.GARDEN);
    own(x - 2, y - 9, x + 2, y - 5, v.f, v.f === SURFACE ? R.FORGE : R.LORE); own(x - 2, y + 5, x + 2, y + 9, v.f, R.PIT);
    own(x + 5, y + 5, x + 8, y + 8, v.f, R.VAULT); own(x + 6, y + 3, x + 6, y + 4, v.f);
    for (let yy = y - 11; yy <= y + 11; yy++) for (let xx = x - 11; xx <= x + 11; xx++) if (inMap(xx, yy) && G.type[ix(xx, yy)] === T.EARTH && D8.some(d => inMap(xx + d[0], yy + d[1]) && G.owner[ix(xx + d[0], yy + d[1])] === v.f)) G.brace[ix(xx, yy)] = 1;
    G.fac[v.f] = Object.assign(facNew(1500 + v.lv * 500), { cap: v.cap, lv: v.lv, assault: cfg.raid.first + 120 + v.f * 40 });
    for (let i = 0; i < v.start; i++) spawn(rivalKind(v.f, r), v.f, x + r() * 4 - 1.5, y + 2.5, 1 + (r() * v.lv | 0));
    for (let i = 0; i < 2 && v.f !== SURFACE; i++) spawn('delver', v.f, x + 1.5, y + 1.5);
    if (v.lv >= 3) for (const [px, py] of [[x - 3, y], [x + 3, y], [x, y - 3], [x, y + 3]]) addTrap(v.f === SURFACE || r() < .5 ? 'prism' : 'snare', v.f, px, py);
  }
  for (const p of cfg.passages) { const [x, y] = at(p); clear(x, y, 1, T.FLOOR); G.type[ix(x, y)] = T.PASSAGE; }
  for (const p of cfg.stairs) { let [x, y] = at(p); x = clamp(x, 3, w - 4); y = clamp(y, 3, h - 4); clear(x, y, 1, T.FLOOR); G.type[ix(x, y)] = T.STAIR; }

  for (let i = 0; i < w * h; i++) { G.hp[i] = tileHp(i); if (G.type[i] === T.AMBER) G.amt[i] = 300; if (G.room[i] === R.GARDEN) G.food[i] = 2; }
  // everything important must be reachable by digging
  const need = [...cfg.passages, ...cfg.stairs, ...(cfg.rivals || []).map(v => v.at)].map(at);
  for (const [x, y] of need) if (!findPath(mx, my + 1, clamp(x, 3, w - 4), clamp(y, 3, h - 4), ME, true, true)) {
    let cx = mx, cy = my; while (cx !== x || cy !== y) { if (cx !== x && (cy === y || r() < .5)) cx += Math.sign(x - cx); else cy += Math.sign(y - cy); const i = ix(cx, cy); if (G.type[i] === T.BED || G.type[i] === T.LAVA || G.type[i] === T.GEODE) { G.type[i] = T.EARTH; G.hp[i] = 40; } }
  }
  for (let i = 0; i < (cfg.delvers || 4); i++) spawn('delver', ME, mx - 1.2 + i * .8, my + 2.4);
}
const rivalKind = (f, r = Math.random) => f === SURFACE ? ['pikeward', 'boltsman', 'torchhand', 'lampwarden'][r() * 4 | 0] : f === 2 ? ['sporeling', 'cindermoth', 'shellback', 'gloomsnail'][r() * 4 | 0] : ['shellback', 'lanternjaw', 'rustmite', 'cindermoth'][r() * 4 | 0];
const tileHp = i => G.type[i] === T.GEODE ? 110 : 40 * (G.brace[i] ? 2.5 : 1);

function setTile(i, type) { G.type[i] = type; G.hp[i] = tileHp(i); G.mark[i] = 0; onTile(i); }
function setOwner(i, f) { if (G.owner[i] !== f) { G.owner[i] = f; roomsDirty = true; onTile(i); } }
function setRoom(i, r) { G.room[i] = r; G.food[i] = 0; roomsDirty = true; onTile(i); }
function rebuildRooms() {
  roomsDirty = false;
  for (let f = 0; f <= 4; f++) ROOMT[f] = [[], [], [], [], [], [], [], [], []];
  for (let i = 0; i < G.room.length; i++) if (G.owner[i]) ROOMT[G.owner[i]][G.room[i]].push(i);
}
const rooms = (f, r) => ROOMT[f][r];
const amberCap = f => 2000 + rooms(f, R.VAULT).length * 250;
const glowCap = () => Math.min(400, 100 + owned(ME) * .5);
const owned = f => ROOMT[f].reduce((a, b) => a + b.length, 0);
function earn(f, n) { const F = G.fac[f]; F.amber = Math.min(Math.max(F.amber, amberCap(f)), F.amber + n); if (f === ME) G.stat.earned += n; }

function spawn(k, f, x, y, lv = 1) {
  const K = KINDS[k], u = { id: G.nid++, k, f, x, y, lv, xp: 0, hp: 1, mhp: 1, face: 1, st: 'idle', hunger: Math.random() * 30, tired: Math.random() * 30, mood: 80, cd: 0, think: Math.random() * .5, name: K.boss ? K.name : pick(NAMES) };
  setLevel(u, lv); u.hp = u.mhp; G.units.push(u); UID.set(u.id, u); return u;
}
function setLevel(u, lv) { const old = u.mhp; u.lv = lv; u.mhp = Math.round(KINDS[u.k].hp * (1 + .16 * (lv - 1))); u.hp = Math.min(u.mhp, u.hp + Math.max(0, u.mhp - old)); }
const dmgOf = u => KINDS[u.k].dmg * (1 + .14 * (u.lv - 1));
const xpFor = lv => 30 + lv * 30;
function giveXp(u, n) { u.xp += n; while (u.lv < 10 && u.xp >= xpFor(u.lv)) { u.xp -= xpFor(u.lv); setLevel(u, u.lv + 1); fxText(u.x, u.y - .9, 'Level ' + u.lv, '#ffe28a'); fxBurst(u.x, u.y - .3, '#ffe28a', 12, 2); if (u.f === ME) sfx('level', u.x, u.y); } }
const fighters = f => G.units.filter(u => u.f === f && u.k !== 'delver' && u.st !== 'down' && u.st !== 'cocoon');
function addTrap(k, f, x, y) { const t = { id: G.nid++, k, f, x: x | 0, y: y | 0, hp: TRAPS[k].hp, mhp: TRAPS[k].hp, cd: 0, a: 0 }; G.traps.push(t); return t; }
const trapAt = (x, y) => G.traps.find(t => t.x === (x | 0) && t.y === (y | 0));

// ---- visuals-only effects ----
const onView = (x, y) => inMap(x, y) && G.vis[ix(x, y)];
function fxBurst(x, y, col, n, sp = 1.5, grav = 0, life = .6) { if (!onView(x, y) || FX.parts.length > 500) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = sp * (.3 + Math.random() * .7); FX.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: grav, t: life * (.6 + Math.random() * .6), l: life, c: col, s: .04 + Math.random() * .06 }); } }
function fxText(x, y, s, c) { if (onView(x, y) && FX.texts.length < 60) FX.texts.push({ x, y, s, c, t: 1.3 }); }
function sfx(name, x, y) { if (x === undefined || onView(x, y)) FX.sounds.push([name, x, y]); }

// ---- path finding: A* over tiles, optionally tunnelling ----
const PF = { n: 0, stamp: 0 };
function findPath(sx, sy, gx, gy, f, dig = false, near = false) {
  const w = G.w, h = G.h, n = w * h;
  if (PF.n !== n) { PF.n = n; PF.g = new Float32Array(n); PF.from = new Int32Array(n); PF.seen = new Uint32Array(n); PF.done = new Uint32Array(n); PF.stamp = 0; }
  const s = ix(sx, sy), goal = ix(gx, gy); gx |= 0; gy |= 0; const st = ++PF.stamp, { g, from, seen, done } = PF;
  if (s === goal) return [];
  const gates = new Map(); for (const t of G.traps) if (t.k === 'gate' && t.f !== f) gates.set(t.y * w + t.x, 1);
  const cores = new Set(); for (const k in G.cores) { const c = G.cores[k]; if (c.alive) cores.add(c.y * w + c.x); }
  const cost = i => { const t = G.type[i]; if (cores.has(i)) return i === goal ? 1 : 0; if (t === T.LAVA || t === T.BED || t === T.GEODE) return 0; if (isSolid(t)) return dig ? (t === T.AMBER ? 9 : 6) * (G.brace[i] ? 2 : 1) : 0; return (t === T.WATER ? 2.4 : 1) + (gates.has(i) ? 10 : 0); };
  const H = [], F = []; // binary heap
  const push = (i, v) => { let c = H.length; H.push(i); F.push(v); while (c) { const p = c - 1 >> 1; if (F[p] <= v) break; H[c] = H[p]; F[c] = F[p]; c = p; } H[c] = i; F[c] = v; };
  const pop = () => { const r = H[0], li = H.pop(), lv = F.pop(), m = H.length; if (m) { let c = 0; for (;;) { let k = 2 * c + 1; if (k >= m) break; if (k + 1 < m && F[k + 1] < F[k]) k++; if (F[k] >= lv) break; H[c] = H[k]; F[c] = F[k]; c = k; } H[c] = li; F[c] = lv; } return r; };
  const est = (x, y) => { const a = Math.abs(x - gx), b = Math.abs(y - gy); return Math.max(a, b) + .41 * Math.min(a, b); };
  g[s] = 0; seen[s] = st; from[s] = -1; push(s, est(sx | 0, sy | 0));
  while (H.length) {
    const c = pop(); if (done[c] === st) continue; done[c] = st;
    const x = c % w, y = c / w | 0;
    if (c === goal || (near && Math.max(Math.abs(x - gx), Math.abs(y - gy)) <= 1 && !isSolid(G.type[c]))) { const p = []; let k = c; while (k !== s) { p.push(k); k = from[k]; } return p.reverse(); }
    for (let d = 0; d < 8; d++) {
      const nx = x + D8[d][0], ny = y + D8[d][1]; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const i = ny * w + nx; if (done[i] === st) continue;
      const k = cost(i); if (!k) continue;
      if (d > 3) { const a = y * w + nx, b = ny * w + x; if (k > 5 || !cost(a) || !cost(b) || isSolid(G.type[a]) || isSolid(G.type[b]) || gates.has(a) || gates.has(b)) continue; }
      const v = g[c] + k * (d > 3 ? 1.414 : 1);
      if (seen[i] !== st || v < g[i]) { g[i] = v; seen[i] = st; from[i] = c; push(i, v + est(nx, ny)); }
    }
  }
  return null;
}
function walkable(x, y, f) { if (!inMap(x, y)) return false; const i = ix(x, y), t = G.type[i]; if (isSolid(t) || t === T.LAVA) return false; for (const k in G.cores) { const c = G.cores[k]; if (c.alive && c.x === (x | 0) && c.y === (y | 0)) return false; } const g = trapAt(x, y); return !(g && g.k === 'gate' && g.f !== f); }
function sight(x0, y0, x1, y1, f) { // clear line between points
  const d = hyp(x1 - x0, y1 - y0), n = Math.ceil(d * 2.5);
  for (let i = 1; i < n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n, t = G.type[ix(x, y)]; if (isSolid(t)) return false; if (f && G.traps.length) { const g = trapAt(x, y); if (g && g.k === 'gate' && (g.x !== (x1 | 0) || g.y !== (y1 | 0))) return false; } }
  return true;
}

// ---- what you can see ----
function updateVision() {
  const { w, h, vis, seen } = G; vis.fill(0);
  const disc = (cx, cy, r) => { const r2 = r * r; for (let y = Math.max(0, cy - r | 0); y <= Math.min(h - 1, cy + r | 0); y++) for (let x = Math.max(0, cx - r | 0); x <= Math.min(w - 1, cx + r | 0); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) { const i = y * w + x; vis[i] = 1; if (!seen[i]) { seen[i] = 1; onTile(i, true); } } };
  for (let i = 0; i < G.owner.length; i++) if (G.owner[i] === ME) { const x = i % w, y = i / w | 0; if ((x + y) % 2 === 0 || !G.type[i]) disc(x, y, 3.5); }
  const c = G.cores[ME]; if (c) disc(c.x, c.y, 10);
  for (const u of G.units) if (u.f === ME && u.st !== 'down') disc(u.x | 0, u.y | 0, 5);
  for (const v of G.reveal) disc(v.x, v.y, v.r);
}

// ---- save and load ----
const ARR = ['type', 'owner', 'room', 'hp', 'amt', 'mark', 'brace', 'seen', 'food'];
function saveState() { const o = { ...G }; delete o.vis; for (const k of ARR) o[k] = Array.from(G[k], v => Math.round(v * 10) / 10); o.units = G.units.map(u => { const c = { ...u, x: +u.x.toFixed(2), y: +u.y.toFixed(2) }; delete c.path; delete c.job; delete c.held; if (!['down', 'cocoon'].includes(c.st)) c.st = 'idle'; return c; }); return o; }
function loadState(o) {
  G = { ...o }; const n = o.w * o.h;
  for (const k of ARR) G[k] = (k === 'hp' || k === 'amt' || k === 'food' ? Float32Array : Uint8Array).from(o[k]);
  G.vis = new Uint8Array(n); UID.clear(); RES.clear(); for (const k in FX) FX[k].length = 0;
  for (const u of G.units) { UID.set(u.id, u); if (u.carrying && !G.units.some(v => v.id === u.carrying)) u.carrying = 0; }
  roomsDirty = true; rebuildRooms(); updateVision();
}
