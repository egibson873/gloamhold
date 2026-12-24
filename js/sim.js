'use strict';
/* The simulation. step(dt) advances everything by a fixed tick. */

const hostile = (a, b) => a !== b;
let visT = 0, slowT = 0;

function step(dt) {
  if (!G || G.over) return;
  G.t += dt;
  if (roomsDirty) rebuildRooms();
  if ((visT -= dt) <= 0) { visT = .3; updateVision(); }
  for (const u of G.units) stepUnit(u, dt);
  if (G.units.some(u => u.gone)) { G.units = G.units.filter(u => { if (u.gone) UID.delete(u.id); return !u.gone; }); }
  stepTraps(dt); stepCores(dt); stepShots(dt);
  for (const v of G.reveal) v.t -= dt; G.reveal = G.reveal.filter(v => v.t > 0);
  const me = G.fac[ME]; me.glow = Math.max(me.glow, Math.min(glowCap(), me.glow + dt * (1.1 + owned(ME) * .004) * (knows('roots') ? 1.5 : 1)));
  if ((slowT -= dt) <= 0) { slowT = 1; everySecond(); }
}
const knows = k => G.lore.known.includes(k);

function everySecond() {
  // gardens grow; gloomsnails tending speed them up
  for (const f in G.fac) { const g = rooms(f, R.GARDEN), help = 1 + G.units.filter(u => u.f == f && u.k === 'gloomsnail' && u.st === 'work').length * .4; for (const i of g) G.food[i] = Math.min(3, G.food[i] + .02 * help); }
  stepArrivals(); stepPay(); stepRaids(); stepRivals(); checkGoals();
}

// ---- arrivals through passages ----
const housed = () => fighters(ME).length + G.units.filter(u => u.st === 'cocoon' && u.f === ME).length;
function stepArrivals() {
  if (--G.arrive > 0) return; G.arrive = 16;
  const doors = []; for (let i = 0; i < G.type.length; i++) if (G.type[i] === T.PASSAGE && G.owner[i] === ME) doors.push(i);
  if (!doors.length || housed() >= rooms(ME, R.NEST).length || housed() >= 45) return;
  const can = DEEP.filter(k => Object.entries(KINDS[k].need).every(([r, n]) => rooms(ME, r).length >= n)); if (!can.length) return;
  const w = can.map(k => 1 / (1 + G.units.filter(u => u.f === ME && u.k === k).length)); let r = Math.random() * w.reduce((a, b) => a + b); let k = can[0]; for (let i = 0; i < can.length; i++) if ((r -= w[i]) <= 0) { k = can[i]; break; }
  const i = pick(doors), u = spawn(k, ME, i % G.w + .5, (i / G.w | 0) + .5); fxBurst(u.x, u.y, '#7be8d0', 24, 2.5); sfx('arrive', u.x, u.y);
  onNews(`${u.name} the ${KINDS[k].name.toLowerCase()} has joined you`, 'good', u.x, u.y);
}
const wage = u => 8 + u.lv * 6;
function stepPay() {
  if (--G.pay > 0) return; G.pay = 240; const F = G.fac[ME]; let short = 0, sum = 0;
  for (const u of fighters(ME)) { const c = wage(u); if (F.amber >= c) { F.amber -= c; sum += c; u.mood = Math.min(100, u.mood + 15); } else { short++; u.mood -= 35; } }
  if (sum || short) onNews(short ? `${short} creatures went unpaid. Bring in more amber.` : `Payday: ${sum} amber shared out`, short ? 'bad' : 'info');
}

// ---- raids from the surface ----
function stepRaids() {
  const A = G.raid;
  if (A.queue.length && G.t % 1 < 2) { const s = A.queue.shift(); const u = spawn(s.k, SURFACE, s.x + .5, s.y + .5, s.lv); u.order = { t: 'assault', f: ME }; u.raid = 1; fxBurst(u.x, u.y, '#fff3c8', 14, 2); }
  if (A.live && !A.queue.length && !G.units.some(u => u.raid && u.st !== 'down' && u.st !== 'cocoon')) { A.live = false; A.won++; const gift = Math.round(100 + A.n * 60 * A.power); earn(ME, gift); onNews(`Raid repelled. You salvage ${gift} amber.`, 'good'); sfx('win'); }
  if (!A.on || A.live) return;
  A.timer--; if (A.timer <= 20 && !A.warned) { A.warned = true; onNews('Footsteps on the stair. A raid arrives in 20 seconds.', 'bad', ...stairAt(0)); sfx('horn'); }
  if (A.timer <= 0) startRaid();
}
const stairs = () => { const s = []; for (let i = 0; i < G.type.length; i++) if (G.type[i] === T.STAIR) s.push([i % G.w, i / G.w | 0]); return s; };
const stairAt = n => { const s = stairs(); return s.length ? s[n % s.length] : [G.w / 2, 1]; };
function startRaid() {
  const A = G.raid, c = G.cfg.raid; A.n++; A.live = true; A.warned = false; A.timer = c.every;
  let budget = Math.max(1, Math.round((c.base + c.grow * (A.n - 1)) * A.power)); const [x, y] = stairAt(A.n - 1), pool = ['torchhand']; if (A.n > 1 || c.base > 3) pool.push('pikeward', 'sapper'); if (A.n > 2 || c.base > 4) pool.push('boltsman'); if (A.n > 3) pool.push('lampwarden');
  const lv = 1 + Math.floor((A.n - 1) / 3 + (c.base - 2) / 4);
  if (c.boss && A.n >= c.boss && (A.n - c.boss) % 5 === 0 && !(G.stat.boss && !G.cfg.endless)) A.queue.push({ k: 'captain', x, y, lv: Math.max(1, lv - 1) });
  while (budget > 0 && A.queue.length < 40) { const k = pick(pool.filter(p => KINDS[p].pts <= budget)); budget -= KINDS[k].pts; A.queue.push({ k, x, y, lv: clamp(lv + (Math.random() < .3 ? 1 : 0), 1, 10) }); }
  onNews(`Raid ${A.n}: ${A.queue.length} from the surface`, 'bad', x, y); sfx('horn');
}
const stopRaid = () => { G.raid.queue.length = 0; for (const u of G.units) if (u.raid && u.st !== 'cocoon') { fxBurst(u.x, u.y, '#fff3c8', 10, 2); u.gone = true; } G.raid.live = false; };

// ---- rival holds ----
function stepRivals() {
  for (const f of [2, 3, 4]) {
    const F = G.fac[f], C = G.cores[f]; if (!F || !F.alive) continue;
    F.amber = Math.min(amberCap(f), F.amber + 1.5); const men = fighters(f), cap = F.cap + Math.min(6, G.t / 400 | 0);
    if (--F.spawn <= 0) { F.spawn = 32; if (men.length < cap && F.amber >= 120) { F.amber -= 120; const u = spawn(rivalKind(f), f, C.x + 1.5, C.y + 1.5, clamp(F.lv + (G.t / 600 | 0) - 1 + (Math.random() * 2 | 0), 1, 9)); fxBurst(u.x, u.y, FACTIONS[f].col, 14, 2); } if (f !== SURFACE && G.units.filter(u => u.f === f && u.k === 'delver').length < 3) spawn('delver', f, C.x + 1.5, C.y - 1); }
    // dig towards amber
    if (f !== SURFACE && --F.brain <= 0) { F.brain = 25; let marked = 0; for (const m of G.mark) if (m >> f & 1) marked++; if (marked < 3) { let best = null, bd = 18; for (let i = 0; i < G.type.length; i++) if (G.type[i] === T.AMBER && !(G.mark[i] >> f & 1)) { const d = hyp(i % G.w - C.x, (i / G.w | 0) - C.y); if (d < bd) { bd = d; best = i; } } if (best !== null) { const p = findPath(C.x + 1, C.y + 1, best % G.w, best / G.w | 0, f, true); if (p) for (const i of p) if (isSolid(G.type[i])) { G.mark[i] |= 1 << f; onTile(i); } } } }
    // answer intruders
    const foe = G.units.find(u => u.f !== f && !u.veil && u.st !== 'down' && u.st !== 'cocoon' && !u.held && G.owner[ix(u.x, u.y)] === f && hyp(u.x - C.x, u.y - C.y) < 13);
    if (foe) for (const u of men) if (!u.order || u.order.t === 'guard') u.order = { t: 'guard', x: foe.x, y: foe.y, until: G.t + 8 };
    // go on the attack
    if (G.raid.on && --F.assault <= 0) { F.assault = 220 / clamp(G.raid.power, .5, 2); const n = Math.floor(men.length * .5 * Math.min(1.4, G.raid.power)); if (n >= 2) { for (const u of men.slice(0, n)) u.order = { t: 'assault', f: ME }; onNews(`${FACTIONS[f].name} sends ${n} creatures against you`, 'bad', C.x, C.y); sfx('horn'); } }
  }
}
function takeOver(f) {
  const C = G.cores[f], F = G.fac[f]; C.alive = false; F.alive = false; G.stat.taken.push(f); let n = 0;
  for (let i = 0; i < G.owner.length; i++) { if (G.owner[i] === f) { G.owner[i] = ME; G.seen[i] = 1; onTile(i); n++; } G.mark[i] &= ~(1 << f); }
  for (const t of G.traps) if (t.f === f) t.f = ME;
  let joined = 0; for (const u of G.units) if (u.f === f && !u.raid) { if (f === SURFACE) { u.st = 'down'; u.downT = 40; u.hp = 1; } else { u.f = ME; u.order = null; u.tgt = 0; u.mood = 80; u.path = null; joined++; } dropJob(u); }
  roomsDirty = true; rebuildRooms(); earn(ME, F.amber | 0);
  fxBurst(C.x + .5, C.y + .5, FACTIONS[f].col, 80, 6, 0, 1.4); sfx('takeover');
  onNews(`${FACTIONS[f].name} is out. ${n} tiles${joined ? ` and ${joined} creatures` : ''} are now yours.`, 'good', C.x, C.y);
}

// ---- goals ----
function goalNow(g) {
  switch (g.t) {
    case 'dig': return G.stat.dug; case 'room': return rooms(ME, g.r).length; case 'pop': return housed(); case 'raids': return G.raid.won; case 'earned': return Math.floor(G.stat.earned); case 'lore': return G.lore.done; case 'boss': return G.stat.boss;
    case 'take': return g.f ? +G.stat.taken.includes(g.f) : G.stat.taken.length;
    case 'passage': { let n = 0; for (let i = 0; i < G.type.length; i++) if (G.type[i] === T.PASSAGE && G.owner[i] === ME) n++; return n; }
  } return 0;
}
function checkGoals() {
  const gs = G.cfg.goals || []; if (!gs.length) return; G.doneGoals = G.doneGoals || [];
  gs.forEach((g, i) => { if (!G.doneGoals[i] && goalNow(g) >= g.n) { G.doneGoals[i] = 1; onNews(`Done: ${g.s}`, 'good'); sfx('goal'); } });
  if (gs.every((g, i) => G.doneGoals[i])) { G.over = 'won'; sfx('win'); }
}

// ---- units ----
function dropJob(u) { if (u.job) { if (RES.get(u.job.key) === u.id) RES.delete(u.job.key); u.job = null; } if (u.carrying) { const v = UID.get(u.carrying); if (v) v.carried = 0; u.carrying = 0; } }
function go(u, x, y, dig = false, near = false) { u.path = findPath(u.x, u.y, x, y, u.f, dig, near); return !!u.path; }

function follow(u, dt) { // walk along the path; returns true when it ends
  if (!u.path || !u.path.length) { u.path = null; return true; }
  const i = u.path[0], tx = i % G.w, ty = i / G.w | 0;
  if (isSolid(G.type[i])) { // tunnel through
    const K = KINDS[u.k]; u.anim = 'hit'; u.digging = true; u.face = tx + .5 < u.x ? -1 : 1; G.hp[i] -= dt * 14 * (K.digger || 1); if (Math.random() < dt * 6) fxBurst(tx + .5, ty + .5, '#7b5a4b', 2, 1.4, 3);
    if (G.hp[i] <= 0) { G.brace[i] = 0; setTile(i, T.FLOOR); fxBurst(tx + .5, ty + .5, '#7b5a4b', 12, 2, 3); sfx('crumble', tx, ty); } return false;
  }
  u.digging = false;
  const g = G.traps.length && trapAt(tx, ty); if (g && g.k === 'gate' && g.f !== u.f) { strikeTrap(u, g, dt); return false; }
  const j = u.id % 5 / 5 - .4, ox = u.path.length > 1 ? tx + .5 + j * .45 : tx + .5 + j * .3, oy = ty + .5 + (u.id % 3 - 1) * .15, dx = ox - u.x, dy = oy - u.y, d = hyp(dx, dy);
  const water = G.type[ix(u.x, u.y)] === T.WATER && u.k !== 'cindermoth', v = KINDS[u.k].speed * (u.haste > 0 ? 1.6 : 1) * (u.slow > 0 ? .45 : 1) * (water ? .5 : 1) * dt;
  if (Math.abs(dx) > .05) u.face = dx < 0 ? -1 : 1; u.moving = .12;
  if (d <= v + .02) { u.x = ox; u.y = oy; u.path.shift(); if (!u.path.length) { u.path = null; return true; } } else { u.x += dx / d * v; u.y += dy / d * v; }
  return false;
}
function strikeTrap(u, g, dt) { u.anim = 'hit'; u.cd -= 0; u.gateT = (u.gateT || 0) - dt; if (u.gateT <= 0) { u.gateT = 1; g.hp -= dmgOf(u) * (KINDS[u.k].digger ? 3 : 1); u.swing = .3; fxBurst(g.x + .5, g.y + .5, '#c9b9a5', 5, 1.5); sfx('hit', g.x, g.y); if (g.hp <= 0) { G.traps = G.traps.filter(t => t !== g); fxBurst(g.x + .5, g.y + .5, '#c9b9a5', 20, 2.5); } } }

function stepUnit(u, dt) {
  if (u.gone) return;
  for (const k of ['cd', 'haste', 'slow', 'veil', 'hurt', 'swing', 'moving']) if (u[k] > 0) u[k] -= dt;
  u.anim = u.moving > 0 ? 'walk' : 'idle';
  if (u.held) return;
  if (u.st === 'down') { if (u.carried) return; u.downT -= dt; if (u.downT <= 0) { u.gone = true; fxBurst(u.x, u.y, '#cfc3da', 14, 1, -.6, 1); } return; }
  if (u.st === 'cocoon') { u.cocoonT -= dt; if (u.cocoonT <= 0) hatch(u); return; }
  if (u.k === 'delver') return stepDelver(u, dt);
  const K = KINDS[u.k]; u.think -= dt;
  if (K.aura && (u.auraT = (u.auraT || 0) - dt) <= 0) { u.auraT = 1; for (const v of G.units) if (v.f === u.f && v !== u && v.hp < v.mhp && v.st !== 'down' && hyp(v.x - u.x, v.y - u.y) < 3) { v.hp = Math.min(v.mhp, v.hp + K.aura * (1 + u.lv * .2)); if (Math.random() < .4) fxText(v.x, v.y - .7, '+', '#9df2a8'); } }
  if (u.think <= 0) { u.think = .3 + Math.random() * .15; decide(u); }
  if (u.tgt || u.tcore || u.ttrap) { if (fight(u, dt)) return; }
  live(u, dt);
}

function decide(u) { // choose something to fight
  const K = KINDS[u.k], reach = Math.max(6.5, K.range + 1.5); let best = null, bd = reach;
  if (u.flee > G.t) { u.tgt = 0; return; }
  for (const v of G.units) { if (v.f === u.f || v.st === 'down' || v.st === 'cocoon' || v.veil > 0 || v.held) continue; const d = hyp(v.x - u.x, v.y - u.y) + (v.k === 'delver' ? 2 : 0); if (d < bd && sight(u.x, u.y, v.x, v.y, u.f)) { bd = d; best = v; } }
  if (u.veil > 0 && best && !(u.order || (G.rally && hyp(G.rally.x - u.x, G.rally.y - u.y) < 4))) best = null; // veiled creatures slip past
  u.tgt = best ? best.id : 0; u.tcore = 0; u.ttrap = 0;
  if (!best) { for (const f in G.cores) { const c = G.cores[f]; if (+f !== u.f && c.alive && hyp(c.x + .5 - u.x, c.y + .5 - u.y) < 5.5 && (u.f !== ME || G.rally || u.order)) u.tcore = +f; } 
    if (!u.tcore) for (const t of G.traps) if (t.f !== u.f && t.k !== 'gate' && t.k !== 'snare' && hyp(t.x + .5 - u.x, t.y + .5 - u.y) < 4.5 && sight(u.x, u.y, t.x + .5, t.y + .5, u.f)) u.ttrap = t.id; }
  if (u.f === ME && best && u.hp < u.mhp * .22 && !G.rally) { u.flee = G.t + 9; u.tgt = 0; u.st = 'idle'; u.path = null; }
}
function fight(u, dt) {
  const K = KINDS[u.k]; let x, y, pad = 0, v = null, c = null, t = null;
  if (u.tgt) { v = UID.get(u.tgt); if (!v || v.gone || v.st === 'down' || v.st === 'cocoon' || v.held || v.f === u.f) { u.tgt = 0; return false; } x = v.x; y = v.y; }
  else if (u.tcore) { c = G.cores[u.tcore]; if (!c || !c.alive) { u.tcore = 0; return false; } x = c.x + .5; y = c.y + .5; pad = .7; }
  else { t = G.traps.find(q => q.id === u.ttrap); if (!t) { u.ttrap = 0; return false; } x = t.x + .5; y = t.y + .5; pad = .2; }
  u.st = 'fight'; dropJob(u); const dx = x - u.x, dy = y - u.y, d = hyp(dx, dy);
  if (d <= K.range + pad && (K.role !== 'shot' || sight(u.x, u.y, x, y, u.f) || c)) {
    u.path = null; if (Math.abs(dx) > .05) u.face = dx < 0 ? -1 : 1;
    if (u.cd <= 0) { u.cd = K.rate / (u.haste > 0 ? 1.6 : 1); u.swing = .3; if (u.veil > 0) { u.veil = 0; fxBurst(u.x, u.y, '#b9a7ff', 12, 2); }
      const dmg = dmgOf(u) * (.85 + Math.random() * .3) * (u.f === SURFACE && u.raid ? Math.sqrt(G.raid.power) : 1);
      if (K.role === 'shot') { FX.shots.push({ x: u.x, y: u.y - .4, to: v ? v.id : 0, tx: x, ty: y - .3, core: c ? u.tcore : 0, trap: t ? t.id : 0, dmg, by: u.id, c: K.shot }); sfx('shoot', u.x, u.y); }
      else { if (v) hurt(v, dmg, u); else if (c) hurtCore(u.tcore, dmg); else hurtTrap(t, dmg); sfx('hit', u.x, u.y); } }
    shove(u, dt);
  } else {
    if (d < 1.6 && v && walkable(u.x + dx / d * .3, u.y + dy / d * .3, u.f)) { const s = K.speed * dt * (u.slow > 0 ? .45 : 1); u.x += dx / d * s; u.y += dy / d * s; u.moving = .12; u.face = dx < 0 ? -1 : 1; }
    else { u.rep = (u.rep || 0) - dt; if (!u.path || u.rep <= 0) { u.rep = .5; if (!go(u, x, y, false, true)) { u.tgt = 0; u.tcore = 0; u.ttrap = 0; u.think = 1.2; return false; } } follow(u, dt); }
  }
  return true;
}
function shove(u, dt) { for (const v of G.units) { if (v === u || v.st === 'down' || v.held) continue; const dx = u.x - v.x, dy = u.y - v.y, d = hyp(dx, dy); if (d < .5 && d > .001) { const p = (.5 - d) * dt * 4, nx = u.x + dx / d * p, ny = u.y + dy / d * p; if (walkable(nx, ny, u.f)) { u.x = nx; u.y = ny; } } } }

function hurt(v, dmg, by) {
  if (v.st === 'down' || v.st === 'cocoon' || v.gone) return; v.hp -= dmg; v.hurt = .18; fxBurst(v.x, v.y - .3, by && by.f === ME ? '#ffd9a0' : '#ff8a7a', 4, 1.8); fxText(v.x + Math.random() * .4 - .2, v.y - .8, Math.round(dmg), v.f === ME ? '#ff9a8c' : '#fff1d6');
  if (by && by.k && by.f === ME && v.f !== ME) giveXp(by, dmg * .12); if (v.f === ME) G.alarm = { x: v.x, y: v.y, t: G.t };
  if (v.hp > 0) return; dropJob(v); v.path = null; if (by && by.k) giveXp(by, 12 + v.lv * 4);
  sfx('fall', v.x, v.y);
  if (v.f === ME) { v.gone = true; G.stat.lost++; fxBurst(v.x, v.y - .2, '#e9d8ff', 26, 2, -.5, 1); if (v.k !== 'delver') onNews(`${v.name} the ${KINDS[v.k].name.toLowerCase()} has fallen`, 'bad', v.x, v.y); return; }
  G.stat.killed++; if (v.k === 'captain') { G.stat.boss++; onNews('Captain Venn is beaten', 'good', v.x, v.y); }
  if (v.k === 'delver') { v.gone = true; fxBurst(v.x, v.y, '#cfc3da', 16, 2); return; }
  v.st = 'down'; v.hp = 0; v.downT = 45; v.order = null; v.fresh = v.raid; v.raid = 0; G.fac[ME].amber += 10 + v.lv * 5; G.stat.earned += 10 + v.lv * 5;
}
function hurtCore(f, dmg) { const c = G.cores[f]; if (!c.alive) return; c.hp -= dmg; c.hit = .25; fxBurst(c.x + .5, c.y + .2, FACTIONS[f].flame[1], 6, 2.4); if (f === ME) { G.alarm = { x: c.x, y: c.y, t: G.t }; if (!(c.warn > G.t)) { c.warn = G.t + 15; onNews('Your wick is under attack', 'bad', c.x, c.y); sfx('horn'); } } if (c.hp <= 0) { if (f === ME) { c.hp = 0; c.alive = false; G.over = 'lost'; fxBurst(c.x + .5, c.y + .5, '#ff9b63', 80, 6, 0, 1.5); sfx('lose'); } else takeOver(f); } }
function hurtTrap(t, dmg) { t.hp -= dmg; fxBurst(t.x + .5, t.y + .5, '#c9b9a5', 4, 1.5); if (t.hp <= 0) { G.traps = G.traps.filter(q => q !== t); fxBurst(t.x + .5, t.y + .5, '#c9b9a5', 20, 2.5); } }
function stepShots(dt) { FX.shots = FX.shots.filter(s => { const v = s.to && UID.get(s.to); if (s.to) { if (!v || v.gone || v.st === 'down') return false; s.tx = v.x; s.ty = v.y - .4; } const dx = s.tx - s.x, dy = s.ty - s.y, d = hyp(dx, dy), m = 11 * dt; if (d <= m) { if (v) hurt(v, s.dmg, UID.get(s.by)); else if (s.core) hurtCore(s.core, s.dmg); else { const t = G.traps.find(q => q.id === s.trap); if (t) hurtTrap(t, s.dmg); } return false; } s.x += dx / d * m; s.y += dy / d * m; if (Math.random() < .5) fxBurst(s.x, s.y, s.c, 1, .3); return true; }); }

// daily life: orders, rally, rest, food, work
function roomSpot(u, r, ok) { const a = rooms(u.f, r); if (!a.length) return null; for (let n = 0; n < 7; n++) { const i = pick(a); if (ok && !ok(i)) continue; if (G.units.some(v => v !== u && v.goal === i && (v.st === 'sleep' || v.st === 'work'))) continue; if (go(u, i % G.w, i / G.w | 0)) { u.goal = i; return i; } } return null; }
function live(u, dt) {
  const mine = u.f === ME; if (u.st === 'fight') { u.st = 'idle'; u.path = null; }
  if (mine) { u.hunger = Math.min(100, u.hunger + dt * .33); u.tired = Math.min(100, u.tired + dt * .22); if (u.hunger > 95) u.mood -= dt * .8; else if (u.mood < 60) u.mood += dt * .05;
    if (u.mood <= 0) { onNews(`${u.name} the ${KINDS[u.k].name.toLowerCase()} has left, ${u.hunger > 95 ? 'hungry' : 'unpaid'}`, 'bad', u.x, u.y); fxBurst(u.x, u.y, '#b9a7ff', 16, 1.5); dropJob(u); u.gone = true; return; } }
  // idle hands answer an attack on home ground
  if (mine && !u.order && !G.rally && G.alarm && G.t - G.alarm.t < 3 && u.hp > u.mhp * .45 && u.st !== 'heal' && G.owner[ix(G.alarm.x, G.alarm.y)] === ME && hyp(G.alarm.x - u.x, G.alarm.y - u.y) < 26) { u.order = { t: 'guard', x: G.alarm.x | 0, y: G.alarm.y | 0, until: G.t + 6 }; u.path = null; u.wait = 0; u.st = 'idle'; }
  // orders from raids and rivals
  if (u.order) {
    const o = u.order; if (o.t === 'guard' && G.t > o.until) { u.order = null; u.path = null; return; }
    const c = o.t === 'assault' ? G.cores[o.f] : null; if (o.t === 'assault' && (!c || !c.alive)) { u.order = null; return; }
    if (!u.path) { u.wait = (u.wait || 0) - dt; if (u.wait <= 0) { u.wait = 1.5; go(u, c ? c.x : o.x, c ? c.y : o.y, !!c, true); } } else follow(u, dt); return;
  }
  // the rally banner
  if (mine && G.rally && u.hp > u.mhp * .25) {
    const B = G.rally, d = hyp(B.x + .5 - u.x, B.y + .5 - u.y); u.st = 'rally';
    if (d > 3.4 && !u.path) { u.wait = (u.wait || 0) - dt; if (u.wait <= 0) { u.wait = 1.2; const a = Math.random() * 6.28, r = Math.random() * 2, x = B.x + Math.cos(a) * r, y = B.y + Math.sin(a) * r; if (!(walkable(x, y, ME) && go(u, x, y))) go(u, B.x, B.y, false, true); } }
    if (u.path) return void follow(u, dt); if (d <= 4) seize(u, dt); shove(u, dt); return;
  }
  if (u.st === 'rally') { u.st = 'idle'; u.path = null; }
  if (u.path && u.st !== 'idle' && !follow(u, dt)) return;
  switch (u.st) {
    case 'eat': { const i = u.goal; if (rooms(u.f, R.GARDEN).includes(i) && G.food[i] >= 1) { G.food[i] -= 1; u.hunger = Math.max(0, u.hunger - 65); u.hp = Math.min(u.mhp, u.hp + 15); u.mood = Math.min(100, u.mood + 5); fxBurst(u.x, u.y - .3, '#ffd2b0', 6, 1); } u.st = 'idle'; break; }
    case 'sleep': u.tired -= dt * 5; u.hp = Math.min(u.mhp, u.hp + dt * u.mhp * .02); if (G.room[ix(u.x, u.y)] !== R.NEST || (u.tired <= 0 && u.hp > u.mhp * .9)) { u.tired = Math.max(0, u.tired); u.st = 'idle'; } break;
    case 'heal': u.hp = Math.min(u.mhp, u.hp + dt * u.mhp * .08); if (Math.random() < dt * 3) fxBurst(u.x, u.y, '#aee8ff', 1, .5, -1); if (G.room[ix(u.x, u.y)] !== R.POOL || u.hp >= u.mhp) u.st = 'idle'; break;
    case 'work': work(u, dt); break;
    default: {
      if (u.path) { follow(u, dt); u.lull = 0; }
      if ((u.lull = (u.lull || 0) - dt) > 0) return; u.lull = 1 + Math.random() * 2; u.path = u.path && u.path.length ? u.path : null;
      if (u.hp < u.mhp * .55 && roomSpot(u, R.POOL)) { u.st = 'heal'; return; }
      if (mine && u.hunger > 60 && roomSpot(u, R.GARDEN, i => G.food[i] >= 1)) { u.st = 'eat'; return; }
      if ((u.tired > 75 || u.hp < u.mhp * .5) && roomSpot(u, R.NEST)) { u.st = 'sleep'; return; }
      if (u.pref && canWork(u, u.pref) && roomSpot(u, u.pref)) { u.st = 'work'; u.workT = 30 + Math.random() * 20; return; }
      for (const r of [KINDS[u.k].work, R.PIT, R.LORE, R.FORGE]) if (r && canWork(u, r) && Math.random() < .85 && roomSpot(u, r)) { u.st = 'work'; u.workT = 20 + Math.random() * 20; return; }
      const a = rooms(u.f, 0); if (!u.path && a.length && Math.random() < .6) { for (let n = 0; n < 6; n++) { const i = pick(a); if (hyp(i % G.w - u.x, (i / G.w | 0) - u.y) < 9 && go(u, i % G.w, i / G.w | 0)) break; } }
    }
  }
}
function canWork(u, r) { if (!rooms(u.f, r).length) return false; if (r === R.PIT) return u.lv < 6 && (u.f !== ME || G.fac[ME].amber > 250); if (r === R.LORE) return u.f !== ME || !!nextLore(); if (r === R.FORGE) return u.f !== ME || (G.fac[ME].parts < 60 && G.fac[ME].amber > 150); return r === R.GARDEN; }
function work(u, dt) {
  const r = G.room[ix(u.x, u.y)], F = G.fac[u.f], fav = KINDS[u.k].work === r ? 1.5 : 1; u.workT -= dt; if (!r || !canWork(u, r) || u.workT <= 0 || (u.f === ME && u.hunger > 85)) { u.st = 'idle'; return; }
  u.anim = 'hit'; u.beat = (u.beat || 0) + dt; if (u.beat < 1) return; u.beat = 0; u.swing = .3;
  if (r === R.PIT) { if (F.amber >= 1) { F.amber -= .4; giveXp(u, 1.1 * fav); } }
  else if (r === R.LORE && u.f === ME) { addLore((.5 + u.lv * .12) * fav * (u.k === 'sporeling' ? 1.3 : 1)); fxBurst(u.x, u.y - .7, '#b9a7ff', 2, .6, -1); }
  else if (r === R.FORGE && u.f === ME) { if (F.amber >= 2) { F.amber -= 2; F.parts += (.08 + u.lv * .015) * fav; fxBurst(u.x, u.y - .2, '#ffb347', 4, 1.6, 4); } }
}
function nextLore() { if (!G.lore.cur) { const k = Object.keys(LORE).find(k => !knows(k)); G.lore.cur = k || null; } return G.lore.cur; }
function addLore(n) { const k = nextLore(); if (!k) return; G.lore.pts += n; if (G.lore.pts >= LORE[k].cost) { G.lore.pts = 0; G.lore.known.push(k); G.lore.cur = null; G.lore.done++; onNews(`Study finished: ${LORE[k].name}`, 'good'); sfx('goal'); } }
function seize(u, dt) { // turn enemy floor to your side
  if (u.tgt || u.tcore) return; let i = u.seize; if (i === undefined || G.owner[i] === u.f || !G.owner[i]) { u.seize = undefined; let bd = 5; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const xx = (u.x | 0) + x, yy = (u.y | 0) + y; if (!inMap(xx, yy)) continue; const j = ix(xx, yy), o = G.owner[j], d = hyp(x, y) + Math.random(); if (o && o !== u.f && d < bd && walkable(xx, yy, u.f)) { bd = d; u.seize = j; } } if (u.seize === undefined) return; go(u, u.seize % G.w, u.seize / G.w | 0); u.seizeT = 2; return; }
  if (ix(u.x, u.y) !== i) { if (!u.path) u.seize = undefined; return; } if ((u.seizeT -= dt) <= 0) { setOwner(i, u.f); fxBurst(u.x, u.y, FACTIONS[u.f].col, 10, 1.4); sfx('claim', u.x, u.y); u.seize = undefined; }
}
function hatch(u) { u.gone = true; const n = spawn(u.k === 'captain' ? 'lanternjaw' : pick(DEEP), ME, u.x, u.y, clamp(u.lv, 1, 6)); fxBurst(n.x, n.y, '#ffe6f0', 30, 2.5); sfx('arrive', n.x, n.y); onNews(`A cocoon opens. ${n.name} the ${KINDS[n.k].name.toLowerCase()} is on your side now.`, 'good', n.x, n.y); }

// ---- delvers ----
function findJob(u) { // breadth-first from the delver; nearest useful thing wins
  const w = G.w, n = w * G.h, prev = new Int32Array(n).fill(-2), Q = [ix(u.x, u.y)], dist = new Uint16Array(n); prev[Q[0]] = -1; let best = null, bs = 1e9;
  const free = k => { const id = RES.get(k); return !id || id === u.id || !UID.get(id); };
  const offer = (type, tile, stand, score) => { if (score < bs) { bs = score; best = { type, tile, stand, key: tile }; } };
  const down = new Map(); if (u.f === ME && rooms(ME, R.COCOON).length) { const used = G.units.filter(v => v.st === 'cocoon' || v.carried).length; if (used < rooms(ME, R.COCOON).length) for (const v of G.units) if (v.st === 'down' && !v.carried && v.f !== ME) down.set(ix(v.x, v.y), v); }
  for (let q = 0; q < Q.length; q++) {
    const c = Q[q], d = dist[c], x = c % w, y = c / w | 0; if (d >= bs) break;
    const t = G.type[c];
    if (down.has(c) && free(c)) offer('fetch', c, c, d + 2);
    if ((t === T.FLOOR || t === T.PASSAGE || t === T.WATER) && G.owner[c] !== u.f && free(c) && D4.some(([a, b]) => G.owner[c + a + b * w] === u.f) && (!G.owner[c] || !G.units.some(v => v.f === G.owner[c] && v.k !== 'delver' && v.st !== 'down' && hyp(v.x - x, v.y - y) < 6))) offer('claim', c, c, d);
    for (let k = 0; k < 8; k++) {
      const [a, b] = D8[k], X = x + a, Y = y + b; if (!inMap(X, Y)) continue; const i = Y * w + X;
      if (isSolid(G.type[i])) { if (k < 4) { if (G.mark[i] >> u.f & 1 && G.type[i] !== T.BED && free(i)) offer('dig', i, c, d + 3); else if (G.type[i] === T.EARTH && !G.brace[i] && !G.mark[i] && G.owner[c] === u.f && free(i)) offer('brace', i, c, d + 22); } continue; }
      if (prev[i] !== -2 || !walkable(X, Y, u.f)) continue; if (k > 3 && (!walkable(X, y, u.f) || !walkable(x, Y, u.f))) continue;
      prev[i] = c; dist[i] = d + 1; Q.push(i);
    }
  }
  if (!best) return null; const p = []; let c = best.stand; while (prev[c] >= 0) { p.push(c); c = prev[c]; } u.path = p.reverse(); RES.set(best.key, u.id); return best;
}
function stepDelver(u, dt) {
  u.think -= dt; const F = G.fac[u.f]; if (!F) return;
  if (u.hp < u.mhp) u.hp = Math.min(u.mhp, u.hp + dt * .8);
  if (u.scared > 0) { u.scared -= dt; if (u.path) follow(u, dt); return; }
  if (u.hurt > .1 && !u.carrying) { const c = G.cores[u.f]; dropJob(u); if (c && go(u, c.x, c.y, false, true)) { u.scared = 4; return; } }
  if ((u.load || 0) >= 100 || (u.load && !u.job && u.think <= 0)) { if (!u.bank) { dropJob(u); u.bank = true; u.path = null; } }
  if (u.bank) { // carry amber home
    if (!u.load) { u.bank = false; return; }
    if (u.path) { if (follow(u, dt)) { earn(u.f, u.load); if (u.f === ME) { fxText(u.x, u.y - .7, '+' + Math.round(u.load), '#ffcf6b'); sfx('coin', u.x, u.y); } u.load = 0; u.bank = false; } return; }
    if (u.think > 0) return; u.think = 1.5; const v = rooms(u.f, R.VAULT); let b = null, bd = 1e9; for (const i of v) { const d = hyp(i % G.w - u.x, (i / G.w | 0) - u.y); if (d < bd) { bd = d; b = i; } } const c = G.cores[u.f];
    if (c && hyp(c.x - u.x, c.y - u.y) < bd) b = null; if (!(b !== null && go(u, b % G.w, b / G.w | 0)) && c && c.alive) go(u, c.x, c.y, false, true); if (u.path && !u.path.length) { earn(u.f, u.load); u.load = 0; u.bank = false; u.path = null; } return;
  }
  const j = u.job;
  if (!j) { if (u.path) { follow(u, dt); } if (u.think <= 0) { u.think = .5 + Math.random() * .4; const old = u.path; u.job = findJob(u); if (!u.job) { u.path = old; if (!old && Math.random() < .25) { const x = u.x + Math.random() * 6 - 3, y = u.y + Math.random() * 6 - 3; if (walkable(x, y, u.f) && G.owner[ix(x, y)] === u.f) go(u, x, y); } } } return; }
  if (u.path && u.path.length) { if (u.path.some(i => isSolid(G.type[i]))) { dropJob(u); u.path = null; return; } if (!follow(u, dt)) return; }
  const x = j.tile % G.w, y = j.tile / G.w | 0, sp = (u.haste > 0 ? 1.6 : 1); u.anim = 'hit'; if (x + .5 !== u.x) u.face = x + .5 < u.x - .1 ? -1 : 1;
  if (j.type === 'dig') {
    if (!isSolid(G.type[j.tile]) || !(G.mark[j.tile] >> u.f & 1)) return dropJob(u);
    if (u.cd <= 0) { u.cd = .42 / sp; u.swing = .25; G.hp[j.tile] -= 9 * (1 + u.lv * .1) * (u.f === ME && knows('picks') ? 1.5 : 1); const t = G.type[j.tile]; fxBurst(x + .5 + (u.x - x - .5) * .5, y + .5 + (u.y - y - .5) * .5, t === T.EARTH ? '#8d6652' : t === T.AMBER ? '#ffb636' : '#8ff0ff', 4, 1.6, 4); sfx(t === T.EARTH ? 'dig' : 'chip', x, y);
      if (G.hp[j.tile] <= 0) {
        if (t === T.EARTH) { G.brace[j.tile] = 0; setTile(j.tile, T.FLOOR); fxBurst(x + .5, y + .5, '#8d6652', 14, 2, 3); sfx('crumble', x, y); if (u.f === ME) { G.stat.dug++; giveXp(u, 1); } dropJob(u); u.think = 0; }
        else { const got = t === T.AMBER ? Math.min(25, G.amt[j.tile]) : 15; u.load = (u.load || 0) + got; if (t === T.AMBER) { G.amt[j.tile] -= got; if (G.amt[j.tile] <= 0) { setTile(j.tile, T.FLOOR); if (u.f === ME) G.stat.dug++; dropJob(u); u.think = 0; return; } } G.hp[j.tile] = tileHp(j.tile); if (u.load >= 100) dropJob(u); }
      } }
  } else if (j.type === 'claim') {
    if (G.owner[j.tile] === u.f) return dropJob(u); j.t = (j.t || 0) + dt * sp; u.swing = .2; if (j.t > (G.owner[j.tile] ? 2.5 : .9)) { setOwner(j.tile, u.f); fxBurst(x + .5, y + .5, FACTIONS[u.f].col, 8, 1.3); sfx('claim', x, y); if (G.type[j.tile] === T.PASSAGE && u.f === ME) onNews('You claimed a deep passage. Creatures can reach you now.', 'good', x, y); dropJob(u); u.think = 0; }
  } else if (j.type === 'brace') {
    if (G.type[j.tile] !== T.EARTH || G.brace[j.tile] || G.mark[j.tile]) return dropJob(u); j.t = (j.t || 0) + dt * sp; u.swing = .2; if (j.t > 2) { G.brace[j.tile] = 1; G.hp[j.tile] = tileHp(j.tile); onTile(j.tile); dropJob(u); }
  } else if (j.type === 'fetch') {
    if (!u.carrying) { const v = G.units.find(v => v.st === 'down' && !v.carried && ix(v.x, v.y) === j.tile); const spot = v && rooms(ME, R.COCOON).find(i => !G.units.some(q => q.st === 'cocoon' && ix(q.x, q.y) === i) && RES.get('c' + i) === undefined); if (!v || spot === undefined || !go(u, spot % G.w, spot / G.w | 0)) return dropJob(u); v.carried = u.id; u.carrying = v.id; j.spot = spot; RES.set('c' + spot, u.id); return; }
    const v = UID.get(u.carrying); RES.delete('c' + j.spot); if (v) { v.x = j.spot % G.w + .5; v.y = (j.spot / G.w | 0) + .5; v.carried = 0; if (G.room[j.spot] === R.COCOON) { v.st = 'cocoon'; v.f = ME; v.cocoonT = 45; } } u.carrying = 0; dropJob(u);
  }
  if (u.f !== ME) return;
}

// ---- defences and wicks ----
function stepTraps(dt) {
  for (const t of G.traps) { t.a = Math.max(0, t.a - dt); t.cd -= dt; if (t.cd > 0 || t.k === 'gate') continue; const cx = t.x + .5, cy = t.y + .5, foes = r => G.units.filter(u => u.f !== t.f && u.st !== 'down' && u.st !== 'cocoon' && !u.held && !(u.veil > 0) && hyp(u.x - cx, u.y - cy) < r);
    if (t.k === 'snare') { const a = foes(.75); if (a.length) { t.cd = 1.2; t.a = .4; for (const u of a) { hurt(u, 13, null); u.slow = 2.5; } sfx('snare', cx, cy); } else t.cd = .1; }
    else if (t.k === 'vent') { const a = foes(1.7); if (a.length) { t.cd = 4; t.a = .7; for (const u of a) hurt(u, 34, null); fxBurst(cx, cy, '#ff9b45', 40, 3.2, -1, .9); sfx('fire', cx, cy); } else t.cd = .2; }
    else if (t.k === 'prism') { const u = foes(5.2).find(u => sight(cx, cy, u.x, u.y)); if (u) { t.cd = 1.3; t.a = .3; FX.beams.push({ x: cx, y: cy - .5, tx: u.x, ty: u.y - .3, c: FACTIONS[t.f].col, t: .22 }); hurt(u, 15, null); sfx('zap', cx, cy); } else t.cd = .25; } }
}
function stepCores(dt) { for (const f in G.cores) { const c = G.cores[f]; if (!c.alive) continue; c.hit = Math.max(0, c.hit - dt); if (c.hit <= 0) c.hp = Math.min(c.mhp, c.hp + dt * 2); c.cd -= dt; if (c.cd <= 0) { c.cd = .3; const u = G.units.find(u => u.f !== +f && u.st !== 'down' && u.st !== 'cocoon' && !u.held && hyp(u.x - c.x - .5, u.y - c.y - .5) < 4.5); if (u) { c.cd = 1.4; FX.beams.push({ x: c.x + .5, y: c.y, tx: u.x, ty: u.y - .3, c: FACTIONS[f].flame[1], t: .2 }); hurt(u, 12, null); } } } }

// ---- things the player does. Each returns '' or the reason it can't be done ----
const powerCost = k => k === 'hatch' ? 30 + 15 * G.units.filter(u => u.f === ME && u.k === 'delver').length : POWERS[k].cost;
const powerKnown = k => ['spark', 'hatch', 'rally'].includes(k) || knows(k);
function cast(k, x, y) {
  const F = G.fac[ME], c = powerCost(k), i = ix(x, y), near = (f, r) => G.units.filter(u => f(u) && u.st !== 'down' && u.st !== 'cocoon' && !u.held && hyp(u.x - x, u.y - y) <= r), P = POWERS[k];
  if (!inMap(x, y)) return 'That is outside the map.';
  if (k === 'rally' && G.rally && hyp(G.rally.x + .5 - x, G.rally.y + .5 - y) < 1.2) { G.rally = null; return ''; }
  if (F.glow < c) return `${P.name} needs ${c} glow. You have ${F.glow | 0}.`;
  if (k !== 'farsight' && !G.vis[i]) return 'You can only do that where you can see.';
  const mine = u => u.f === ME, foe = u => u.f !== ME;
  if (k === 'spark') { const a = near(foe, P.area); if (!a.length) return 'No enemies there.'; for (const u of a) hurt(u, 45, null); FX.beams.push({ x, y: y - 9, tx: x, ty: y, c: '#ffe9b0', t: .3, big: 1 }); fxBurst(x, y, '#ffe9b0', 34, 4); sfx('zap'); }
  if (k === 'hatch') { if (G.owner[i] !== ME || !walkable(x, y, ME)) return 'Choose a tile of your own floor.'; spawn('delver', ME, x, y); fxBurst(x, y, '#7be8d0', 24, 2.4); sfx('arrive'); }
  if (k === 'rally') { if (!walkable(x, y, ME)) return 'Plant the banner on open floor.'; G.rally = { x: x | 0, y: y | 0 }; sfx('horn2'); }
  if (k === 'mend') { const a = near(mine, P.area); if (!a.length) return 'None of your creatures are there.'; for (const u of a) { u.hp = Math.min(u.mhp, u.hp + 40 + u.mhp * .3); fxBurst(u.x, u.y - .3, '#9df2a8', 12, 1.2, -1); } sfx('heal'); }
  if (k === 'farsight') { G.reveal.push({ x: x | 0, y: y | 0, r: P.area, t: 20 }); sfx('heal'); updateVision(); }
  if (k === 'frenzy') { const a = near(mine, P.area); if (!a.length) return 'None of your creatures are there.'; for (const u of a) { u.haste = 15; fxBurst(u.x, u.y - .3, '#ff8a5c', 10, 2); } sfx('horn2'); }
  if (k === 'veil') { const a = near(mine, P.area); if (!a.length) return 'None of your creatures are there.'; for (const u of a) { u.veil = 25; u.tgt = 0; fxBurst(u.x, u.y - .3, '#b9a7ff', 10, 1.4); } sfx('heal'); }
  if (k === 'cavein') { for (let yy = (y | 0) - 1; yy <= (y | 0) + 1; yy++) for (let xx = (x | 0) - 1; xx <= (x | 0) + 1; xx++) if (inMap(xx, yy)) { const j = ix(xx, yy); if (G.type[j] === T.FLOOR && !G.room[j] && !G.units.some(u => (u.x | 0) === xx && (u.y | 0) === yy) && !trapAt(xx, yy) && !Object.values(G.cores).some(q => q.x === xx && q.y === yy)) { setOwner(j, 0); setTile(j, T.EARTH); } } for (const u of near(foe, P.area + .4)) hurt(u, 60, null); fxBurst(x, y, '#8d6652', 60, 3.5, 3, 1); FX.shake = .5; sfx('crumble'); sfx('fire'); }
  F.glow -= c; return '';
}
const roomKnown = r => !['forge', 'pool', 'cocoon'].includes(ROOMS[r].key) || knows(ROOMS[r].key);
const canBuild = i => G.owner[i] === ME && G.type[i] === T.FLOOR && !G.room[i] && !G.traps.some(t => t.y * G.w + t.x === i) && !Object.values(G.cores).some(c => Math.abs(c.x - i % G.w) <= 1 && Math.abs(c.y - (i / G.w | 0)) <= 1);
function buildRoom(r, tiles) { const F = G.fac[ME], c = ROOMS[r].cost; let ok = tiles.filter(canBuild), can = Math.floor(F.amber / c), n = 0; if (!ok.length) return 'Rooms go on your own empty floor, away from the wick.'; if (!can) return `${ROOMS[r].name} costs ${c} amber a tile. You have ${F.amber | 0}.`; for (const i of ok.slice(0, can)) { setRoom(i, r); if (r === R.GARDEN) G.food[i] = 1; F.amber -= c; n++; fxBurst(i % G.w + .5, (i / G.w | 0) + .5, '#ffe0b0', 5, 1.3); } rebuildRooms(); sfx('build'); return n < ok.length ? `Amber ran out after ${n} tiles.` : ''; }
function sellTiles(tiles) { let got = 0, n = 0; for (const i of tiles) { if (G.owner[i] === ME && G.room[i]) { got += ROOMS[G.room[i]].cost * .5; setRoom(i, 0); n++; } const t = G.traps.find(t => t.f === ME && t.y * G.w + t.x === i); if (t) { G.fac[ME].parts += TRAPS[t.k].parts * .5; G.traps = G.traps.filter(q => q !== t); n++; } } if (!n) return 'Nothing of yours to remove there.'; G.fac[ME].amber += got; rebuildRooms(); sfx('coin'); return ''; }
function placeTrap(k, x, y) { const i = ix(x, y), P = TRAPS[k], F = G.fac[ME]; if (!inMap(x, y) || !canBuild(i)) return 'Defences go on your own empty floor.'; if (F.parts < P.parts) return `${P.name} needs ${P.parts} parts. You have ${F.parts | 0}.`; F.parts -= P.parts; addTrap(k, ME, x, y); sfx('build'); return ''; }
function markDig(tiles, on) { let n = 0; for (const i of tiles) { const t = G.type[i]; if (!isSolid(t) || (t === T.BED && G.seen[i])) continue; if (on) G.mark[i] |= 2; else G.mark[i] &= ~2; n++; } if (n) sfx('mark'); return n; }
