// Rhythm-race engine: Swimming (freestyle / backstroke / butterfly / breaststroke), Rowing (single/double/quad sculls) and Cycling (gears, slopes, drafting).
// Player speed comes from a physical drag model driven by your tap rhythm; 5 rivals follow analytic acceleration profiles tuned to the difficulty.
import { clamp, lerp, TAU, makeRng, shade } from '../core/util.js';
import { personSide, resolveLook, text, rrect, shadow, crowd, vgrad, vignette } from '../core/draw.js';
import { W, H, button, bar, panel, pill, Toasts, Countdown } from '../core/engine.js';
import { t, num, fmtTime } from '../core/i18n.js';
import { Sound, vibrate } from '../core/audio.js';
import { fieldNames } from '../core/field.js';

const SW50 = { free: [38, 22.8], back: [41, 25.2], fly: [42, 24.4], breast: [47, 27.2] };
const STY = { free: { ideal: 0.34, win: 0, vmax: 2.35 }, back: { ideal: 0.40, win: 0, vmax: 2.12 }, fly: { ideal: 0.62, win: 0.18, vmax: 2.25 }, breast: { ideal: 0.82, win: 0.55, vmax: 1.9 } };
const CAPS = ['#e63946', '#2a6fdb', '#f59e0b', '#16a34a', '#8b45c8', '#f4d03f'];
const PXM = 24;

export class RaceMatch {
  constructor(sport, cfg) {
    this.sport = sport; this.cfg = cfg; this.rng = makeRng(cfg.seed || 51); this.auto = !!cfg.auto; this.training = !!cfg.training; const o = cfg.opts || {}; this.o = o; this.diff = clamp(cfg.diff | 0, 0, 5);
    this.attrs = cfg.me.attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 }; this.names = fieldNames(cfg, 5); this.toasts = new Toasts(); this.done = false; this.result = null; this.endDelay = 1.8; this.t = 0; this.stT = 0; this.seedLook = (cfg.seed || 1) & 0xff;
    const len = o.len || 'quick'; this.look = resolveLook(cfg.me.look);
    if (sport === 'swim') { this.style = o.style || 'free'; this.S = STY[this.style]; const laps = len === 'std' ? 2 : 1; this.D = 50 * laps; const base = SW50[this.style]; this.TL = base.map((v) => v * laps * (1 + 0.05 * (laps - 1))); this.tau = 1.5; this.dtMax = 0; }
    else if (sport === 'row') { this.boat = o.boat || 'single'; this.D = len === 'std' ? 500 : 300; const f = this.D === 500 ? 1 : 0.6, bf = { single: 1, double: 0.93, quad: 0.87 }[this.boat] || 1; this.TL = [165 * f * bf * 0.99, 99 * f * bf]; this.tau = 3.5; this.period = 1.7; }
    else { this.D = len === 'std' ? 2000 : 1000; const f = this.D / 1000; this.TL = [135 * f, 70 * f]; this.tau = 4; this.gearK = [0.9, 1.3, 1.8, 2.4, 3.1, 4.0]; this.gear = 2; this.ideal = 4.6; }
    this.mid = lerp(this.TL[0], this.TL[1], 0.5); this.fastest = this.TL[1]; this.racers = [];
    const lane = this.rng.int(1, 4); this.lane = lane; let k = 0;
    for (let i = 0; i < 6; i++) {
      if (i === lane) { this.racers.push({ me: true, lane: i, x: 0, v: 0, fin: null, name: cfg.me.name, cap: CAPS[i % 6], look: this.look }); continue; }
      if (this.training) continue;
      const T = lerp(this.TL[0], this.TL[1], this.diff / 5) * (1 + this.rng.gauss() * 0.014 + (k - 2) * 0.012); const vm = this.D / (T - this.tau * (1 - Math.exp(-T / this.tau)));
      this.racers.push({ me: false, lane: i, x: 0, v: 0, T, vm, fin: null, name: this.names[k], cap: CAPS[i % 6], look: resolveLook({ skin: this.rng.int(0, 5), hair: this.rng.int(0, 5), hairColor: this.rng.int(0, 6), shirt: this.rng.int(0, 9), shorts: this.rng.int(0, 5) }) }); k++;
    }
    this.me = this.racers.find((r) => r.me); this.phase = 'marks'; this.pt = 0; this.time = 0; this.energy = 1; this.cx = 0; this.last = null; this.lastT = -9; this.strokes = 0; this.bd = 0; this.pause = 0; this.rtime = null; this.warn = 0; this.cad = 0; this.taps = []; this.splash = []; this.quality = 0; this.turnArm = false; this.lapDone = 0; this.dive = 0; this.autoT = 0; this.flash = 0; this.slopeV = 0;
    this.pa = null; this.beatT = 0; this.pend = null; this.pw = 430 + 300 * clamp((this.attrs.power - 0.5) / 0.5, 0, 1) + 120 * clamp((this.attrs.speed - 0.5) / 0.5, 0, 1); let vt = 3.9 + 1.1 * clamp((this.attrs.power - 0.5) / 0.5, 0, 1); const bsp = 1 / ({ single: 1, double: 0.93, quad: 0.87 }[this.boat] || 1); vt *= bsp; this.rowI = (0.2 * vt + 0.12 * vt * vt) * this.period;
    this.swV = 0; this.sv = this.S ? this.S.vmax * (0.80 + 0.12 * clamp((this.attrs.speed - 0.5) / 0.5, 0, 1)) : 0; this.pulse = this.S ? (0.55 * this.sv + 0.35 * this.sv * this.sv) * this.S.ideal : 0;
    if (sport === 'cycle') { this.elev = [0]; for (let x = 5; x <= this.D + 50; x += 5) this.elev.push(this.elev[this.elev.length - 1] + this.slope(x) * 5); }
  }
  say(s, c, z) { this.toasts.add(s, c, 1.1, z || 38); }
  slope(x) { return 0.028 * Math.sin(x / 190) + 0.018 * Math.sin(x / 73 + 1); }
  elevAt(x) { const i = clamp(x / 5, 0, this.elev.length - 1.001), a = Math.floor(i); return lerp(this.elev[a], this.elev[a + 1], i - a); }
  fat() { return 0.62 + 0.38 * clamp(this.energy / 0.35, 0, 1); }
  // ------------------------------------------------------------------ input
  tap(id) {
    if (this.phase === 'marks' || this.phase === 'set') { if (id === 'c' && this.sport === 'swim') return; this.warn++; this.say(t('ath.false'), '#ff5a4a', 44); Sound.sfx('buzzer'); this.pt = 0; this.phase = 'marks'; if (this.warn >= 2) { this.dq = true; this.end(true); } return; }
    if (this.phase !== 'race' || this.done) return;
    if (this.sport === 'swim') this.swimTap(id); else if (this.sport === 'row') this.rowTap(id); else this.cycleTap(id);
  }
  swimTap(id) {
    const S = this.S, now = this.time; if (this.pause > 0) return;
    if (id === 'c') { // breathe or turn
      if (this.turnArm) { this.turnQ = 1; return; }
      if (this.style === 'back') return; this.bd = Math.max(0, this.bd - 0.45); this.pause = 0.18; Sound.sfx('waterStroke'); this.flash = 0.15; return;
    }
    if (id !== 'a' && id !== 'b') return;
    let valid = false;
    if (S.win === 0) { valid = this.last !== id; this.last = id; this.lastT = now; }
    else { if (this.pend && this.pend.id !== id && now - this.pend.t <= S.win) { valid = true; this.pend = null; } else this.pend = { id, t: now }; }
    if (!valid) return;
    const dt = now - (this.lastStroke == null ? now - S.ideal : this.lastStroke); this.lastStroke = now;
    const q = clamp(1 - Math.abs(dt - S.ideal) / (S.ideal * 0.9), 0.15, 1); this.quality = lerp(this.quality, q, 0.5);
    let pulse = this.pulse * (0.35 + 0.65 * q) * this.fat(); if (this.bd > 1) pulse *= 0.6; if (this.sv) { /* fine */ }
    if (this.style === 'back') pulse *= 1.0;
    this.me.v += pulse * (this.dive > 0 ? 0.5 : 1); this.strokes++; this.bd = Math.min(1.4, this.bd + (this.style === 'back' ? 0.02 : 0.085)); this.energy = clamp(this.energy - 0.0042 * (this.D / 50 > 1 ? 1.6 : 1) * (1.3 - this.attrs.stamina), 0, 1);
    this.splash.push({ x: this.me.x + 0.5, y: this.lane, t: 0 }); Sound.sfx('waterStroke');
  }
  rowTap(id) {
    const now = this.time; const n = this.me; const beat = (now % this.period) / this.period; // 0 at the catch
    const off = Math.min(beat, 1 - beat) * this.period;
    if (id === 'a') { const q = clamp(1 - off / 0.38, 0.1, 1); this.pa = { t: now, q }; this.quality = lerp(this.quality, q, 0.5); n.v += 0.62 * this.rowI * (0.3 + 0.7 * q) * this.fat(); this.energy = clamp(this.energy - 0.0055 * (1.3 - this.attrs.stamina), 0, 1); this.strokes++; Sound.sfx('waterStroke'); this.splash.push({ x: n.x, y: this.lane, t: 0 }); }
    else if (id === 'b') { if (this.pa && now - this.pa.t > 0.25 && now - this.pa.t < 1.1) { n.v += 0.38 * this.rowI * (0.3 + 0.7 * this.pa.q) * this.fat(); this.pa = null; Sound.sfx('swish'); } }
  }
  cycleTap(id) {
    if (id === 'c') { this.gear = Math.min(5, this.gear + 1); Sound.sfx('clank'); return; } if (id === 'd') { this.gear = Math.max(0, this.gear - 1); Sound.sfx('clank'); return; }
    if (id !== 'a' && id !== 'b') return; if (this.last === id) return; this.last = id; this.strokes++; this.taps.push(this.time); if (this.taps.length > 5) this.taps.shift(); Sound.sfx('step');
  }
  // ------------------------------------------------------------------ update
  update(dt, inp) {
    this.toasts.update(dt); this.t += dt; if (this.done) return;
    if (!this.auto) { ['a', 'b', 'c', 'd'].forEach((k) => { if (inp.pressed(k)) this.tap(k); }); }
    this.pt += dt; this.flash = Math.max(0, this.flash - dt);
    if (this.phase === 'marks') { if (this.pt > 1.8) { this.phase = 'set'; this.pt = 0; this.gunWait = this.rng.range(1.0, 2.2); this.say(t('ath.set'), '#ffd23f', 40); Sound.sfx('beep'); } }
    else if (this.phase === 'set') { if (this.pt >= this.gunWait) { this.phase = 'race'; this.pt = 0; this.time = 0; Sound.sfx('gun'); this.say(t('ath.go'), '#7CFF8A', 54); this.autoT = 0.25; if (this.sport === 'swim') this.dive = 0.9; this.startReal = performance.now(); } }
    if (this.phase === 'race') this.raceStep(dt, inp);
    this.cx = lerp(this.cx, this.me.x, Math.min(1, dt * 6));
    Sound.crowd(0.25);
  }
  autoPlay(dt) {
    this.autoT -= dt; if (this.autoT > 0) return;
    if (this.sport === 'swim') { const S = this.S; this.autoT += S.ideal * (S.win ? 1 : 1) * (1 + this.rng.gauss() * 0.04); if (S.win) { this.tap('a'); this.tap('b'); } else this.tap(this.last === 'a' ? 'b' : 'a'); if (this.bd > 0.7) this.tap('c'); if (this.turnArm) this.tap('c'); }
    else if (this.sport === 'row') { const beat = this.time % this.period; this.autoT += 0.06; if (beat < 0.05 && !this.autoDid) { this.tap('a'); this.autoDid = true; this.autoB = this.time + 0.5; } if (beat > 0.2) this.autoDid = false; if (this.autoB && this.time >= this.autoB) { this.tap('b'); this.autoB = 0; } }
    else { this.autoT += 1 / (this.ideal * 0.98); this.tap(this.last === 'a' ? 'b' : 'a'); const cw = this.me.v / this.gearK[this.gear]; if (cw > 5.2 && this.gear < 5) this.tap('c'); else if (cw < 3.6 && this.gear > 0) this.tap('d'); }
  }
  raceStep(dt, inp) {
    this.time += dt; const m = this.me; if (this.auto) this.autoPlay(dt); this.pause = Math.max(0, this.pause - dt); this.dive = Math.max(0, this.dive - dt); void inp;
    if (this.sport === 'swim') {
      if (this.dive > 0 && this.time < 0.1) { m.v = 3.3; } const S = this.S; const drag = 0.55 * m.v + 0.35 * m.v * m.v; m.v = Math.max(0, m.v - drag * dt); m.x += m.v * dt;
      const wall = (Math.floor(m.x / 50) + 1) * 50; this.turnArm = this.D > 50 && wall < this.D && wall - m.x < 4 && wall - m.x > 0;
      if (this.D > 50 && m.x >= wall && wall < this.D && this.lapDone < Math.round(wall / 50)) { this.lapDone = Math.round(wall / 50); const ok = this.turnQ; this.turnQ = 0; m.v = ok ? 2.9 : 1.3; this.say(ok ? t('ath.perfect') : t('ath.ok'), ok ? '#ffd23f' : '#fff', 34); Sound.sfx('splash'); }
      if (this.bd > 1 && Math.random() < 0.01) this.say(t('swim.breathe'), '#ff8c7a', 26); void S;
    } else if (this.sport === 'row') { const drag = 0.2 * m.v + 0.12 * m.v * m.v; m.v = Math.max(0, m.v - drag * dt); m.x += m.v * dt; this.energy = clamp(this.energy + 0.002 * dt, 0, 1); }
    else {
      let cadTap = 0; if (this.taps.length >= 3) { const n = this.taps.length; cadTap = (n - 1) / Math.max(this.taps[n - 1] - this.taps[0], 0.05); if (this.time - this.taps[n - 1] > 0.35) cadTap *= Math.max(0, 1 - (this.time - this.taps[n - 1] - 0.35) * 1.8); } else if (this.taps.length) cadTap = 1.5;
      this.cad = lerp(this.cad, cadTap, Math.min(1, dt * 12)); const pace = clamp(this.cad / this.ideal, 0, 1.2), wc = m.v / this.gearK[this.gear], match = 1 - clamp(Math.abs(wc - this.ideal) / this.ideal, 0, 1);
      const P = this.pw * Math.pow(Math.min(pace, 1.05), 1.1) * (0.35 + 0.65 * match) * this.fat(); this.energy = clamp(this.energy - Math.pow(pace, 2.4) * dt / (this.mid * 1.5), 0, 1);
      let draft = 1; this.racers.forEach((r) => { if (!r.me && r.x > m.x && r.x - m.x < 7) draft = 0.62; }); this.drafting = draft < 1;
      const sl = this.slope(m.x), F = 0.008 * 90 * 9.81 + 90 * 9.81 * sl + 0.5 * 1.2 * 0.32 * draft * m.v * m.v; const a = (P / Math.max(m.v, 2.5) - F) / 90; m.v = Math.max(0, m.v + a * dt); m.x += m.v * dt; this.slopeV = sl;
    }
    this.racers.forEach((r) => { if (r.me) return; const tt = this.time; r.x = r.fin != null ? this.D + (tt - r.fin) * r.vm * 0.4 : r.vm * (tt - this.tau * (1 - Math.exp(-tt / this.tau))); r.v = r.vm * (1 - Math.exp(-tt / this.tau)); if (r.x >= this.D && r.fin == null) r.fin = r.T; });
    this.splash.forEach((s) => { s.t += dt; }); this.splash = this.splash.filter((s) => s.t < 0.7);
    if (m.x >= this.D && m.fin == null) { const over = (m.x - this.D) / Math.max(m.v, 0.5); m.fin = this.time - over; this.finT = this.time; this.say(t('ath.finish') + ' ' + fmtTime(m.fin), '#ffd23f', 40); Sound.sfx('cheer'); }
    if (m.fin != null) { m.v = Math.max(0, m.v - dt * 1.5); if (this.time - this.finT > 2.2 || this.racers.every((r) => r.fin != null)) this.end(); }
    if (this.time > this.TL[0] * 2.2 && m.fin == null) this.end();
  }
  end(dq) {
    if (this.done) return; this.done = true; const m = this.me;
    const fins = this.racers.map((r) => ({ name: r.name, v: r.me ? (m.fin != null && !dq ? m.fin : 999) : r.T, me: r.me, time: true })).sort((a, b) => a.v - b.v);
    const place = fins.findIndex((f) => f.me) + 1, n = fins.length, val = m.fin != null && !dq ? m.fin : null;
    const key = this.sport === 'swim' ? 'swim.' + this.style + '.' + this.D : this.sport === 'row' ? 'row.' + this.boat + '.' + this.D : 'cycle.' + this.D;
    this.result = { won: this.training ? (val != null && val <= this.mid) : place === 1, place: this.training ? 1 : place, n, medal: place <= 3 && !this.training, value: val, unit: 's', board: this.training ? null : fins, boardLow: true, training: this.training,
      rows: [['stat.time', val != null ? fmtTime(val) : t('ath.dq')], ['stat.strokes', num(this.strokes)], ['stat.rank', num(place) + '/' + num(n)]], perf: val != null ? clamp((this.TL[0] - val) / (this.TL[0] - this.TL[1]), 0, 1) : 0, record: val != null ? { key, value: val, better: 'min', unit: 's' } : null };
    Sound.sfx(place <= 3 ? 'win' : 'lose');
  }
  // ------------------------------------------------------------------ drawing
  drawSwim(ctx, t0) {
    vgrad(ctx, 0, 0, W, H, '#0b2a4a', '#0b3a66'); const LH = 56, y0 = 126, camx = this.cx - 6, off = (x) => 160 + (x - camx) * PXM;
    // pool
    vgrad(ctx, 0, y0, W, LH * 6, '#2bb2e8', '#1b8fd0'); for (let i = 0; i < 60; i++) { const x = ((i * 77 - camx * 9) % (W + 120)) - 40; ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(x, y0 + (i * 37) % (LH * 6), 60, 3); }
    for (let l = 0; l < 6; l++) { const cy = y0 + l * LH + LH / 2; ctx.fillStyle = 'rgba(20,50,110,.5)'; ctx.fillRect(0, cy - 3, W, 6); for (let m = 0; m <= 50 * Math.ceil(this.D / 50) + 5; m += 5) { const x = off(m); if (x < -20 || x > W + 20) continue; ctx.fillStyle = 'rgba(20,50,110,.45)'; ctx.fillRect(x - 1, cy - 12, 2, 24); } }
    for (let l = 0; l <= 6; l++) { const y = y0 + l * LH; for (let x = -((camx * PXM) % 28); x < W; x += 28) { ctx.fillStyle = (Math.floor((x + camx * PXM) / 28) % 2) ? '#e63946' : '#f5f5f5'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); } }
    // walls
    for (let m = 0; m <= this.D; m += 50) { const x = off(m); if (x > -60 && x < W + 60) { ctx.fillStyle = '#e8e8ee'; ctx.fillRect(x - (m === 0 ? 14 : 0), y0 - 4, 14, LH * 6 + 8); ctx.fillStyle = '#ffd23f'; for (let l = 0; l < 6; l++) ctx.fillRect(x - (m === 0 ? 10 : -2), y0 + l * LH + 14, 6, 28); } }
    const fx = off(this.D); if (fx > -40 && fx < W + 40) text(ctx, 'FINISH', fx - 6, y0 - 16, { size: 14, weight: '900' });
    // stands
    crowd(ctx, 0, 0, W, y0 - 6, { rows: 3, seed: this.seedLook + 61, t: t0, excite: 0.2, dark: 0.35 }); crowd(ctx, 0, y0 + LH * 6 + 6, W, H - (y0 + LH * 6 + 6), { rows: 2, seed: this.seedLook + 62, t: t0, excite: 0.2, dark: 0.45 });
    this.racers.forEach((r) => { const cy = y0 + r.lane * LH + LH / 2, x = off(r.x), ph = r.x * 1.9; this.swimmer(ctx, x, cy, ph, r, r.me); });
    this.splash.forEach((s) => { const x = off(s.x), y = y0 + s.y * LH + LH / 2; ctx.fillStyle = 'rgba(255,255,255,' + (0.7 - s.t) + ')'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(x - 8 - s.t * 30 - i * 5, y + Math.sin(i * 2 + s.t * 9) * 8, 2.5 + s.t * 4, 0, TAU); ctx.fill(); } });
  }
  swimmer(ctx, x, y, ph, r, me) {
    const sp = clamp(r.v / 2, 0, 1.3); ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.1 + sp * 0.12) + ')'; ctx.beginPath(); ctx.ellipse(-26 - sp * 10, 0, 22 + sp * 14, 9, 0, 0, TAU); ctx.fill();
    const flyStyle = me && this.style === 'fly' || false, arm = (a, off) => { ctx.strokeStyle = r.look.skin; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(8, off); ctx.lineTo(8 + Math.cos(a) * 24, off + Math.sin(a) * 18 * (off > 0 ? 1 : -1)); ctx.stroke(); };
    const a1 = Math.sin(ph * 1.6) * 1.0, a2 = flyStyle ? a1 : Math.sin(ph * 1.6 + Math.PI) * 1.0; arm(a1 - 0.2, 8); arm(a2 - 0.2, -8);
    ctx.fillStyle = r.look.skin; ctx.beginPath(); ctx.ellipse(0, 0, 22, 9, 0, 0, TAU); ctx.fill(); ctx.fillStyle = r.look.shorts; ctx.beginPath(); ctx.ellipse(-12, 0, 10, 8.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = r.cap; ctx.beginPath(); ctx.arc(24, 0, 7.5, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(22, -1, 5, 2);
    ctx.strokeStyle = r.look.skin; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(-38, Math.sin(ph * 3.2) * 6); ctx.stroke();
    ctx.restore(); if (me) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x + 8, y - 20); ctx.lineTo(x + 2, y - 30); ctx.lineTo(x + 14, y - 30); ctx.fill(); }
  }
  drawRow(ctx, t0) {
    vgrad(ctx, 0, 0, W, H, '#0d2a40', '#164a66'); const LH = 56, y0 = 126, camx = this.cx - 6, off = (x) => 160 + (x - camx) * PXM;
    vgrad(ctx, 0, y0, W, LH * 6, '#2f8fb8', '#256f98'); for (let i = 0; i < 80; i++) { const x = ((i * 91 + t0 * 20 - camx * 18) % (W + 100)) - 30; ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(x, y0 + (i * 43) % (LH * 6), 26, 2); }
    for (let l = 0; l <= 6; l++) { const y = y0 + l * LH; for (let m = 0; m <= this.D + 20; m += 4) { const x = off(m); if (x < -10 || x > W + 10) continue; ctx.fillStyle = (m / 4) % 2 ? '#ff7a1a' : '#f5f5f5'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, TAU); ctx.fill(); } }
    for (let m = 0; m <= this.D; m += 50) { const x = off(m); if (x < -20 || x > W + 20) continue; ctx.fillStyle = m === this.D ? '#fff' : 'rgba(255,255,255,.4)'; ctx.fillRect(x - 1, y0, 3, LH * 6); text(ctx, num(m), x, y0 - 12, { size: 12, color: '#cde' }); }
    crowd(ctx, 0, 0, W, y0 - 28, { rows: 3, seed: this.seedLook + 63, t: t0, excite: 0.2, dark: 0.4 }); crowd(ctx, 0, y0 + LH * 6 + 6, W, H - (y0 + LH * 6 + 6), { rows: 2, seed: this.seedLook + 64, t: t0, excite: 0.2, dark: 0.5 });
    this.racers.forEach((r) => { const cy = y0 + r.lane * LH + LH / 2, x = off(r.x), phase = ((r.me ? this.time : this.time) / this.period + r.lane * 0.07) % 1, sweep = Math.sin(phase * TAU); const nr = this.boat === 'quad' ? 4 : this.boat === 'double' ? 2 : 1;
      ctx.save(); ctx.translate(x, cy); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.ellipse(-70, 0, 60 + r.v * 6, 6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f5f5f8'; ctx.beginPath(); ctx.ellipse(0, 0, 14 * nr + 38, 6.5, 0, 0, TAU); ctx.fill(); ctx.fillStyle = r.cap; ctx.beginPath(); ctx.ellipse(8 * nr + 22, 0, 12, 4.5, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; ctx.stroke();
      for (let i = 0; i < nr; i++) { const rx = 14 * (nr - 1) / 2 * 0 + (i - (nr - 1) / 2) * 22 + 4; const ang = sweep * 0.55; ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(rx, 3); ctx.lineTo(rx + Math.sin(ang) * 26, 22 + Math.abs(Math.cos(ang)) * 0); ctx.moveTo(rx, -3); ctx.lineTo(rx + Math.sin(ang) * 26, -22); ctx.stroke(); ctx.fillStyle = r.cap; ctx.fillRect(rx + Math.sin(ang) * 26 - 3, 19, 8, 6); ctx.fillRect(rx + Math.sin(ang) * 26 - 3, -25, 8, 6); ctx.fillStyle = r.look.shirt; ctx.beginPath(); ctx.arc(rx - sweep * 4, 0, 6, 0, TAU); ctx.fill(); ctx.fillStyle = r.look.skin; ctx.beginPath(); ctx.arc(rx - sweep * 4 + 5, 0, 4, 0, TAU); ctx.fill(); }
      ctx.restore(); if (r.me) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, cy - 22); ctx.lineTo(x - 6, cy - 32); ctx.lineTo(x + 6, cy - 32); ctx.fill(); } });
    this.splash.forEach((s) => { const x = off(s.x), y = y0 + s.y * LH + LH / 2; ctx.fillStyle = 'rgba(255,255,255,' + (0.6 - s.t) + ')'; ctx.beginPath(); ctx.arc(x - 20 - s.t * 30, y + 22, 3 + s.t * 5, 0, TAU); ctx.arc(x - 20 - s.t * 30, y - 22, 3 + s.t * 5, 0, TAU); ctx.fill(); });
    // beat ring
    if (this.phase === 'race' && !this.auto) { const b = (this.time % this.period) / this.period, cx = W / 2, cy = 110; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 22, 0, TAU); ctx.stroke(); const rr = 22 + (1 - b) * 36; ctx.strokeStyle = b > 0.9 || b < 0.1 ? '#7CFF8A' : '#ffd23f'; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.stroke(); }
  }
  drawCycle(ctx, t0) {
    const camx = this.cx - 5, off = (x) => 220 + (x - camx) * 14, e0 = this.elevAt(camx);
    vgrad(ctx, 0, 0, W, 330, '#6fb7ee', '#cfe8f8'); for (let k = 0; k < 3; k++) { ctx.fillStyle = ['#8fb9a0', '#6f9f7e', '#4f8a5e'][k]; ctx.beginPath(); ctx.moveTo(0, 340); for (let x = 0; x <= W; x += 40) ctx.lineTo(x, 300 - k * 14 - Math.sin((x + camx * (1.5 + k * 1.6) * 6) * 0.007 + k) * (28 + k * 8) - Math.cos((x + camx * (2 + k)) * 0.013) * 10); ctx.lineTo(W, 340); ctx.fill(); }
    ctx.fillStyle = '#4a8f46'; ctx.fillRect(0, 330, W, H);
    const roadY = (x) => 420 - (this.elevAt(x) - e0) * 14 * 1.4;
    // road
    ctx.fillStyle = '#4a4e58'; ctx.beginPath(); ctx.moveTo(0, roadY(camx - 220 / 14) + 40); for (let sx = 0; sx <= W; sx += 20) { const x = camx + (sx - 220) / 14; ctx.lineTo(sx, roadY(x) - 40); } for (let sx = W; sx >= 0; sx -= 20) { const x = camx + (sx - 220) / 14; ctx.lineTo(sx, roadY(x) + 48); } ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 3; ctx.setLineDash([22, 18]); ctx.beginPath(); for (let sx = 0; sx <= W; sx += 20) { const x = camx + (sx - 220) / 14; if (sx === 0) ctx.moveTo(sx, roadY(x) + 4); else ctx.lineTo(sx, roadY(x) + 4); } ctx.stroke(); ctx.setLineDash([]);
    for (let m = Math.floor(camx / 50) * 50; m < camx + 70; m += 50) { const sx = off(m); if (m < 0 || m > this.D) continue; ctx.fillStyle = m === this.D ? '#fff' : 'rgba(255,255,255,.5)'; ctx.fillRect(sx - 1.5, roadY(m) - 40, 3, 90); text(ctx, num(m), sx, roadY(m) - 52, { size: 12, color: '#fff' }); }
    { const sx = off(this.D); if (sx > -30 && sx < W + 30) for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? '#111' : '#fff'; ctx.fillRect(sx - 6, roadY(this.D) - 40 + i * 10, 12, 10); } }
    this.racers.slice().sort((a, b) => a.lane - b.lane).forEach((r) => { const x = off(r.x), ry = roadY(r.x) + (r.lane - 2.5) * 7 + 18, ang = Math.atan2(roadY(r.x + 1) - roadY(r.x), 14); if (x < -80 || x > W + 80) return; const ph = r.x * 1.3 + r.lane; this.cyclist(ctx, x, ry, ph, r, ang); });
  }
  cyclist(ctx, x, y, ph, r, ang) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang * 0.8); const s = 0.42, wr = 20;
    shadow(ctx, 0, 6, 34, 5, 0.25); ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
    [-30, 30].forEach((wx) => { ctx.beginPath(); ctx.arc(wx, -wr + 4, wr, 0, TAU); ctx.stroke(); for (let k = 0; k < 6; k++) { const a = ph * 2 + k * TAU / 6; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(wx, -wr + 4); ctx.lineTo(wx + Math.cos(a) * wr, -wr + 4 + Math.sin(a) * wr); ctx.stroke(); } ctx.lineWidth = 3; });
    ctx.strokeStyle = r.cap || '#e63946'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-30, -wr + 4); ctx.lineTo(-8, -38); ctx.lineTo(24, -38); ctx.lineTo(30, -wr + 4); ctx.moveTo(-8, -38); ctx.lineTo(2, -wr + 4); ctx.lineTo(-30, -wr + 4); ctx.moveTo(24, -38); ctx.lineTo(20, -46); ctx.stroke();
    personSide(ctx, { x: -4, y: -wr - 4, s, dir: 1, look: r.look, pose: { lean: 0.95, legL: [0.9 + Math.sin(ph * 2) * 0.6, 1.2 + Math.cos(ph * 2) * 0.5], legR: [0.9 + Math.sin(ph * 2 + Math.PI) * 0.6, 1.2 + Math.cos(ph * 2 + Math.PI) * 0.5], armL: [1.5, 0.15], armR: [1.4, 0.2] } });
    ctx.restore(); if (r.me) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, y - 86); ctx.lineTo(x - 6, y - 98); ctx.lineTo(x + 6, y - 98); ctx.fill(); }
  }
  drawHUD(ctx, inp) {
    const m = this.me; panel(ctx, 12, 12, 200, 70, '#0b1020', 12); text(ctx, fmtTime(Math.max(0, m.fin != null ? m.fin : this.time)), 24, 38, { size: 30, align: 'left', color: '#ffd23f' });
    const nm = this.sport === 'swim' ? t('swim.style.' + this.style) + ' ' + num(this.D) + 'm' : this.sport === 'row' ? t('row.boat.' + this.boat) + ' ' + num(this.D) + 'm' : t('sport.cycling') + ' ' + num(this.D) + 'm'; text(ctx, nm, 24, 66, { size: 13, align: 'left', color: '#cde' });
    const pos = this.racers.slice().sort((a, b) => b.x - a.x).findIndex((r) => r.me) + 1; if (this.phase === 'race') text(ctx, num(pos) + '/' + num(this.racers.length), 178, 40, { size: 22 });
    rrect(ctx, W / 2 - 200, 20, 400, 10, 5); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill(); this.racers.forEach((r) => { ctx.fillStyle = r.me ? '#ffd23f' : '#8ab'; ctx.beginPath(); ctx.arc(W / 2 - 200 + 400 * clamp(r.x / this.D, 0, 1), 25, r.me ? 6 : 4, 0, TAU); ctx.fill(); });
    bar(ctx, 14, 92, 120, 8, this.energy, this.energy > 0.3 ? '#7CFF8A' : '#ff5a4a'); text(ctx, t('stat.energy'), 140, 96, { size: 11, align: 'left', color: '#cde' });
    text(ctx, num((m.v * 3.6).toFixed(0)) + ' km/h', W - 84, 120, { size: 16, color: '#fff' });
    if (this.sport === 'swim') { bar(ctx, 14, 106, 120, 8, 1 - Math.min(this.bd, 1), this.bd < 0.8 ? '#4aa3ff' : '#ff5a4a'); text(ctx, t('swim.air'), 140, 110, { size: 11, align: 'left', color: '#cde' }); if (this.turnArm) text(ctx, t('swim.turn'), W / 2, 100, { size: 22, color: '#ffd23f', stroke: 'rgba(0,0,0,.6)' }); }
    if (this.sport === 'cycle') { panel(ctx, 14, 108, 120, 50, '#0b1020', 10); text(ctx, t('cyc.gear') + ' ' + num(this.gear + 1), 74, 124, { size: 15 }); const cw = m.v / this.gearK[this.gear]; text(ctx, cw > 5.2 && this.gear < 5 ? '▲' : cw < 3.6 && this.gear > 0 ? '▼' : '●', 74, 146, { size: 16, color: cw > 5.2 || cw < 3.6 ? '#ffd23f' : '#7CFF8A' }); text(ctx, (this.slopeV >= 0 ? '+' : '') + num((this.slopeV * 100).toFixed(1)) + '%', W - 84, 140, { size: 14, color: '#cde' }); if (this.drafting) text(ctx, t('cyc.draft'), W - 84, 160, { size: 13, color: '#7CFF8A' }); }
    if (this.phase === 'marks') text(ctx, t('ath.marks'), W / 2, 140, { size: 30, stroke: 'rgba(0,0,0,.6)' }); if (this.phase === 'set') text(ctx, t('ath.set'), W / 2, 140, { size: 34, color: '#ffd23f', stroke: 'rgba(0,0,0,.6)' });
    if (!this.auto) {
      if (this.sport === 'row') { button(ctx, inp, 'a', 140, 440, 64, t('row.drive'), '#ff9a2e', { fixed: true }); button(ctx, inp, 'b', 300, 440, 64, t('row.finish'), '#2aa7ff', { fixed: true }); }
      else { button(ctx, inp, 'a', 140, 440, 64, t('ath.left'), '#ff9a2e', { fixed: true }); button(ctx, inp, 'b', 300, 440, 64, t('ath.right'), '#2aa7ff', { fixed: true }); }
      if (this.sport === 'swim' && this.style !== 'back') button(ctx, inp, 'c', 840, 430, 60, this.turnArm ? t('swim.turnBtn') : t('swim.breatheBtn'), '#2ecf7a');
      if (this.sport === 'cycle') { button(ctx, inp, 'c', 850, 430, 54, t('cyc.up'), '#2ecf7a'); button(ctx, inp, 'd', 746, 440, 42, t('cyc.down'), '#7c5cff'); }
      if (this.phase === 'race' && this.time < 3) text(ctx, t(this.sport === 'row' ? 'row.hint' : this.sport === 'swim' ? (this.S.win ? 'swim.hintBoth' : 'ath.tapHint') : 'cyc.hint'), W / 2, H - 40, { size: 17, stroke: 'rgba(0,0,0,.6)' });
    }
  }
  draw(ctx, inp, t0) {
    if (this.sport === 'swim') this.drawSwim(ctx, t0); else if (this.sport === 'row') this.drawRow(ctx, t0); else this.drawCycle(ctx, t0);
    vignette(ctx, W, H, 0.3); this.drawHUD(ctx, inp); this.toasts.draw(ctx, 170);
  }
}
