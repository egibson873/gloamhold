'use strict';
/* Start-up, input and the main loop. */
{
  const cv = $('#view'), P = new Map(), keys = new Set(); let drag = null, pinch = null, lastT = 0, acc = 0, uiT = 0, saveT = 0, mouse = [0, 0], scene = 0;
  View.init(cv); View.low = Prefs.low; Sound.vol.music = Prefs.music; Sound.vol.fx = Prefs.fx; UI.build(); UI.setSpeed(1);
  onNews = (s, k, x, y) => UI.news(s, k, x, y);

  const enter = () => { $('#screen').replaceChildren(); $('#hud').hidden = false; $('#news').replaceChildren(); UI.gs = ''; UI.pics = UI.pics || {}; UI.select(null); UI.tab = null; UI.setTool({ k: 'hand' }); View.carry = null; View.reset(); };
  window.begin = cfg => { newGame({ raidsOn: Prefs.raids, raidPower: Prefs.power, ...cfg }); enter(); UI.was = undefined; UI.setSpeed(1); UI.show('intro'); };
  window.resume = s => { try { loadState(s); } catch (e) { store.del('save'); UI.title(); return; } enter(); UI.setSpeed(1); };
  window.quit = () => { G = null; View.chunks.clear(); UI.title(); };
  window.saveGame = () => G && !G.over ? store.set('save', saveState()) : false;
  window.goHome = () => { const c = G.cores[ME]; cam.x = c.x + .5; cam.y = c.y + .5; };
  window.endlessCfg = o => { const S = { small: [54, 44], medium: [70, 54], large: [90, 70] }[o.size], r = rng(o.seed + 3), v = [{ f: 2, at: [.17, .24], cap: 9, lv: 2, start: 4 }, { f: 3, at: [.83, .27], cap: 11, lv: 3, start: 5 }, { f: 4, at: [.84, .8], cap: 14, lv: 4, start: 8 }].slice(0, o.size === 'small' ? Math.min(2, o.rivals) : o.rivals); return { id: 'endless', endless: true, name: 'Endless hold', intro: 'No goals, no end. Keep your flame alive as long as you like.', w: S[0], h: S[1], seed: o.seed, me: [.46, .74], passages: [[.35, .56 + r() * .08], [.6, .56]], stairs: [[.5, .06], [.05, .92]], amber: o.amber, veins: 1.2, raid: { first: 300, every: 160, base: 3, grow: 1.5, boss: 8 }, raidsOn: o.raids, raidPower: o.power / 100, known: [], rivals: v, goals: [] }; };
  window.beginCarry = u => { if (u.f !== ME || u.st === 'cocoon' || !UID.get(u.id)) return; dropJob(u); u.held = true; u.path = null; u.tgt = 0; u.st = 'idle'; View.carry = { id: u.id, px: View.W / 2, py: View.H / 2, sticky: true }; UI.tip('Tap your own floor to set the creature down.'); };

  const unitAt = (x, y) => { let b = null, bd = .75; for (const u of G.units) { if (u.held || u.carried || (u.f !== ME && !G.vis[ix(u.x, u.y)])) continue; const d = hyp(u.x - x, u.y - .4 * KINDS[u.k].size - y) - (u.f === ME ? .1 : 0); if (d < bd) { bd = d; b = u; } } return b; };
  const rect = (a, b) => { const o = [], x0 = clamp(Math.min(a[0], b[0]) | 0, 0, G.w - 1), x1 = clamp(Math.max(a[0], b[0]) | 0, 0, G.w - 1), y0 = clamp(Math.min(a[1], b[1]) | 0, 0, G.h - 1), y1 = clamp(Math.max(a[1], b[1]) | 0, 0, G.h - 1); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.push(ix(x, y)); return o; };
  const say = s => { if (s) { UI.tip(s); Sound.play('no'); } };
  const setDown = () => { const k = View.carry; View.carry = null; const u = UID.get(k.id); if (!u) return; const [x, y] = View.toWorld(k.px, k.py); u.held = false; if (walkable(x, y, ME) && G.owner[ix(x, y)] === ME) { u.x = x; u.y = y; u.think = 0; u.lull = 0; u.flee = 0; const r = G.room[ix(x, y)]; u.st = 'idle'; if (u.k !== 'delver') { u.pref = [R.PIT, R.LORE, R.FORGE, R.GARDEN].includes(r) ? r : 0; if (r === R.NEST) u.st = 'sleep'; if (r === R.POOL) u.st = 'heal'; } fxBurst(x, y, '#ffe0b0', 10, 1.4); Sound.play('build'); } else say('Creatures can only be set down on your own floor.'); };
  const ghost = (a, b) => { const t = UI.tool, F = G.fac[ME]; if (t.k === 'dig') { const i = ix(clamp(a[0], 0, G.w - 1), clamp(a[1], 0, G.h - 1)), on = drag ? drag.on : !(G.mark[i] & 2); View.ghost = { tiles: rect(a, b), col: on ? '#ffc478' : '#ff6a50', ok: i => isSolid(G.type[i]) && !(G.type[i] === T.BED && G.seen[i]) }; } else if (t.k === 'room') { const ts = rect(a, b), n = ts.filter(canBuild).length; View.ghost = { tiles: ts, col: '#6fe3c9', ok: canBuild }; if (drag) { const e = $('#hint'); e.hidden = false; e.textContent = `${n} tile${n === 1 ? '' : 's'}, ${fmt(n * ROOMS[t.r].cost)} amber (you have ${fmt(F.amber)})`; } } else if (t.k === 'sell') View.ghost = { tiles: rect(a, b), col: '#ff8a70', ok: i => G.owner[i] === ME && (G.room[i] || G.traps.some(t => t.y * G.w + t.x === i)) }; else if (t.k === 'trap') View.ghost = { tiles: rect(b, b), col: '#6fe3c9', ok: canBuild }; else View.ghost = null; View.aim = t.k === 'power' ? [b[0], b[1], POWERS[t.p].area, G.fac[ME].glow >= powerCost(t.p) ? '#ffd79a' : '#ff6a50'] : null; };

  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    if (!G) return; Sound.start(); try { cv.setPointerCapture(e.pointerId); } catch (_) {} P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 2) { if (drag && drag.unit && View.carry) { const u = UID.get(View.carry.id); if (u) u.held = false; View.carry = null; } drag = null; View.ghost = View.aim = null; const [a, b] = [...P.values()]; pinch = { d: hyp(a[0] - b[0], a[1] - b[1]), z: cam.z, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; return; }
    if (P.size > 2) return; const w = View.toWorld(e.clientX, e.clientY);
    if (e.button === 1 || e.button === 2) { drag = { pan: true, right: e.button === 2, s: [e.clientX, e.clientY], c: [cam.x, cam.y] }; return; }
    if (View.carry) { View.carry.px = e.clientX; View.carry.py = e.clientY; drag = { drop: true, s: [e.clientX, e.clientY] }; return; }
    const t = UI.tool; drag = { s: [e.clientX, e.clientY], c: [cam.x, cam.y], w, tool: t.k };
    if (t.k === 'hand') { const u = unitAt(...w); drag.unit = u; drag.pan = !u || u.f !== ME || u.st === 'cocoon'; } else { if (t.k === 'dig' && inMap(...w)) drag.on = !(G.mark[ix(...w)] & 2); ghost(w, w); }
  });
  cv.addEventListener('pointermove', e => {
    if (!G) return; mouse = [e.clientX, e.clientY]; if (P.has(e.pointerId)) P.set(e.pointerId, mouse);
    if (pinch && P.size >= 2) { const [a, b] = [...P.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = View.scale(); cam.x -= (m[0] - pinch.m[0]) / s; cam.y -= (m[1] - pinch.m[1]) / s; pinch.m = m; View.zoomAt(m[0], m[1], pinch.z * hyp(a[0] - b[0], a[1] - b[1]) / Math.max(20, pinch.d)); cam.tz = cam.z; return; }
    if (View.carry) { View.carry.px = e.clientX; View.carry.py = e.clientY; if (!drag || drag.drop || drag.unit) return; }
    const w = View.toWorld(e.clientX, e.clientY); if (!drag) { if (UI.tool.k !== 'hand' && e.pointerType === 'mouse') ghost(w, w); return; }
    const far = hyp(e.clientX - drag.s[0], e.clientY - drag.s[1]) > 7; if (far) drag.moved = true;
    if (drag.pan) { if (drag.moved) { const s = View.scale(); cam.x = drag.c[0] - (e.clientX - drag.s[0]) / s; cam.y = drag.c[1] - (e.clientY - drag.s[1]) / s; View.bound(); } return; }
    if (drag.unit) { if (far && UID.get(drag.unit.id)) { beginCarry(drag.unit); if (View.carry) { View.carry.sticky = false; View.carry.px = e.clientX; View.carry.py = e.clientY; } } return; }
    if (drag.w) ghost(drag.w, w);
  });
  const up = (e, cancel) => {
    P.delete(e.pointerId); if (!G) { drag = pinch = null; return; } if (pinch) { if (!P.size) pinch = null; return; } if (!drag) return; const d = drag, w = View.toWorld(e.clientX, e.clientY), t = UI.tool; drag = null;
    if (View.carry && (d.drop || d.unit)) { setDown(); return; } if (cancel) { View.ghost = View.aim = null; return; }
    if (d.pan && (d.moved || d.right)) { if (d.right && !d.moved) { UI.setTool({ k: 'hand' }); UI.select(null); } return; }
    if (d.tool === 'hand') { const u = d.unit; if (u) UI.select({ u: u.id }); else if (inMap(...w)) { if (G.rally && hyp(G.rally.x + .5 - w[0], G.rally.y + .1 - w[1]) < .8) { G.rally = null; UI.tip('Banner lifted.'); } else UI.select({ i: ix(...w) }); } return; }
    if (t.k === 'dig') markDig(rect(d.w, w), d.on); if (t.k === 'room') say(buildRoom(t.r, rect(d.w, w))); if (t.k === 'sell') say(sellTiles(rect(d.w, w))); if (t.k === 'trap') say(placeTrap(t.t, ...w)); if (t.k === 'power') say(cast(t.p, ...w));
    if (e.pointerType !== 'mouse') View.ghost = View.aim = null; else ghost(w, w); if (t.k === 'room') setTimeout(() => { if (!UI.tipT || $('#hint').textContent.includes('you have')) UI.hint(); }, 900);
  };
  cv.addEventListener('pointerup', e => up(e)); cv.addEventListener('pointercancel', e => up(e, true)); cv.addEventListener('pointerleave', () => { if (!drag) View.ghost = View.aim = null; });
  cv.addEventListener('wheel', e => { e.preventDefault(); if (!G) return; const k = e.deltaMode === 1 ? 30 : 1; cam.tz = clamp(cam.tz * Math.exp(-clamp(e.deltaY * k, -240, 240) * (e.ctrlKey ? .009 : .0016)), Z_MIN, Z_MAX); cam.ax = e.clientX; cam.ay = e.clientY; cam.at = 1; }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault());
  addEventListener('resize', () => View.resize()); addEventListener('blur', () => keys.clear());
  addEventListener('keydown', e => {
    if (/INPUT|SELECT/.test(e.target.tagName)) { if (e.key === 'Escape') UI.hide(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'escape') { if (UI.panel) { if (UI.panel !== 'over') UI.hide(); } else if (G) { if (UI.tool.k !== 'hand' || UI.tab) UI.setTool({ k: 'hand' }); else if (UI.sel) UI.select(null); else UI.show('menu'); } return; }
    if (!G || UI.panel) return; keys.add(k); const n = '123456'.indexOf(k); if (n >= 0 && k) UI.choose(['hand', 'dig', 'rooms', 'powers', 'traps', 'lore'][n]);
    if (k === ' ') { e.preventDefault(); UI.setSpeed(UI.speed ? 0 : UI.last); } if (k === 'h') goHome(); if (k === 'r') UI.show('raid'); if (k === 'b') { UI.tab = 'powers'; UI.setTool({ k: 'power', p: 'rally' }, true); } if (k === '+' || k === '=') cam.tz = clamp(cam.tz * 1.25, Z_MIN, Z_MAX); if (k === '-') cam.tz = clamp(cam.tz / 1.25, Z_MIN, Z_MAX);
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('pagehide', () => saveGame()); document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });

  // title scene: a layered cavern with the flame at its heart
  function titleScene(t) {
    const c = View.c, W = View.W, H = View.H; c.setTransform(View.dpr, 0, 0, View.dpr, 0, 0); const A = Art.bind(c), wide = W > 760, fx = W * (wide ? .7 : .62), fy = H * (wide ? .74 : .86), u = Math.min(H * .2, W * .17), g = c.createRadialGradient(fx, fy - u, u * .2, fx, fy - u, Math.max(W, H) * .8); g.addColorStop(0, '#ff9668'); g.addColorStop(.16, '#c24c56'); g.addColorStop(.45, '#5d2850'); g.addColorStop(1, '#1d0f20'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const cols = ['#7d3350', '#532245', '#331735', '#1c0d20']; cols.forEach((col, L) => { const r = rng(40 + L), up = H * (.34 - L * .075), lo = H * (.7 + L * .085); A.path(col, c => { c.moveTo(0, 0); c.lineTo(0, up); for (let x = 0; x <= 22; x++) { const X = x / 21 * W, q = Math.abs(X - fx) / W, d = up * (.45 + q * .9) * (.55 + r() * .8); c.quadraticCurveTo(X - W / 52, d + r() * H * .09, X, d * .8); } c.lineTo(W, 0); }); A.path(col, c => { c.moveTo(0, H); c.lineTo(0, lo - H * .12); for (let x = 0; x <= 16; x++) { const X = x / 15 * W, q = Math.abs(X - fx) / W, y = lo - q * H * (.12 + L * .04) + r() * H * .035; c.quadraticCurveTo(X - W / 34, y - r() * H * .035, X, y); } c.lineTo(W, H); }); if (L === 1) for (let k = 0; k < 9; k++) { const x = fx + (r() - .5) * W * .8, s = H * (.05 + r() * .07); c.save(); c.translate(x, H * .8); shroom(A, 0, 0, s * 4, k, t); c.restore(); } });
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .5 + Math.sin(t * 5) * .04; c.drawImage(View.glow('#ff8a50'), fx - u * 4, fy - u * 4.8, u * 8, u * 8); c.restore();
    c.save(); c.translate(fx, fy); c.scale(u, u); wick(c, A, { x: -.5, y: -.5, hp: 1, mhp: 1, alive: true, hit: 0 }, ME, t, []); c.restore();
    const cast = [['shellback', -2.15, .5, 1.05, 1], ['delver', -1.35, .95, .85, 1], ['sporeling', 1.3, .95, .9, -1], ['lanternjaw', 1.95, .42, 1.1, -1], ['cindermoth', 1.1, -1.5, .8, -1], ['rustmite', .3, 1.2, .75, -1]]; for (const [k, x, y, s, f] of cast) { if (!wide && Math.abs(x) > 2.1) continue; c.save(); c.translate(fx + x * u, fy + y * u); A.el(0, 0, u * .3 * s, u * .08 * s, k === 'cindermoth' ? 'rgba(0,0,0,0)' : 'rgba(10,3,12,.45)'); c.scale(f * s * u, s * u); Art.draw(c, k, { t: t + x, walk: 0, hit: 0 }); c.restore(); }
    for (let k = 0; k < 46; k++) { const p = (t * (.03 + hash(k, 1) * .05) + hash(k, 2)) % 1; c.globalAlpha = Math.sin(p * 3.14) * .9; A.el(fx + (hash(k, 3) - .5) * W * .8 + Math.sin(t + k) * 14, H * (1 - p * .9), 1.2 + hash(k, 4) * 2, 1.2 + hash(k, 4) * 2, k % 4 ? '#ffc58a' : '#8ff5dc'); } c.globalAlpha = 1;
    if (wide) { const s = c.createLinearGradient(0, 0, W * .5, 0); s.addColorStop(0, 'rgba(23,10,24,.75)'); s.addColorStop(1, 'rgba(23,10,24,0)'); c.fillStyle = s; c.fillRect(0, 0, W * .5, H); } else { c.fillStyle = 'rgba(23,10,24,.35)'; c.fillRect(0, 0, W, H); }
  }

  let shown = null;
  function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(.05, (now - lastT) / 1000 || .016); lastT = now; Sound.music();
    if (!G) { shown = null; titleScene(now / 1000); return; }
    const pan = 11 / cam.z * dt; if (keys.has('w') || keys.has('arrowup')) cam.y -= pan; if (keys.has('s') || keys.has('arrowdown')) cam.y += pan; if (keys.has('a') || keys.has('arrowleft')) cam.x -= pan; if (keys.has('d') || keys.has('arrowright')) cam.x += pan; if (keys.size) View.bound();
    if (Math.abs(cam.tz - cam.z) > .001) View.zoomAt(cam.at ? cam.ax : View.W / 2, cam.at ? cam.ay : View.H / 2, cam.z + (cam.tz - cam.z) * Math.min(1, dt * 14)); else cam.at = 0;
    if (UI.speed) { acc += dt * UI.speed; let n = 0; while (acc > 1 / 60 && n++ < 14) { step(1 / 60); acc -= 1 / 60; } if (n > 13) acc = 0; }
    for (const [n] of FX.sounds.splice(0)) Sound.play(n);
    render(now, UI.speed ? dt : dt * .3);
    if ((uiT -= dt) <= 0) { uiT = .25; UI.tick(); } if ((saveT += dt) > 45) { saveT = 0; if (UI.speed) saveGame(); }
    if (G.over && shown !== G) { shown = G; store.del('save'); if (G.over === 'won' && !G.cfg.endless && !Progress.done.includes(G.cfg.id)) { Progress.done.push(G.cfg.id); store.set('progress', Progress); } setTimeout(() => { if (G && G.over) UI.show('over'); }, 1500); }
    if (!G.over) shown = null;
  }
  const start = d => { UI.title(); if (d && d.save) resume(d.save); requestAnimationFrame(frame); };
  const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ save: G && !G.over ? saveState() : null })); if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
