'use strict';
/* All sound is synthesised here: effects on demand, and a slow generative score. */
const Sound = {
  ctx: null, vol: { music: .5, fx: .7 }, last: {}, beat: 0, next: 0, heat: 0,
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try {
      const c = this.ctx = new A(); this.mus = c.createGain(); this.fx = c.createGain(); this.mus.connect(c.destination); this.fx.connect(c.destination);
      const len = c.sampleRate * 2.6, b = c.createBuffer(2, len, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
      const v = c.createConvolver(); v.buffer = b; const g = c.createGain(); g.gain.value = .5; v.connect(g); g.connect(this.mus); this.wet = v;
      const g2 = c.createGain(); g2.gain.value = .12; this.fx.connect(g2); g2.connect(v);
      const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; this.noise = nb;
      this.setVol(); this.next = c.currentTime + .3; c.resume().catch(() => {});
    } catch (e) { this.ctx = null; }
  },
  setVol() { if (this.ctx) { this.mus.gain.value = this.vol.music * .6; this.fx.gain.value = this.vol.fx * .7; } },
  tone(f, t, d, type = 'sine', g = .2, to = this.fx, slide = 0, att = .005) { const c = this.ctx, o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + d); a.gain.setValueAtTime(.0001, t); a.gain.linearRampToValueAtTime(g, t + att); a.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(a); a.connect(to); o.start(t); o.stop(t + d + .05); },
  hiss(t, d, f, q = 1, g = .2, type = 'bandpass', to = this.fx) { const c = this.ctx, s = c.createBufferSource(), l = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(l); l.connect(a); a.connect(to); s.start(t, Math.random()); s.stop(t + d + .05); },
  play(n) {
    const c = this.ctx; if (!c || !this.vol.fx) return; const t = c.currentTime, gap = { dig: .07, chip: .07, hit: .06, shoot: .06, zap: .08, claim: .1, coin: .1, snare: .15 }[n] || .12; if (t - (this.last[n] || -9) < gap) return; this.last[n] = t; const r = .92 + Math.random() * .16;
    switch (n) {
      case 'dig': this.hiss(t, .07, 700 * r, 1, .16); this.tone(110 * r, t, .06, 'triangle', .1, this.fx, .6); break;
      case 'chip': this.tone(1500 * r, t, .09, 'triangle', .06); this.hiss(t, .04, 3200, 2, .07); break;
      case 'crumble': this.hiss(t, .35, 320, .7, .3, 'lowpass'); break;
      case 'claim': this.tone(330 * r, t, .16, 'sine', .07); this.tone(495 * r, t + .05, .2, 'sine', .05); break;
      case 'coin': [880, 1174, 1318].forEach((f, i) => this.tone(f * r, t + i * .05, .16, 'triangle', .05)); break;
      case 'build': this.tone(140, t, .14, 'triangle', .25, this.fx, .7); this.hiss(t + .02, .12, 1200, 1, .12); break;
      case 'mark': this.tone(520 * r, t, .05, 'triangle', .06); break;
      case 'click': this.tone(660, t, .04, 'triangle', .05); break;
      case 'no': this.tone(180, t, .14, 'triangle', .12, this.fx, .75); break;
      case 'hit': this.hiss(t, .08, 1800 * r, 1.5, .14); this.tone(170 * r, t, .08, 'square', .04, this.fx, .5); break;
      case 'shoot': this.tone(720 * r, t, .13, 'sine', .07, this.fx, .4); break;
      case 'zap': this.hiss(t, .16, 4200, 3, .14); this.tone(1200 * r, t, .18, 'sawtooth', .04, this.fx, .2); break;
      case 'fire': this.hiss(t, .7, 600, .6, .3); break;
      case 'snare': this.tone(420 * r, t, .1, 'sawtooth', .06, this.fx, .4); break;
      case 'fall': this.tone(220 * r, t, .35, 'triangle', .12, this.fx, .4); break;
      case 'arrive': [293, 440, 587].forEach((f, i) => this.tone(f, t + i * .08, .5, 'sine', .08)); break;
      case 'level': [587, 740, 880].forEach((f, i) => this.tone(f, t + i * .06, .25, 'triangle', .05)); break;
      case 'heal': [440, 554, 659].forEach((f, i) => this.tone(f, t + i * .07, .6, 'sine', .07)); break;
      case 'goal': [392, 523, 659, 784].forEach((f, i) => this.tone(f, t + i * .09, .5, 'triangle', .08)); break;
      case 'horn': [98, 147].forEach((f, i) => this.tone(f, t + i * .28, .9, 'sawtooth', .1, this.fx, 0, .08)); break;
      case 'horn2': [220, 330].forEach((f, i) => this.tone(f, t + i * .12, .4, 'sawtooth', .05, this.fx, 0, .04)); break;
      case 'win': case 'takeover': [294, 370, 440, 587, 740].forEach((f, i) => this.tone(f, t + i * .13, 1.2, 'triangle', .1)); break;
      case 'lose': [294, 277, 220, 147].forEach((f, i) => this.tone(f, t + i * .35, 1.3, 'triangle', .12)); break;
    }
  },
  // Score: 7-beat cycle in D dorian. Drone, plucked line, and drums that rise with danger.
  music() {
    const c = this.ctx; if (!c || c.state !== 'running') return; if (this.next < c.currentTime - 1) this.next = c.currentTime + .05;
    while (this.next < c.currentTime + .25) {
      const t = this.next, b = this.beat++, bar = b / 14 | 0, k = b % 14, S = [146.8, 164.8, 174.6, 220, 246.9, 293.7, 329.6, 349.2, 440], root = [73.4, 65.4, 87.3, 73.4][(bar >> 1) % 4];
      if (k === 0) for (const [m, g] of [[1, .1], [1.5, .05], [2.005, .04]]) { const o = c.createOscillator(), l = c.createBiquadFilter(), a = c.createGain(); o.type = 'sawtooth'; o.frequency.value = root * m; l.type = 'lowpass'; l.frequency.setValueAtTime(140, t); l.frequency.linearRampToValueAtTime(420, t + 2.4); l.frequency.linearRampToValueAtTime(140, t + 5); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 1.5); a.gain.linearRampToValueAtTime(0, t + 5.4); o.connect(l); l.connect(a); a.connect(this.mus); a.connect(this.wet); o.start(t); o.stop(t + 5.5); }
      const h = hash(bar % 8 * 31 + k, 7 + (bar >> 3)); if ([0, 3, 5, 8, 10, 12].includes(k) ? h < .62 : h < .12) { const n = S[(h * 977 | 0) % S.length] * (h > .4 ? 2 : 1); this.tone(n, t, 1.4, 'triangle', .07, this.mus); this.tone(n * 2.76, t, .2, 'sine', .015, this.mus); this.tone(n, t, 1.2, 'sine', .06, this.wet); }
      if (this.heat > .15) { const g = Math.min(1, this.heat); if ([0, 3, 6, 8, 11].includes(k)) this.tone(k ? 62 : 74, t, .3, 'sine', .4 * g, this.mus, .5); if (k % 2) this.hiss(t, .05, 5200, 1, .045 * g, 'highpass', this.mus); if (k === 0 || k === 8) this.tone(root * 2, t, .45, 'sawtooth', .045 * g, this.mus, 0, .03); }
      this.next += this.heat > .15 ? .27 : .34;
    }
  }
};
