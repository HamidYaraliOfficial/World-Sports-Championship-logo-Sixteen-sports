// Athletics: sprints/middle distance (tap-rhythm running with stamina), 110 m hurdles (jump timing), long jump (run-up + take-off board),
// high jump (take-off mark + bar heights) and throws (shot put, discus, javelin: power + angle). Rivals are simulated.
import { clamp, lerp, TAU, makeRng, shade } from '../core/util.js';
import { personSide, resolveLook, text, rrect, shadow, crowd, vgrad, vignette } from '../core/draw.js';
import { W, H, button, bar, panel, pill, Toasts, Countdown } from '../core/engine.js';
import { t, num, fmtTime } from '../core/i18n.js';
import { Sound, vibrate } from '../core/audio.js';
import { fieldNames } from '../core/field.js';

export const EVENTS = {
  '100': { kind: 'run', D: 100, T: [14.6, 9.75], ideal: 5.0, tau: 1.0, ts: 1 }, '200': { kind: 'run', D: 200, T: [30, 19.8], ideal: 4.9, tau: 1.1, ts: 1 }, '400': { kind: 'run', D: 400, T: [66, 44], ideal: 4.5, tau: 1.2, ts: 1, tire: 1.2 },
  '800': { kind: 'run', D: 800, T: [150, 103], ideal: 3.9, tau: 1.6, ts: 2, tire: 1.45 }, '1500': { kind: 'run', D: 1500, T: [330, 212], ideal: 3.5, tau: 2, ts: 3, tire: 1.6 }, '110h': { kind: 'hurdle', D: 110, T: [20.5, 13.0], ideal: 4.8, tau: 1.1, ts: 1 },
  long: { kind: 'long', D: [4.7, 8.6] }, high: { kind: 'high', D: [1.74, 2.36] }, shot: { kind: 'throw', D: [10.5, 21.8], opt: 38, mass: 'shot' }, discus: { kind: 'throw', D: [32, 66], opt: 36, mass: 'discus' }, javelin: { kind: 'throw', D: [44, 86], opt: 35, mass: 'javelin' },
};
const PXM = 40;

export class AthMatch {
  constructor(cfg) {
    this.cfg = cfg; this.rng = makeRng(cfg.seed || 31); this.auto = !!cfg.auto; this.training = !!cfg.training; const o = cfg.opts || {}; this.ev = o.event || '100'; this.E = EVENTS[this.ev]; this.kind = this.E.kind;
    this.attrs = cfg.me.attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 }; this.diff = clamp(cfg.diff | 0, 0, 5); this.len = o.len || 'quick';
    this.toasts = new Toasts(); this.cd = new Countdown(0.1); this.done = false; this.result = null; this.endDelay = 1.8; this.t = 0; this.stT = 0; this.seedLook = (cfg.seed || 1) & 0xff;
    this.look = resolveLook(cfg.me.look); this.names = fieldNames(cfg, 5); this.state = 'intro';
    if (this.kind === 'run' || this.kind === 'hurdle') this.initRun(); else if (this.kind === 'long') this.initLong(); else if (this.kind === 'high') this.initHigh(); else this.initThrow();
  }
  say(s, c, z) { this.toasts.add(s, c, 1.2, z || 38); }
  tBest() { const E = this.E, a = clamp((this.attrs.speed - 0.5) / 0.5, 0, 1), mid = lerp(E.T[0], E.T[1], 0.5); return lerp(mid, E.T[1] * 0.99, a); }
  // ================================================================== RUNNING
  initRun() {
    const E = this.E; this.D = E.D; this.lane = this.rng.int(1, 4); this.runners = [];
    const best = this.tBest(), tau = E.tau; this.vmax = this.D / Math.max(best - 0.55 * tau, 1); this.vmax = Math.min(this.vmax, this.D / (E.T[1] * 0.93));
    let k = 0; for (let i = 0; i < 6; i++) { if (i === this.lane) { this.runners.push({ me: true, lane: i, x: 0, v: 0, name: this.cfg.me.name, fin: null, look: this.look }); continue; } if (this.training) continue; const T = lerp(E.T[0], E.T[1], this.diff / 5) * (1 + this.rng.gauss() * 0.014 + (k - 2) * 0.011) + (this.kind === 'hurdle' ? 0.3 : 0); k++; const vm = this.D / (T - tau * (1 - Math.exp(-T / tau))); this.runners.push({ me: false, lane: i, x: 0, v: 0, T, vm, name: this.names[k - 1], fin: null, look: resolveLook({ skin: this.rng.int(0, 5), hair: this.rng.int(0, 5), hairColor: this.rng.int(0, 6), shirt: this.rng.int(0, 9), shorts: this.rng.int(0, 5), number: this.rng.int(2, 99) }) }); }
    this.me = this.runners.find((r) => r.me); this.phase = 'marks'; this.pt = 0; this.gunAt = 0; this.taps = []; this.last = null; this.cad = 0; this.energy = 1; this.rt = null; this.warn = 0; this.time = 0; this.cx = 0; this.stumble = 0; this.air = 0; this.hurdles = [];
    if (this.kind === 'hurdle') for (let i = 0; i < 10; i++) this.hurdles.push({ x: 13.72 + 9.14 * i, down: false, cleared: false });
    this.jumpCd = 0; this.finishedAt = null; this.tw = 0;
  }
  runTap(id) {
    if (this.phase === 'marks' || this.phase === 'set') { if (this.phase === 'set' || this.phase === 'marks') { this.warn++; this.say(t('ath.false'), '#ff5a4a', 44); Sound.sfx('buzzer'); this.pt = 0; this.phase = 'marks'; this.cd2 = 0; if (this.warn >= 2) { this.dq = true; this.runEnd(true); } } return; }
    if (this.phase !== 'run' || this.stumble > 0) return;
    if (this.last === id) { this.cad *= 0.985; return; }
    this.last = id; this.taps.push(this.time); if (this.taps.length > 5) this.taps.shift(); Sound.sfx('step');
  }
  runUpdate(dt, inp) {
    const E = this.E; this.pt += dt;
    if (this.phase === 'marks') { if (this.pt > 1.6) { this.phase = 'set'; this.pt = 0; this.gunWait = this.rng.range(1.0, 2.4); this.say(t('ath.set'), '#ffd23f', 40); Sound.sfx('beep'); } }
    else if (this.phase === 'set') { if (this.pt >= this.gunWait) { this.phase = 'run'; this.pt = 0; this.time = 0; this.gunAt = performance.now(); Sound.sfx('gun'); this.say(t('ath.go'), '#7CFF8A', 54); if (this.auto) this.autoT = 0.3; this.rt = null; } }
    if (this.phase === 'run') {
      const ts = E.ts; this.time += dt * ts; const rdt = dt * ts;
      if (this.rt == null && this.taps.length) this.rt = this.taps[0] / ts;
      // cadence from last taps (taps recorded in game-time *ts*; convert to real taps/s)
      if (this.auto) { this.autoT -= dt; if (this.autoT <= 0) { this.autoT += 1 / (E.ideal * 0.97 * (1 + this.rng.gauss() * 0.03)); this.runTap(this.last === 'a' ? 'b' : 'a'); } }
      let cadence = 0; if (this.taps.length >= 3) { const n = this.taps.length, span = (this.taps[n - 1] - this.taps[0]) / ts; cadence = (n - 1) / Math.max(span, 0.05); const since = (this.time - this.taps[n - 1]) / ts; if (since > 0.35) cadence *= Math.max(0, 1 - (since - 0.35) * 1.8); } else if (this.taps.length) cadence = 1.5;
      this.cad = lerp(this.cad, cadence, Math.min(1, dt * 12));
      const f = clamp(this.cad / E.ideal, 0, 1.25), over = f > 1.12;
      const fat = 0.58 + 0.42 * clamp(this.energy / 0.3, 0, 1);
      const pace = f <= 1 ? Math.pow(f, 0.85) : 1 + (f - 1) * 0.12;
      let vt = this.vmax * pace * fat * (this.stumble > 0 ? 0.35 : 1) * (this.hurdlePen || 1);
      this.me.v = lerp(this.me.v, vt, Math.min(1, dt * 2.6)); this.me.x += this.me.v * rdt;
      const tire = E.tire || 0; if (tire) this.energy = clamp(this.energy - Math.pow(pace, 2.6) * rdt / (this.tBest() * tire * 0.98), 0, 1); else this.energy = clamp(this.energy - pace * 0.0015 * rdt, 0, 1);
      if (over) this.energy = clamp(this.energy - dt * 0.05, 0, 1);
      this.stumble = Math.max(0, this.stumble - dt); this.jumpCd = Math.max(0, this.jumpCd - dt); this.air = Math.max(0, this.air - dt); this.hurdlePen = lerp(this.hurdlePen || 1, 1, dt * 2);
      this.runners.forEach((r) => { if (r.me) return; const tt = this.time; r.x = r.fin != null ? this.D + (tt - r.fin) * r.vm * 0.5 : r.vm * (tt - E.tau * (1 - Math.exp(-tt / E.tau))); r.v = r.vm * (1 - Math.exp(-tt / E.tau)); if (r.x >= this.D && r.fin == null) r.fin = r.T; });
      // hurdles
      if (this.kind === 'hurdle') this.hurdleUpdate(inp);
      if (this.me.x >= this.D && this.me.fin == null) { const over2 = (this.me.x - this.D) / Math.max(this.me.v * ts, 0.1); this.me.fin = this.time - over2 * ts; this.finishedAt = this.time; this.say(t('ath.finish') + ' ' + fmtTime(this.me.fin), '#ffd23f', 40); Sound.sfx('cheer'); }
      if (this.me.fin != null) { this.me.v = Math.max(0, this.me.v - dt * 4); if (this.time - this.finishedAt > 2.4 || this.runners.every((r) => r.fin != null)) this.runEnd(); }
      if (this.runners.every((r) => r.me || r.fin != null) && this.me.fin == null && this.time > 400) this.runEnd();
    }
    this.cx = lerp(this.cx, this.me.x, Math.min(1, dt * 6));
  }
  hurdleUpdate(inp) {
    const m = this.me; const press = inp.pressed('c') || (this.auto && this.hurdles.some((h) => { const d = h.x - m.x; return !h.cleared && d > 1.5 && d < 1.9 && this.jumpCd <= 0; }));
    const next = this.hurdles.find((h) => !h.cleared && !h.down && h.x + 0.2 > m.x);
    if (press && this.jumpCd <= 0 && this.stumble <= 0) { this.jumpCd = 0.55; this.air = 0.42; Sound.sfx('swish'); if (next) { const d = next.x - m.x; if (d > 0.7 && d < 3.0) { next.cleared = true; const q = 1 - Math.abs(d - 1.8) / 1.2; this.hurdlePen = 0.9 + 0.1 * clamp(q, 0, 1); next.q = q; if (q > 0.8) this.say(t('ath.clean'), '#7CFF8A', 28); } } }
    this.hurdles.forEach((h) => { if (!h.cleared && !h.down && m.x > h.x + 0.1) { h.down = true; this.stumble = 0.4; m.v *= 0.55; this.say(t('ath.hit'), '#ff8c7a', 34); Sound.sfx('clank'); vibrate(40, this.cfg.vibrate); } });
  }
  runEnd(dq) {
    if (this.done) return; this.done = true; const me = this.me, fins = this.runners.map((r) => ({ name: r.name, v: r.me ? (me.fin != null ? me.fin : 999) : r.T, me: r.me }));
    if (dq) fins.forEach((f) => { if (f.me) f.v = 999; }); fins.sort((a, b) => a.v - b.v); const place = fins.findIndex((f) => f.me) + 1, n = fins.length, val = me.fin != null && !dq ? me.fin : null;
    this.result = { won: this.training ? (val != null && val <= lerp(this.E.T[0], this.E.T[1], 0.5)) : place === 1, place: this.training ? 1 : place, n, medal: place <= 3 && !this.training, value: val, unit: 's', board: this.training ? null : fins.map((f) => ({ name: f.name, v: f.v, me: f.me, time: true })), boardLow: true,
      rows: [['stat.time', val != null ? fmtTime(val) : t('ath.dq')], ['stat.reaction', this.rt != null ? num(this.rt.toFixed(3)) + ' s' : '-'], ['stat.rank', num(place) + '/' + num(n)]], perf: val != null ? clamp((this.E.T[0] - val) / (this.E.T[0] - this.E.T[1]), 0, 1) : 0, record: val != null ? { key: 'ath.' + this.ev, value: val, better: 'min', unit: 's' } : null, training: this.training };
    Sound.sfx(place <= 3 ? 'win' : 'lose');
  }
  // ================================================================== LONG JUMP
  initLong() {
    this.attempts = this.len === 'std' ? 5 : 3; this.at = 0; this.marks = []; this.board = 40; this.ph = 'wait'; this.x = 0; this.v = 0; this.cad = 0; this.taps = []; this.last = null; this.best = 0; this.jump = null; this.time = 0; this.vmax = 8.4 + 2.3 * clamp((this.attrs.speed - 0.5) / 0.5, 0, 1) + 0.1; this.cx = 0; this.rivals = this.makeFieldRivals();
    this.ideal = 5.0;
  }
  makeFieldRivals() { const E = this.E, a = this.diff / 5; return this.names.map((n) => { const mu = lerp(E.D[0], E.D[1], a) * (1 + this.rng.gauss() * 0.015); const marks = []; for (let i = 0; i < this.attempts; i++) marks.push(this.rng.chance(0.1) ? 0 : Math.max(0, mu * (1 + this.rng.gauss() * 0.035))); return { name: n, marks, best: Math.max.apply(null, marks) }; }); }
  longUpdate(dt, inp) {
    this.stT += dt;
    if (this.ph === 'wait') { if (this.stT > 0.8) { this.ph = 'run'; this.x = 0; this.v = 0; this.taps = []; this.cad = 0; this.stT = 0; if (this.auto) this.autoT = 0.2; } return; }
    if (this.ph === 'run') {
      if (this.auto) { this.autoT -= dt; if (this.autoT <= 0) { this.autoT += 1 / (this.ideal * 0.98); this.tapRun(this.last === 'a' ? 'b' : 'a'); } }
      let c = 0; if (this.taps.length >= 3) { const n = this.taps.length; c = (n - 1) / Math.max(this.taps[n - 1] - this.taps[0], 0.05); if (this.t - this.taps[n - 1] > 0.35) c *= Math.max(0, 1 - (this.t - this.taps[n - 1] - 0.35) * 1.8); } else if (this.taps.length) c = 1.5;
      this.cad = lerp(this.cad, c, Math.min(1, dt * 12)); const f = clamp(this.cad / this.ideal, 0, 1.2); this.v = lerp(this.v, this.vmax * Math.pow(Math.min(f, 1), 0.85), Math.min(1, dt * 2.2)); this.x += this.v * dt;
      const press = inp.pressed('c') || (this.auto && this.x > this.board - (0.25 + this.v * 0.03) && this.x < this.board + 0.5);
      if (press && this.v > 2) this.takeoff(); else if (this.x > this.board + 0.6) this.foul();
    } else if (this.ph === 'air') {
      const j = this.jump; j.t += dt; const k = j.t / j.T; this.x = j.x0 + j.len * k; this.v = j.v;
      if (inp.pressed('a') || (this.auto && k > 0.46 && !j.hang)) { if (!j.hang) { j.hang = true; const q = 1 - Math.abs(k - 0.5) / 0.3; j.bonus = clamp(q, 0, 1) * 0.28; this.say(j.bonus > 0.2 ? t('ath.perfect') : t('ath.ok'), j.bonus > 0.2 ? '#ffd23f' : '#fff', 30); } }
      if (k >= 1) { const d = Math.max(0, j.len + (j.bonus || 0) - j.e + 0.2 + this.vmaxBonus()); this.marks.push(d); this.best = Math.max(this.best, d); this.say(num(d.toFixed(2)) + ' m', '#7CFF8A', 48); Sound.sfx('land'); Sound.sfx('cheer'); this.nextAttempt(); }
    } else if (this.ph === 'result') { if (this.stT > 1.8) this.nextAttempt(true); }
    this.cx = lerp(this.cx, this.x, Math.min(1, dt * 6));
  }
  vmaxBonus() { return 0; }
  tapRun(id) { if (this.last === id) return; this.last = id; this.taps.push(this.t); if (this.taps.length > 5) this.taps.shift(); Sound.sfx('step'); }
  takeoff() {
    const e = this.board - this.x; if (e < -0.001) { this.foul(); return; }
    const len = this.v * this.v * 0.0722 * (0.92 + 0.12 * this.attrs.power), T = 0.2 + len / Math.max(this.v, 4) * 0.8;
    this.jump = { x0: this.x, len, T, t: 0, hang: false, bonus: 0, e, v: this.v }; this.ph = 'air'; Sound.sfx('swish');
  }
  foul() { this.marks.push(0); this.say(t('ath.foul'), '#ff5a4a', 50); Sound.sfx('buzzer'); this.nextAttempt(); }
  nextAttempt() { this.at++; if (this.at >= this.attempts) { this.fieldEnd(this.best); return; } this.ph = 'wait'; this.stT = 0; this.x = 0; this.v = 0; this.jump = null; }
  // ================================================================== HIGH JUMP
  initHigh() {
    this.bar = 1.5 + (this.diff * 0.03); this.step = this.len === 'std' ? 0.03 : 0.05; this.tries = 0; this.misses = 0; this.best = 0; this.ph = 'wait'; this.x = 0; this.v = 0; this.cad = 0; this.taps = []; this.last = null; this.stT = 0; this.cx = 0; this.mark = 6.0; this.ideal = 4.6; this.vmax = 6.8; this.cleared = []; this.jump = null;
    const E = this.E, a = this.diff / 5; this.rivals = this.names.map((n) => ({ name: n, best: Math.round((lerp(E.D[0], E.D[1], a) + this.rng.gauss() * 0.05) / 0.03) * 0.03 })); this.hmax = lerp(1.95, 2.45, clamp((this.attrs.power - 0.5) / 0.5, 0, 1));
  }
  highUpdate(dt, inp) {
    this.stT += dt;
    if (this.ph === 'wait') { if (this.stT > 0.9) { this.ph = 'run'; this.x = 0; this.v = 0; this.taps = []; this.cad = 0; if (this.auto) this.autoT = 0.2; } return; }
    if (this.ph === 'run') {
      if (this.auto) { this.autoT -= dt; if (this.autoT <= 0) { this.autoT += 1 / (this.ideal * 0.98); this.tapRun(this.last === 'a' ? 'b' : 'a'); } }
      let c = 0; if (this.taps.length >= 3) { const n = this.taps.length; c = (n - 1) / Math.max(this.taps[n - 1] - this.taps[0], 0.05); if (this.t - this.taps[n - 1] > 0.35) c *= Math.max(0, 1 - (this.t - this.taps[n - 1] - 0.35) * 1.8); } else if (this.taps.length) c = 1.5;
      this.cad = lerp(this.cad, c, Math.min(1, dt * 12)); this.v = lerp(this.v, this.vmax * Math.pow(Math.min(clamp(this.cad / this.ideal, 0, 1.2), 1), 0.85), Math.min(1, dt * 2.2)); this.x += this.v * dt;
      const press = inp.pressed('c') || (this.auto && this.x > this.mark - 0.15 && this.x < this.mark + 0.4);
      if (press && this.v > 1.5) { const d = this.mark - this.x, q = clamp(1 - Math.abs(d) / 1.2, 0, 1), vn = clamp(this.v / this.vmax, 0, 1); const h = this.hmax * (0.89 + 0.11 * q) * (0.9 + 0.1 * vn) * (1 + this.rng.gauss() * 0.006); this.jump = { t: 0, T: 0.9, h, x0: this.x, q }; this.ph = 'air'; Sound.sfx('swish'); }
      else if (this.x > this.mark + 1.6) { this.jump = { t: 0, T: 0.6, h: 0.9, x0: this.x, q: 0 }; this.ph = 'air'; }
    } else if (this.ph === 'air') {
      const j = this.jump; j.t += dt; this.x = j.x0 + 2.4 * (j.t / j.T);
      if (j.t >= j.T) { const ok = j.h >= this.bar; this.tries++; if (ok) { this.best = this.bar; this.cleared.push(this.bar); this.say(num(this.bar.toFixed(2)) + ' m ✓', '#7CFF8A', 46); Sound.sfx('cheer'); this.bar += this.step; this.tries = 0; this.misses = 0; this.ph = 'wait'; this.stT = 0; this.x = 0; const top = Math.max.apply(null, this.rivals.map((r) => r.best)); if (this.bar > top + 0.12) { this.fieldEnd(this.best); return; } } else { this.misses++; this.say(t('ath.miss'), '#ff8c7a', 44); Sound.sfx('clank'); if (this.tries >= 3) { this.fieldEnd(this.best); return; } this.ph = 'wait'; this.stT = 0; this.x = 0; } }
    }
    this.cx = lerp(this.cx, this.x, Math.min(1, dt * 6));
  }
  // ================================================================== THROWS
  initThrow() {
    this.attempts = this.len === 'std' ? 5 : 3; this.at = 0; this.marks = []; this.best = 0; this.ph = 'wait'; this.pw = { pos: 0, dir: 1, v: 0 }; this.ang = { pos: 0.5, dir: 1 }; this.flight = null; this.stT = 0; this.cx = 0; this.rivals = this.makeFieldRivals(); this.cam = 0;
    const E = this.E; this.dmax = lerp(E.D[0], E.D[1], 0.5) * (0.92 + 0.5 * (this.attrs.power - 0.5)) * 1.0; this.dmax = lerp(lerp(E.D[0], E.D[1], 0.5), E.D[1] * 0.99, clamp((this.attrs.power - 0.5) / 0.5, 0, 1));
  }
  throwUpdate(dt, inp) {
    this.stT += dt; const E = this.E;
    if (this.ph === 'wait') { if (this.stT > 0.8) { this.ph = 'power'; this.pw = { pos: 0, dir: 1 }; this.stT = 0; } return; }
    if (this.ph === 'power') {
      this.pw.pos += this.pw.dir * dt * 1.35; if (this.pw.pos >= 1) { this.pw.pos = 1; this.pw.dir = -1; } if (this.pw.pos <= 0) { this.pw.pos = 0; this.pw.dir = 1; }
      const press = inp.pressed('a') || (this.auto && this.pw.dir === 1 && this.pw.pos > 0.9 + this.rng() * 0.06);
      if (press) { this.P = this.pw.pos; this.ph = 'angle'; this.ang = { pos: 0, dir: 1 }; this.stT = 0; Sound.sfx('beep'); }
    } else if (this.ph === 'angle') {
      this.ang.pos += this.ang.dir * dt * 1.6; if (this.ang.pos >= 1) { this.ang.pos = 1; this.ang.dir = -1; } if (this.ang.pos <= 0) { this.ang.pos = 0; this.ang.dir = 1; }
      const deg = 15 + this.ang.pos * 50, press = inp.pressed('a') || (this.auto && Math.abs(deg - E.opt) < 2.5 + this.rng() * 2 && this.stT > 0.3);
      if (press) this.release(deg);
    } else if (this.ph === 'fly') {
      const f = this.flight; f.t += dt; const k = clamp(f.t / f.T, 0, 1); f.x = f.d * k; f.y = 4 * f.apex * k * (1 - k); this.cam = f.x; if (k >= 1) { this.marks.push(f.d); this.best = Math.max(this.best, f.d); this.say(num(f.d.toFixed(2)) + ' m', f.d >= this.best ? '#ffd23f' : '#fff', 50); Sound.sfx('thud'); Sound.sfx('clap'); this.ph = 'landed'; this.stT = 0; }
    } else if (this.ph === 'landed') { if (this.stT > 1.8) { this.at++; if (this.at >= this.attempts) { this.fieldEnd(this.best); return; } this.ph = 'wait'; this.stT = 0; this.cam = 0; this.flight = null; } }
  }
  release(deg) {
    const E = this.E, P = this.P, A = clamp(1 - Math.pow((deg - E.opt) / 22, 2), 0, 1), q = Math.pow(P, 1.15) * (0.22 + 0.78 * A);
    const foul = P < 0.1; let d = foul ? 0 : this.dmax * q * (1 + this.rng.gauss() * 0.012); if (P > 0.97 && A > 0.9) d *= 1.01; const T = 1 + d * (this.E.mass === 'javelin' ? 0.03 : 0.04) * 0.2 + 0.7;
    this.flight = { d, T: clamp(T, 1.0, 3.2), t: 0, x: 0, y: 0, apex: Math.max(1.5, d * 0.12), deg }; this.ph = 'fly'; this.stT = 0; Sound.sfx('swish'); if (foul) { this.say(t('ath.foul'), '#ff5a4a', 50); }
  }
  // ================================================================== FIELD EVENT END
  fieldEnd(best) {
    if (this.done) return; this.done = true; const isH = this.kind === 'high', mine = best;
    const board = this.rivals.map((r) => ({ name: r.name, v: r.best })).concat([{ name: this.cfg.me.name, v: mine, me: true }]).sort((a, b) => b.v - a.v); const place = board.findIndex((b) => b.me) + 1, n = board.length;
    this.result = { won: this.training ? mine >= lerp(this.E.D[0], this.E.D[1], 0.45) : place === 1, place: this.training ? 1 : place, n, medal: place <= 3 && !this.training, value: mine, unit: 'm', board: this.training ? null : board, rows: [['stat.best', num(mine.toFixed(2)) + ' m'], [isH ? 'stat.height' : 'stat.attempts', isH ? num(this.cleared.length) : num(this.marks.length)], ['stat.rank', num(place) + '/' + num(n)]],
      perf: clamp((mine - this.E.D[0]) / (this.E.D[1] - this.E.D[0]), 0, 1), record: mine > 0 ? { key: 'ath.' + this.ev, value: Math.round(mine * 100) / 100, better: 'max', unit: 'm' } : null, training: this.training };
    Sound.sfx(place <= 3 ? 'win' : 'lose');
  }
  // ================================================================== update dispatcher
  update(dt, inp) {
    this.toasts.update(dt); this.t += dt;
    if (this.done) return;
    if (this.kind === 'run' || this.kind === 'hurdle') {
      if (!this.auto && this.state !== 'over') { if (inp.pressed('a')) this.runTap('a'); if (inp.pressed('b')) this.runTap('b'); }
      this.runUpdate(dt, inp);
    } else if (this.kind === 'long') { if (!this.auto) { if (inp.pressed('a') && this.ph === 'run') this.tapRun('a'); if (inp.pressed('b') && this.ph === 'run') this.tapRun('b'); } this.longUpdate(dt, inp); }
    else if (this.kind === 'high') { if (!this.auto) { if (inp.pressed('a') && this.ph === 'run') this.tapRun('a'); if (inp.pressed('b') && this.ph === 'run') this.tapRun('b'); } this.highUpdate(dt, inp); }
    else this.throwUpdate(dt, inp);
    Sound.crowd(0.25);
  }
  // ================================================================== drawing
  stadium(ctx, t0, horizon) {
    vgrad(ctx, 0, 0, W, horizon, '#0d1530', '#25325a'); crowd(ctx, 0, 14, W, horizon - 70, { rows: 5, seed: this.seedLook + 41, t: t0, excite: 0.2, dark: 0.35 });
    const names = ['WORLD SPORTS', 'H&H', 'ATHLETICS', 'WSC'], cols = ['#12306a', '#0b5a4a', '#6a1a2a', '#3a2a7a']; for (let i = 0; i < 8; i++) { ctx.fillStyle = cols[i % 4]; ctx.fillRect(i * 120, horizon - 56, 121, 24); text(ctx, names[i % 4], i * 120 + 60, horizon - 44, { size: 13, weight: '900', color: 'rgba(255,255,255,.85)' }); }
  }
  pose(ph, run, air, lean) {
    const th = Math.sin(ph) * 0.95 * run, kn = (s) => 0.2 + 0.95 * Math.max(0, Math.sin(s + 1.6)) * run;
    const P = { lean: lean == null ? 0.2 * run + 0.05 : lean, legL: [th, kn(ph)], legR: [-th, kn(ph + Math.PI)], armL: [-th * 1.1 + 0.25, 1.5], armR: [th * 1.1 + 0.25, 1.5] };
    if (air) { P.legL = [0.7, 0.9]; P.legR = [-0.5, 0.3]; P.armL = [2.2, 0.3]; P.armR = [2.0, 0.3]; }
    return P;
  }
  drawRun(ctx, t0) {
    const hz = 250; this.stadium(ctx, t0, hz); vgrad(ctx, 0, hz, W, 56, '#2f8a3c', '#2a7a36');
    const y0 = 316; // track
    vgrad(ctx, 0, y0 - 26, W, H - y0 + 26, '#c8553a', '#9c3a28');
    const camx = this.cx - 8, off = (x) => 150 + (x - camx) * PXM;
    for (let l = 0; l <= 6; l++) { const y = y0 + l * 30; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillRect(0, y - 1, W, 2.2); }
    // markers
    const step = this.D > 200 ? 100 : 10; for (let m = 0; m <= this.D; m += step) { const x = off(m); if (x < -40 || x > W + 40) continue; ctx.fillStyle = m === 0 ? '#fff' : 'rgba(255,255,255,.35)'; ctx.fillRect(x - 1.5, y0, 3, 180); text(ctx, num(m), x, y0 + 196, { size: 12, color: 'rgba(255,255,255,.7)' }); }
    { const x = off(this.D); if (x > -40 && x < W + 40) { for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#111' : '#fff'; ctx.fillRect(x - 5, y0 + i * 15, 10, 15); } text(ctx, 'FINISH', x, y0 - 14, { size: 14, color: '#fff', weight: '900' }); } }
    if (this.kind === 'hurdle') this.hurdles.forEach((h) => { const lx = off(h.x), ly = y0 + this.lane * 30 + 28; if (lx < -30 || lx > W + 30) return; ctx.save(); ctx.translate(lx, ly); if (h.down) ctx.rotate(0.9); ctx.fillStyle = '#f2f2f2'; ctx.fillRect(-2, -26, 4, 26); ctx.fillStyle = '#ffd23f'; ctx.fillRect(-4, -34, 8, 9); ctx.restore(); });
    // start blocks
    this.runners.slice().sort((a, b) => a.lane - b.lane).forEach((r) => {
      const ly = y0 + r.lane * 30 + 28, s = 0.55 + r.lane * 0.012, x = off(r.x); if (x < -80 || x > W + 80) return;
      shadow(ctx, x, ly + 2, 24, 5, 0.3);
      const ph = r.x * 1.7 + (r.lane * 0.6), run = clamp(r.v / 7, 0, 1); let pose;
      if (this.phase === 'marks' || this.phase === 'set') pose = this.phase === 'marks' ? { lean: 0.95, legL: [-0.6, 1.4], legR: [0.4, 0.9], armL: [0.4, 0.2], armR: [0.5, 0.2] } : { lean: 0.5, legL: [-0.5, 1.1], legR: [0.5, 0.7], armL: [0.2, 0.1], armR: [0.3, 0.1] };
      else pose = this.pose(ph, run, r.me && this.air > 0, r.me && this.stumble > 0 ? 0.6 : null);
      personSide(ctx, { x, y: ly - (r.me && this.air > 0 ? 16 : 0), s, dir: 1, look: r.look, pose });
      if (r.me) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, ly - 110); ctx.lineTo(x - 6, ly - 122); ctx.lineTo(x + 6, ly - 122); ctx.fill(); }
      else text(ctx, r.name.split(' ')[0], x, ly - 108, { size: 10, color: 'rgba(255,255,255,.6)' });
    });
  }
  drawHUDRun(ctx, inp) {
    panel(ctx, 12, 12, 190, 70, '#0b1020', 12); text(ctx, fmtTime(Math.max(0, this.time)), 24, 38, { size: 30, align: 'left', color: '#ffd23f' });
    text(ctx, t('ath.ev.' + this.ev), 24, 66, { size: 13, align: 'left', color: '#cde' });
    const pos = this.runners.slice().sort((a, b) => b.x - a.x).findIndex((r) => r.me) + 1; if (this.phase === 'run') text(ctx, num(pos) + '/' + num(this.runners.length), 170, 40, { size: 22, color: '#fff' });
    // progress strip
    rrect(ctx, W / 2 - 200, 20, 400, 10, 5); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill(); this.runners.forEach((r) => { ctx.fillStyle = r.me ? '#ffd23f' : '#8ab'; ctx.beginPath(); ctx.arc(W / 2 - 200 + 400 * clamp(r.x / this.D, 0, 1), 25, r.me ? 6 : 4, 0, TAU); ctx.fill(); });
    bar(ctx, 14, 92, 120, 8, this.energy, this.energy > 0.3 ? '#7CFF8A' : '#ff5a4a'); text(ctx, t('stat.energy'), 140, 96, { size: 11, align: 'left', color: '#cde' });
    const f = clamp(this.cad / this.E.ideal, 0, 1.3); bar(ctx, 14, 106, 120, 8, f / 1.3, f > 1.12 ? '#ff5a4a' : f > 0.85 ? '#7CFF8A' : '#4aa3ff'); text(ctx, t('ath.rhythm'), 140, 110, { size: 11, align: 'left', color: '#cde' });
    if (this.phase === 'marks') text(ctx, t('ath.marks'), W / 2, 130, { size: 30, stroke: 'rgba(0,0,0,.6)', color: '#fff' });
    if (this.phase === 'set') text(ctx, t('ath.set'), W / 2, 130, { size: 34, color: '#ffd23f', stroke: 'rgba(0,0,0,.6)' });
    if (!this.auto) { button(ctx, inp, 'a', 140, 440, 64, t('ath.left'), '#ff9a2e', { fixed: true }); button(ctx, inp, 'b', 300, 440, 64, t('ath.right'), '#2aa7ff', { fixed: true }); if (this.kind === 'hurdle') button(ctx, inp, 'c', 840, 430, 64, t('ath.jump'), '#2ecf7a'); }
    if (this.phase === 'run' && this.taps.length < 2 && !this.auto) text(ctx, t('ath.tapHint'), W / 2, H - 40, { size: 18, stroke: 'rgba(0,0,0,.6)' });
  }
  drawJump(ctx, t0) {
    const hz = 250; this.stadium(ctx, t0, hz); vgrad(ctx, 0, hz, W, 60, '#2f8a3c', '#2a7a36'); const y0 = 340; vgrad(ctx, 0, y0 - 30, W, H, '#c8553a', '#9c3a28');
    const camx = this.cx - 5, off = (x) => 200 + (x - camx) * PXM;
    if (this.kind === 'long') {
      const bx = off(this.board), pitX = off(this.board + 1.0); ctx.fillStyle = '#e8d49a'; ctx.fillRect(bx + 8, y0 - 6, 14 * PXM, 90); ctx.fillStyle = '#fff'; ctx.fillRect(bx - 2, y0 - 8, 6, 8); text(ctx, t('ath.board'), bx, y0 + 24, { size: 11, color: '#fff' });
      for (let m = 2; m <= 12; m += 2) { const x = off(this.board + m); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x - 1, y0 + 30, 2, 40); text(ctx, num(m), x, y0 + 82, { size: 11, color: '#222' }); }
      this.marks.forEach((d) => { if (d > 0) { const x = off(this.board + d); ctx.fillStyle = '#ff5a4a'; ctx.fillRect(x - 3, y0 + 12, 6, 28); } }); void pitX;
    } else { const bx = off(this.mark + 4), h = this.bar, by = y0 + 28 - h * 70; ctx.fillStyle = '#e8d49a'; ctx.fillRect(bx - 70, y0 + 20, 150, 12); ctx.fillStyle = '#3c4a7a'; ctx.fillRect(bx - 70, y0 + 20, 150, 4); ctx.fillStyle = '#f2f2f2'; ctx.fillRect(bx - 4, y0 + 28 - 2.6 * 70, 5, 2.6 * 70); ctx.fillRect(bx + 52, y0 + 28 - 2.6 * 70, 5, 2.6 * 70); ctx.fillStyle = this.jump && this.jump.h < this.bar && this.ph === 'air' && this.jump.t > 0.4 * this.jump.T ? '#ff5a4a' : '#ffd23f'; ctx.fillRect(bx - 4, by, 61, 4); text(ctx, num(this.bar.toFixed(2)) + ' m', bx + 26, by - 12, { size: 14 }); const mk = off(this.mark); ctx.fillStyle = '#fff'; ctx.fillRect(mk - 2, y0 + 20, 4, 12); text(ctx, t('ath.mark'), mk, y0 + 46, { size: 11, color: '#fff' }); }
    const x = off(this.x), ly = y0 + 28, air = this.ph === 'air' && this.jump ? (this.kind === 'long' ? 4 * 42 * (this.jump.t / this.jump.T) * (1 - this.jump.t / this.jump.T) : Math.sin(Math.PI * (this.jump.t / this.jump.T)) * Math.min(1, this.jump.h * 0.62) * 110) : 0;
    shadow(ctx, x, ly + 4, 24, 5, 0.3);
    const run = clamp(this.v / 7, 0, 1), ph = this.x * 1.7; let pose = this.pose(ph, run, false);
    if (this.ph === 'air') { const k = this.jump.t / this.jump.T; pose = this.kind === 'long' ? { lean: 0.15, legL: [lerp(0.6, 1.5, k), lerp(1.0, 0.1, k)], legR: [lerp(-0.4, 1.4, k), lerp(0.4, 0.1, k)], armL: [lerp(2.4, 1.0, k), 0.2], armR: [lerp(2.0, 1.2, k), 0.2] } : { lean: lerp(0.1, 1.4, Math.sin(Math.PI * k)), legL: [lerp(0.5, 1.2, k), 0.7], legR: [lerp(-0.2, 1.0, k), 0.3], armL: [2.2, 0.2], armR: [2.0, 0.2] }; }
    if (this.ph === 'wait') pose = { lean: 0.1, legL: [-0.1, 0.1], legR: [0.1, 0.1], armL: [0.2, 0.3], armR: [0.2, 0.3] };
    personSide(ctx, { x, y: ly - air, s: 0.6, dir: 1, look: this.look, pose }); ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, ly - air - 112); ctx.lineTo(x - 6, ly - air - 124); ctx.lineTo(x + 6, ly - air - 124); ctx.fill();
  }
  drawHUDJump(ctx, inp) {
    panel(ctx, 12, 12, 250, 84, '#0b1020', 12); text(ctx, t('ath.ev.' + this.ev), 24, 30, { size: 14, align: 'left', color: '#ffd23f' });
    if (this.kind === 'long') { text(ctx, t('ath.attempt') + ' ' + num(Math.min(this.at + 1, this.attempts)) + '/' + num(this.attempts), 24, 54, { size: 14, align: 'left' }); text(ctx, t('stat.best') + ': ' + num(this.best.toFixed(2)) + ' m', 24, 78, { size: 16, align: 'left', color: '#7CFF8A' }); }
    else { text(ctx, t('ath.bar') + ': ' + num(this.bar.toFixed(2)) + ' m', 24, 54, { size: 14, align: 'left' }); text(ctx, t('ath.try') + ' ' + num(this.tries + 1) + '/3   ·   ' + t('stat.best') + ': ' + num(this.best.toFixed(2)), 24, 78, { size: 13, align: 'left', color: '#7CFF8A' }); }
    if (this.ph === 'run') { text(ctx, num(this.v.toFixed(1)) + ' m/s', W / 2, 30, { size: 20, color: '#fff' }); const target = this.kind === 'long' ? this.board : this.mark; bar(ctx, W / 2 - 150, 48, 300, 8, clamp(this.x / target, 0, 1), '#ffd23f'); }
    if (!this.auto) { button(ctx, inp, 'a', 140, 440, 64, t('ath.left'), '#ff9a2e', { fixed: true }); button(ctx, inp, 'b', 300, 440, 64, t('ath.right'), '#2aa7ff', { fixed: true }); button(ctx, inp, 'c', 840, 430, 64, t('ath.jump'), '#2ecf7a'); }
    if (this.ph === 'air' && this.kind === 'long' && !this.auto) text(ctx, t('ath.hang'), W / 2, 110, { size: 20, color: '#ffd23f', stroke: 'rgba(0,0,0,.6)' });
  }
  drawThrow(ctx, t0) {
    const hz = 250; this.stadium(ctx, t0, hz); vgrad(ctx, 0, hz, W, H - hz, '#3a9a42', '#2a7a36'); for (let i = 0; i < 12; i++) { ctx.fillStyle = 'rgba(255,255,255,' + (i % 2 ? 0.03 : 0) + ')'; ctx.fillRect(0, hz + i * 26, W, 26); }
    const y0 = 400, sc = this.E.D[1] > 60 ? 8 : this.E.D[1] > 30 ? 14 : 28, camx = this.ph === 'fly' || this.ph === 'landed' ? Math.max(0, this.cam - 6) : 0, off = (x) => 150 + (x - camx) * sc;
    const step = this.E.D[1] > 60 ? 10 : 5; for (let m = 0; m <= this.E.D[1] + 20; m += step) { const x = off(m); if (x < -20 || x > W + 20) continue; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x - 1, y0 - 4, 2, 60); text(ctx, num(m), x, y0 + 70, { size: 12, color: 'rgba(255,255,255,.8)' }); }
    ctx.fillStyle = '#d8d8d8'; ctx.beginPath(); ctx.ellipse(off(0) - 8, y0 + 40, 36, 12, 0, 0, TAU); ctx.fill();
    this.marks.forEach((d) => { if (d > 0) { const x = off(d); ctx.fillStyle = '#ffd23f'; ctx.fillRect(x - 2, y0 + 10, 4, 44); } });
    const px = off(0), py = y0 + 38, k = this.ph === 'angle' ? 1 : 0; let pose = { lean: 0.15, legL: [-0.3, 0.3], legR: [0.3, 0.3], armL: [0.3, 0.5], armR: [0.4, 0.4] };
    if (this.ph === 'power') { const w = Math.sin(this.t * 6) * 0.2; pose = { lean: -0.2 + w, legL: [-0.5, 0.4], legR: [0.5, 0.5], armL: [0.8, 0.4], armR: [-0.4 - this.pw.pos * 0.6, 0.5] }; }
    if (this.ph === 'angle' || this.ph === 'fly' || this.ph === 'landed') pose = { lean: 0.25, legL: [-0.5, 0.2], legR: [0.7, 0.4], armL: [0.3, 0.5], armR: [this.ph === 'angle' ? 2.3 : 2.6, 0.1] };
    shadow(ctx, px, y0 + 44, 26, 6, 0.3); personSide(ctx, { x: px, y: py + 8, s: 0.7, dir: 1, look: this.look, pose });
    if (this.flight) { const f = this.flight, bx = off(f.x), by = y0 + 20 - f.y * sc * 0.9; ctx.save(); ctx.translate(bx, by); if (this.E.mass === 'javelin') { ctx.rotate(-0.4 + f.t / f.T * 0.8); ctx.fillStyle = '#d0d4dc'; ctx.fillRect(-26, -1.5, 52, 3); ctx.fillStyle = '#c33'; ctx.fillRect(-6, -2, 10, 4); } else if (this.E.mass === 'discus') { ctx.rotate(f.t * 18); ctx.fillStyle = '#e8e8f2'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 3.5, 0, 0, TAU); ctx.fill(); } else { ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill(); } ctx.restore(); shadow(ctx, bx, y0 + 44, 8, 3, 0.3); }
    else if (this.ph !== 'wait') { const hx = px + 22, hy = py - 110; ctx.fillStyle = this.E.mass === 'shot' ? '#555' : '#d8d8e8'; ctx.beginPath(); ctx.arc(hx, hy, 6, 0, TAU); ctx.fill(); void k; }
  }
  drawHUDThrow(ctx, inp) {
    panel(ctx, 12, 12, 250, 84, '#0b1020', 12); text(ctx, t('ath.ev.' + this.ev), 24, 30, { size: 14, align: 'left', color: '#ffd23f' }); text(ctx, t('ath.attempt') + ' ' + num(Math.min(this.at + 1, this.attempts)) + '/' + num(this.attempts), 24, 54, { size: 14, align: 'left' }); text(ctx, t('stat.best') + ': ' + num(this.best.toFixed(2)) + ' m', 24, 78, { size: 16, align: 'left', color: '#7CFF8A' });
    if (this.ph === 'power') { rrect(ctx, W / 2 - 160, 70, 320, 18, 9); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill(); ctx.fillStyle = 'rgba(80,220,120,.8)'; ctx.fillRect(W / 2 - 160 + 320 * 0.82, 72, 320 * 0.15, 14); ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 - 160 + 320 * this.pw.pos - 3, 66, 6, 26); text(ctx, t('ath.power'), W / 2, 56, { size: 14, color: '#cde' }); }
    if (this.ph === 'angle') { rrect(ctx, W / 2 - 160, 70, 320, 18, 9); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill(); const o = (this.E.opt - 15) / 50; ctx.fillStyle = 'rgba(80,220,120,.8)'; ctx.fillRect(W / 2 - 160 + 320 * (o - 0.05), 72, 320 * 0.1, 14); ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 - 160 + 320 * this.ang.pos - 3, 66, 6, 26); text(ctx, t('ath.angle') + ' ' + num(Math.round(15 + this.ang.pos * 50)) + '°', W / 2, 56, { size: 14, color: '#cde' }); }
    if (!this.auto) button(ctx, inp, 'a', 850, 430, 66, this.ph === 'angle' ? t('ath.angle') : t('ath.throw'), '#ff9a2e');
  }
  draw(ctx, inp, t0) {
    if (this.kind === 'run' || this.kind === 'hurdle') { this.drawRun(ctx, t0); vignette(ctx, W, H, 0.3); this.drawHUDRun(ctx, inp); }
    else if (this.kind === 'long' || this.kind === 'high') { this.drawJump(ctx, t0); vignette(ctx, W, H, 0.3); this.drawHUDJump(ctx, inp); }
    else { this.drawThrow(ctx, t0); vignette(ctx, W, H, 0.3); this.drawHUDThrow(ctx, inp); }
    this.toasts.draw(ctx, 170);
  }
}
