// Skill / judged sports: Weightlifting (snatch, clean & jerk), Diving (3 m springboard / 10 m platform), Gymnastics (cue-based routines on
// floor, vault, high bar, rings) and Skateboarding (street run with combos). Rivals are simulated from the difficulty level.
import { clamp, lerp, TAU, makeRng } from '../core/util.js';
import { personSide, resolveLook, text, rrect, shadow, crowd, vgrad, vignette, POSE_IDLE } from '../core/draw.js';
import { W, H, mx, stick, button, bar, panel, pill, Toasts } from '../core/engine.js';
import { t, num } from '../core/i18n.js';
import { Sound } from '../core/audio.js';
import { fieldNames } from '../core/field.js';

const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const wrapA = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const lbl = (ctx, s, x, y, size, color, align) => text(ctx, s, x, y, { size, color: color || '#fff', align: align || 'center', stroke: 'rgba(0,0,0,.6)', strokeW: 5, weight: '900' });
function mixPose(a, b, k) { const o = {}; for (const key in a) { const x = a[key], y = b[key]; o[key] = Array.isArray(x) ? [lerp(x[0], y[0], k), lerp(x[1], y[1], k)] : lerp(x, y, k); } return o; }
function fyMax(P, s) { const Q = Object.assign({}, POSE_IDLE, P), f = (l) => 42 * s * Math.cos(l[0]) + 42 * s * Math.cos(l[0] - l[1]); return Math.max(f(Q.legL), f(Q.legR)); }
// draws an athlete rotated about the middle of the torso (cx, cy); returns joints in the rotated frame
function bodyAt(ctx, o) {
  const s = o.s || 1; ctx.save(); ctx.translate(o.cx, o.cy); ctx.rotate(o.rot || 0); if (o.sx != null) ctx.scale(o.sx, 1);
  const J = personSide(ctx, { x: 0, y: fyMax(o.pose, s) - 22 * s, s, dir: o.dir || 1, look: o.look, pose: o.pose }); ctx.restore(); return J;
}
function arena(ctx, t0, seed, c0, c1, crowdH, dark) { vgrad(ctx, 0, 0, W, H, c0, c1); crowd(ctx, 0, 0, W, crowdH, { rows: 4, seed, t: t0, excite: 0.3, dark: dark == null ? 0.35 : dark }); }

export class JudgedMatch {
  constructor(sport, cfg) {
    this.sport = sport; this.cfg = cfg; this.rng = makeRng(cfg.seed || 77); this.auto = !!cfg.auto; this.training = !!cfg.training; this.o = cfg.opts || {}; this.diff = clamp(cfg.diff | 0, 0, 5);
    this.attrs = cfg.me.attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 }; this.look = resolveLook(cfg.me.look); this.names = fieldNames(cfg, 5);
    this.toasts = new Toasts(); this.done = false; this.result = null; this.endDelay = 1.8; this.t = 0; this.seedLook = (cfg.seed || 1) & 0xff;
    this.mode = new ({ lift: LiftMode, dive: DiveMode, gym: GymMode, skate: SkateMode }[sport])(this);
  }
  say(s, c, z) { this.toasts.add(s, c, 1.2, z || 36); }
  skill(k) { return clamp((this.attrs[k] - 0.5) / 0.5, 0, 1); }
  rv(lo, hi, spread) { const out = []; for (let k = 0; k < 5; k++) out.push(lerp(lo, hi, clamp(this.diff / 5 + (k - 2) * 0.045, 0.02, 1.05)) * (1 + this.rng.gauss() * (spread || 0.05))); return out; }
  update(dt, inp) { this.t += dt; this.toasts.update(dt); if (this.done) return; this.mode.update(dt, inp); }
  draw(ctx, inp, t0) { this.mode.draw(ctx, inp, t0); vignette(ctx, W, H, 0.3); this.mode.hud(ctx, inp); this.toasts.draw(ctx, 190); }
  finish(val, unit, rows, key, rivals, lo, hi) {
    if (this.done) return; this.done = true; if (this.training) rivals = [];
    const fins = [{ name: this.cfg.me.name, v: val, me: true }].concat(rivals.map((v, i) => ({ name: this.names[i], v, me: false }))).sort((a, b) => b.v - a.v);
    const place = fins.findIndex((f) => f.me) + 1, n = fins.length;
    this.result = { won: this.training ? val >= lerp(lo, hi, 0.45) : place === 1, place: this.training ? 1 : place, n, medal: place <= 3 && !this.training, value: val, unit, board: this.training ? null : fins, boardLow: false, training: this.training, rows: rows.concat(this.training ? [] : [['stat.rank', num(place) + '/' + num(n)]]), perf: clamp((val - lo) / (hi - lo), 0, 1), record: key ? { key, value: val, better: 'max', unit } : null };
    Sound.sfx(place <= 3 || this.training ? 'win' : 'lose');
  }
}

// ====================================================================================== WEIGHTLIFTING
const LF = {
  setup: { lean: 0.95, head: -0.45, legL: [0.95, 1.9], legR: [0.9, 1.85], armL: [0.12, 0], armR: [0.1, 0] },
  pull: { lean: 0.5, head: -0.2, legL: [0.6, 1.0], legR: [0.55, 0.95], armL: [0.12, 0.1], armR: [0.1, 0.1] },
  ext: { lean: -0.05, head: 0, legL: [0.02, 0.02], legR: [0, 0.02], armL: [0.2, 0.3], armR: [0.18, 0.3] },
  snCatch: { lean: 0.2, head: -0.1, legL: [1.65, 2.5], legR: [1.6, 2.45], armL: [3.0, 0.05], armR: [2.95, 0.05] },
  rack: { lean: 0.1, head: 0, legL: [1.4, 2.2], legR: [1.35, 2.15], armL: [1.2, 1.8], armR: [1.1, 1.8] },
  dip: { lean: 0, head: 0, legL: [0.6, 1.1], legR: [0.55, 1.05], armL: [1.2, 1.8], armR: [1.1, 1.8] },
  over: { lean: 0, head: 0, legL: [0.02, 0.02], legR: [0, 0.02], armL: [3.05, 0], armR: [3.0, 0] },
};
class LiftMode {
  constructor(m) {
    this.m = m; const o = m.o; this.lifts = o.lift === 'total' ? ['snatch', 'cj'] : [o.lift === 'cj' ? 'cj' : 'snatch']; this.base = 70 + 95 * m.skill('power');
    this.li = 0; this.att = 0; this.log = []; this.best = { snatch: 0, cj: 0 }; this.from = LF.setup; this.to = LF.setup; this.ta = 1; this.td = 0.3; this.rep = 0; this.e = [0, 0, 0];
    this.bx = 0; this.maxx = 0; this.ph1 = m.rng.range(0, 6); this.ph2 = m.rng.range(0, 6); this.u = 0; this.at = 0; this.mark = 0; this.zone = [0.8, 0.2]; this.win = 0.1; this.drop = false; this.dy = 0; this.dv = 0; this.lights = null; this.ok = false; this.over = 0;
    this.enter();
  }
  get L() { return this.lifts[this.li]; }
  get cap() { return this.base * (this.L === 'cj' ? 1.22 : 1); }
  curPose() { return mixPose(this.from, this.to, ease(this.ta / this.td)); }
  goto(p, d) { this.from = this.curPose(); this.to = p; this.ta = 0; this.td = d; }
  enter() {
    const l = this.log.length && this.log[this.log.length - 1].lift === this.L ? this.log[this.log.length - 1] : null;
    this.minW = l ? l.w + (l.ok ? 1 : 0) : 20; this.w = Math.max(this.minW, Math.round(this.cap * (this.att === 0 ? 0.86 : l && l.ok ? 0.96 : 1.0)));
    this.phase = 'pick'; this.pt = 0; this.goto(LF.setup, 0.5); this.drop = false; this.dy = 0; this.dv = 0; this.lights = null; this.over = 0;
  }
  start() {
    const m = this.m, jit = 0.025 + 0.045 * (1 - m.skill('accuracy')), r = this.w / this.cap; this.phase = 'pull'; this.pt = 0; this.goto(LF.setup, 0.3); Sound.sfx('beep');
    this.zone = [0.8, clamp(0.75 * (1.14 - r), 0, 0.4) * (1 + 0.3 * m.skill('accuracy'))]; this.at = (0.8 + m.rng.gauss() * jit) * 1.9; this.maxx = 0; this.bx = 0;
  }
  ring(inp, tgt) { const go = this.m.auto ? this.pt >= this.at : (inp.pressed('a') || inp.pressed('b')); if (go) return Math.abs(this.pt - tgt) / this.win; return this.pt > tgt + 0.55 ? 9 : null; }
  setRing(tgt) { const m = this.m, r = this.w / this.cap; this.win = clamp(0.05 + 0.2 * (1.12 - r), 0.025, 0.2) * (1 + 0.3 * m.skill('accuracy')); this.at = tgt + m.rng.gauss() * (0.02 + 0.04 * (1 - m.skill('accuracy'))); }
  fail() { this.drop = true; this.dv = 0; this.m.say(t('lift.fail'), '#ff5a4a', 34); this.verdict(false); }
  verdict(okRun) {
    const m = this.m, emax = Math.max(this.e[0], this.e[1], this.e[2]); this.lights = [];
    for (let i = 0; i < 3; i++) this.lights.push(okRun && m.rng.chance(1 - (0.08 + 0.55 * Math.max(0, emax - 0.65))));
    this.ok = this.lights.filter(Boolean).length >= 2; this.log.push({ lift: this.L, w: this.w, ok: this.ok }); if (this.ok) this.best[this.L] = Math.max(this.best[this.L], this.w);
    this.phase = 'verdict'; this.pt = 0; if (this.ok) { this.goto(LF.over, 0.4); m.say(t('lift.good'), '#7CFF8A', 44); Sound.sfx('cheer'); } else { if (!this.drop) { this.drop = true; this.dv = 0; } m.say(t('lift.no'), '#ff5a4a', 44); Sound.sfx('buzzer'); }
  }
  update(dt, inp) {
    const m = this.m; this.pt += dt; this.ta += dt; const r = this.w / this.cap, acc = m.skill('accuracy');
    if (this.drop) { this.dv += 2200 * dt; this.dy = Math.min(this.dy + this.dv * dt, 400); }
    if (this.phase === 'pick') {
      if (m.auto) { if (this.pt > 0.5) this.start(); return; }
      let d = 0; for (const k of ['c', 'd', 'e', 'f']) if (inp.pressed(k)) d += { c: 1, d: -1, e: -5, f: 5 }[k];
      this.rep -= dt; const hc = inp.heldFor('c'), hd = inp.heldFor('d'); if (this.rep <= 0) { if (hc > 0.45) { d += hc > 1.5 ? 3 : 1; this.rep = 0.09; } else if (hd > 0.45) { d -= hd > 1.5 ? 3 : 1; this.rep = 0.09; } }
      this.w = clamp(this.w + d, this.minW, 260); if (inp.pressed('a')) this.start(); return;
    }
    if (this.phase === 'pull') {
      const ph = (this.pt / 1.9) % 2; this.mark = ph < 1 ? ph : 2 - ph; const go = m.auto ? this.pt >= this.at : inp.pressed('a');
      if (go || this.pt > 5.7) { const zw = this.zone[1]; this.e[0] = zw < 0.004 || this.pt > 5.7 ? 9 : Math.abs(this.mark - this.zone[0]) / (zw / 2); if (this.e[0] > 1) { this.goto(LF.pull, 0.4); this.fail(); return; } this.phase = 'catch'; this.pt = 0; this.goto(LF.ext, 0.3); this.setRing(0.78); }
    } else if (this.phase === 'catch') {
      const e = this.ring(inp, 0.78); if (e == null) return; this.e[1] = e; if (e > 1) { this.fail(); return; }
      if (this.L === 'cj') { this.goto(LF.rack, 0.25); this.phase = 'jerk'; this.pt = 0; this.setRing(0.62); this.goto(LF.dip, 0.5); } else { this.goto(LF.snCatch, 0.2); this.phase = 'hold'; this.pt = 0; this.goto(LF.over, 1.4); }
    } else if (this.phase === 'jerk') {
      const e = this.ring(inp, 0.62); if (e == null) return; this.e[1] = Math.max(this.e[1], e); if (e > 1) { this.fail(); return; } this.phase = 'hold'; this.pt = 0; this.goto(LF.over, 1.3);
    } else if (this.phase === 'hold') {
      const A = 0.25 + 0.55 * r, drift = A * (1.2 * Math.cos(2.3 * this.pt + this.ph1) + 0.5 * Math.cos(4.1 * this.pt + this.ph2));
      const u = m.auto ? clamp(-this.bx * 3 - drift / 1.8 + m.rng.gauss() * 0.15 * (1 - acc), -1, 1) : inp.axis().x; this.u = u; this.bx += (drift + 1.8 * u) * dt; this.maxx = Math.max(this.maxx, Math.abs(this.bx));
      if (Math.abs(this.bx) > 0.85) { this.e[2] = 9; this.fail(); return; } if (this.pt >= 1.5) { this.e[2] = this.maxx / 0.85; this.verdict(true); }
    } else if (this.phase === 'verdict') {
      this.over = Math.min(1, this.over + dt * 2);
      if (this.pt > 2.3) { this.att++; if (this.att >= 3) { this.att = 0; this.li++; if (this.li >= this.lifts.length) { this.li = this.lifts.length - 1; this.end(); return; } } this.enter(); }
    }
  }
  end() {
    const m = this.m, bomb = this.lifts.some((l) => this.best[l] === 0), val = bomb ? 0 : this.lifts.reduce((a, l) => a + this.best[l], 0), n = this.lifts.length, rivals = [];
    for (let k = 0; k < 5; k++) { let tot = 0, b = false; const f = clamp(m.diff / 5 + (k - 2) * 0.05, 0.02, 1.05); this.lifts.forEach((l) => { const cap = lerp(66, 168, f) * (1 + m.rng.gauss() * 0.05) * (l === 'cj' ? 1.22 : 1); if (m.rng.chance(0.07)) b = true; tot += Math.round(cap * (0.93 + 0.07 * m.rng.range(0, 1))); }); rivals.push(b ? 0 : tot); }
    const rows = this.lifts.map((l) => ['lift.' + l, num(this.best[l]) + ' kg']); if (n > 1) rows.push(['stat.total', num(val) + ' kg']);
    m.finish(val, 'kg', rows, 'lift.' + (m.o.lift || 'snatch'), rivals, 55 * n, 190 * n);
  }
  draw(ctx, inp, t0) {
    const m = this.m; arena(ctx, t0, m.seedLook + 71, '#1a1030', '#2b1f4a', 270, 0.45); ctx.fillStyle = '#2b1f4a'; ctx.fillRect(0, 270, W, 270);
    vgrad(ctx, 150, 330, 660, 40, '#4a3a6a', '#2b1f4a'); ctx.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 8; i++) ctx.fillRect(170 + i * 80, 280, 40, 50);
    vgrad(ctx, 230, 420, 500, 70, '#8a5a30', '#5a3818'); ctx.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 1; i < 10; i++) ctx.fillRect(230 + i * 50, 420, 2, 70); ctx.fillStyle = '#c9a063'; ctx.fillRect(230, 418, 500, 5);
    const gy = 432, bx = this.phase === 'hold' ? this.bx : 0, P = this.curPose(); P.lean += bx * 0.12; P.armL = [P.armL[0] + bx * 0.1, P.armL[1]]; shadow(ctx, 480 + bx * 12, gy + 3, 70, 9, 0.35);
    const J = personSide(ctx, { x: 480 + bx * 12, y: gy, s: 1.3, dir: 1, look: m.look, pose: P }), rad = 18 + 16 * clamp(this.w / this.cap, 0.2, 1.2), hy = Math.min(J.handR.y + this.dy, gy - rad);
    const c = this.w / this.cap; ctx.fillStyle = c < 0.6 ? '#2a6fdb' : c < 0.85 ? '#f4d03f' : '#e63946'; ctx.beginPath(); ctx.arc(J.handR.x + 8, hy, rad, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(J.handR.x + 8, hy, rad * 0.55, 0, TAU); ctx.fill(); ctx.fillStyle = '#cfd3da'; ctx.beginPath(); ctx.arc(J.handR.x + 8, hy, 6, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(J.handR.x + 8, hy, rad, 0, TAU); ctx.stroke();
  }
  hud(ctx, inp) {
    const m = this.m, L = this.L; panel(ctx, 12, 12, 230, 80, '#0b1020', 12); text(ctx, t('lift.' + L), 24, 34, { size: 20, align: 'left', color: '#ffd23f' });
    const mine = this.log.filter((l) => l.lift === L);
    for (let i = 0; i < 3; i++) { const e = mine[i]; ctx.fillStyle = e ? (e.ok ? '#7CFF8A' : '#ff5a4a') : 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.arc(34 + i * 38, 68, 15, 0, TAU); ctx.fill(); if (e) text(ctx, num(e.w), 34 + i * 38, 68, { size: 11, color: '#000' }); }
    text(ctx, num(this.best[L]) + ' kg', 232, 34, { size: 16, align: 'right', color: '#cde' });
    lbl(ctx, num(this.w) + ' kg', 480, 56, 44, '#fff'); const ph = this.phase;
    if (ph === 'pick') {
      text(ctx, t('lift.pick'), 480, 100, { size: 17, color: '#cde' });
      if (!m.auto) { button(ctx, inp, 'e', 250, 440, 38, '-5', '#7c5cff'); button(ctx, inp, 'd', 340, 440, 44, '-1', '#7c5cff'); button(ctx, inp, 'c', 620, 440, 44, '+1', '#2ecf7a'); button(ctx, inp, 'f', 710, 440, 38, '+5', '#2ecf7a'); button(ctx, inp, 'a', 480, 440, 58, t('lift.go'), '#ff9a2e'); }
    }
    if (ph === 'pull') {
      const x0 = 300, w = 360; rrect(ctx, x0, 112, w, 18, 9); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill(); const zw = this.zone[1] * w; ctx.fillStyle = '#2ecf7a'; ctx.fillRect(x0 + this.zone[0] * w - zw / 2, 114, Math.max(zw, 2), 14);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(x0 + this.mark * w - 3, 106, 6, 30); text(ctx, t('lift.pull'), 480, 150, { size: 18, color: '#ffd23f' });
      if (!m.auto) button(ctx, inp, 'a', 840, 440, 64, t('lift.pullBtn'), '#ff9a2e');
    }
    if (ph === 'catch' || ph === 'jerk') {
      const tg = ph === 'catch' ? 0.78 : 0.62, R = 26 + Math.max(0, tg - this.pt) * 110 + Math.max(0, this.pt - tg) * 20; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(480, 150, 26, 0, TAU); ctx.stroke();
      ctx.strokeStyle = Math.abs(this.pt - tg) < this.win ? '#7CFF8A' : '#ffd23f'; ctx.beginPath(); ctx.arc(480, 150, R, 0, TAU); ctx.stroke(); text(ctx, t(ph === 'catch' ? 'lift.catch' : 'lift.jerk'), 480, 200, { size: 18, color: '#ffd23f' });
      if (!m.auto) button(ctx, inp, 'a', 840, 440, 64, t(ph === 'catch' ? 'lift.catchBtn' : 'lift.jerkBtn'), '#ff9a2e');
    }
    if (ph === 'hold') {
      const x0 = 300, w = 360; rrect(ctx, x0, 112, w, 18, 9); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill(); ctx.fillStyle = '#2ecf7a'; ctx.fillRect(x0 + w / 2 - 0.85 * w / 2, 114, 0.85 * w, 14); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x0 + w / 2 + this.bx * w / 2, 121, 11, 0, TAU); ctx.fill();
      text(ctx, t('lift.balance'), 480, 150, { size: 18, color: '#ffd23f' }); bar(ctx, 380, 168, 200, 8, this.pt / 1.5, '#4aa3ff'); if (!m.auto) stick(ctx, inp, 140, 430, 66);
    }
    if (ph === 'verdict' && this.lights) for (let i = 0; i < 3; i++) { ctx.fillStyle = this.lights[i] ? '#fff' : '#e63946'; ctx.beginPath(); ctx.arc(W - 150 + i * 46, 80, 18, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 3; ctx.stroke(); }
    void pill;
  }
}

// ====================================================================================== DIVING
const D3 = [[1, 1.6], [2, 1.9], [3, 2.3], [4, 2.8]], D10 = [[2, 1.9], [3, 2.3], [4, 2.8], [5, 3.2], [6, 3.6]], WY = 395, PXM = 30;
class DiveMode {
  constructor(m) {
    this.m = m; const o = m.o; this.h0 = o.board === 'plat' ? 10 : 3; this.list = this.h0 === 10 ? D10 : D3; this.NR = m.training ? 3 : (o.len === 'std' ? 5 : 3); this.round = 0; this.used = []; this.sel = 1; this.phase = 'choose'; this.pt = 0;
    this.total = 0; this.log = []; this.cards = []; this.points = 0; this.th = 0; this.om = 0; this.tuck = 0; this.q = 1; this.x = 0; this.y = 0; this.vy = 0; this.err = 0; this.sink = 0; this.at = 0; this.tgt = 0;
  }
  get n() { return this.list[this.sel][0]; }
  get dd() { return this.list[this.sel][1]; }
  Trem() { const g = 9.81; return (this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * g * (this.y - 1.2)))) / g; }
  update(dt, inp) {
    const m = this.m, acc = m.skill('accuracy'); this.pt += dt;
    if (this.phase === 'choose') {
      if (m.auto) { if (this.pt > 0.5) { const free = this.list.map((_, i) => i).filter((i) => this.used.indexOf(i) < 0); const pool = free.length ? free : this.list.map((_, i) => i); this.sel = pool[Math.min(pool.length - 1, Math.round((pool.length - 1) * (0.3 + 0.4 * m.diff / 5)))]; this.begin(); } return; }
      if (inp.pressed('c')) this.sel = (this.sel + 1) % this.list.length; if (inp.pressed('d')) this.sel = (this.sel + this.list.length - 1) % this.list.length;
      if (inp.pressed('a') && this.used.indexOf(this.sel) < 0) this.begin(); else if (inp.pressed('a')) m.say(t('dive.used'), '#ff8c7a', 28);
    } else if (this.phase === 'approach') {
      const go = m.auto ? this.pt >= this.at : inp.pressed('a');
      if (go || this.pt > 1.5) { this.q = go ? clamp(1 - Math.abs(this.pt - 1.0) / 0.45, 0.15, 1) : 0.15; this.takeoff(); }
    } else if (this.phase === 'air') {
      const th = Math.PI * this.n, wb = th * 0.45 / (this.h0 === 3 ? 1.45 : 1.85), wt = wb * (1 + 1.8 * (1 - 0.25 * acc)), e = th - (this.th + wb * this.Trem());
      const b = m.auto ? (e > m.rng.gauss() * 0.06 * (1.2 - acc)) : inp.down('b');
      this.om += ((b ? wt : wb) - this.om) * Math.min(1, dt * 18); this.tuck += ((b ? 1 : 0) - this.tuck) * Math.min(1, dt * 14); this.th += this.om * dt; this.pred = e;
      this.vy -= 9.81 * dt; this.y += this.vy * dt; this.x += 0.8 * dt; if (this.y <= 1.2 && this.vy < 0) { this.err = wrapA(this.th - th); this.phase = 'entry'; this.pt = 0; this.sink = 0; Sound.sfx('splash'); }
    } else if (this.phase === 'entry') {
      this.sink += dt * 2.5; if (this.pt > 1.3) this.judge();
    } else if (this.phase === 'judge') {
      if (this.pt > 2.8) { this.round++; if (this.round >= this.NR) this.end(); else { this.phase = 'choose'; this.pt = 0; this.sel = Math.min(this.sel, this.list.length - 1); } }
    }
  }
  begin() { const m = this.m; this.used.push(this.sel); this.phase = 'approach'; this.pt = 0; this.at = 1.0 + m.rng.gauss() * (0.04 + 0.06 * (1 - m.skill('accuracy'))); this.cards = []; Sound.sfx('beep'); }
  takeoff() {
    this.phase = 'air'; this.pt = 0; this.y = this.h0 + 1.77; this.x = 0; this.vy = this.h0 === 3 ? 3.8 + 1.8 * this.q : 2.6 + 1.6 * this.q; this.th = 0; this.tuck = 0;
    this.om = Math.PI * this.n * 0.45 / (this.h0 === 3 ? 1.45 : 1.85); this.pred = 0; Sound.sfx('swish');
  }
  judge() {
    const m = this.m, deg = Math.abs(this.err) * 180 / Math.PI; let base = clamp(10 - deg * 0.14 - (1 - this.q) * 1.0, 0, 10); if (deg < 5) base = Math.max(base, 9 + (5 - deg) / 10);
    const js = []; for (let i = 0; i < 5; i++) js.push(clamp(Math.round((base + m.rng.gauss() * 0.35) * 2) / 2, 0, 10)); const s = js.slice().sort((a, b) => a - b), sum3 = s[1] + s[2] + s[3], pts = Math.round(sum3 * this.dd * 100) / 100;
    this.cards = js; this.dropped = [js.indexOf(s[0]), js.lastIndexOf(s[4])]; this.points = pts; this.total = Math.round((this.total + pts) * 100) / 100; this.log.push({ n: this.n, dd: this.dd, pts, deg });
    this.phase = 'judge'; this.pt = 0; m.say(deg < 8 ? t('dive.rip') : deg < 25 ? t('dive.good') : t('dive.splash'), deg < 8 ? '#7CFF8A' : deg < 25 ? '#ffd23f' : '#ff8c7a', 40); Sound.sfx(deg < 25 ? 'cheer' : 'groan');
  }
  end() {
    const m = this.m, rivals = [];
    for (let k = 0; k < 5; k++) { let tot = 0; const f = clamp(m.diff / 5 + (k - 2) * 0.04, 0.02, 1.05); for (let r = 0; r < this.NR; r++) { const dd = this.list[Math.min(this.list.length - 1, Math.max(0, Math.round((this.list.length - 1) * clamp(0.25 + 0.5 * f + m.rng.gauss() * 0.15, 0, 1))))][1], b = clamp(lerp(5.3, 8.7, f) + m.rng.gauss() * 0.9, 1, 10); tot += Math.round(3 * b * 2) / 2 * dd; } rivals.push(Math.round(tot * 100) / 100); }
    const best = this.log.reduce((a, l) => Math.max(a, l.pts), 0);
    m.finish(this.total, 'pts', [['stat.total', num(this.total.toFixed(2))], ['stat.best', num(best.toFixed(2))], ['stat.avgEntry', num((this.log.reduce((a, l) => a + l.deg, 0) / Math.max(1, this.log.length)).toFixed(0)) + '°']], 'dive.' + this.h0 + '.' + this.NR, rivals, this.NR * 22, this.NR * 62);
  }
  pose() {
    const th = Math.PI * this.n, odd = this.n % 2 === 1, open = { lean: 0, head: 0, legL: [0.02, 0.02], legR: [0, 0.02], armL: odd ? [3.0, 0] : [0.15, 0], armR: odd ? [2.9, 0] : [0.1, 0] };
    const tuck = { lean: 0.9, head: 0.2, legL: [1.9, 2.4], legR: [1.85, 2.35], armL: [1.3, 1.0], armR: [1.2, 1.0] }; void th; return mixPose(open, tuck, ease(this.tuck));
  }
  draw(ctx, inp, t0) {
    const m = this.m, plat = this.h0 === 10; arena(ctx, t0, m.seedLook + 81, '#1c2b4a', '#2f4f7a', 250, 0.4); vgrad(ctx, 0, 200, W, WY - 200, '#26405f', '#3a6a96');
    ctx.fillStyle = '#d9d4c7'; ctx.fillRect(0, WY, 150, H - WY); ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, WY, 150, 6); vgrad(ctx, 150, WY, W - 150, H - WY, '#2ab5e6', '#1672b0');
    for (let i = 0; i < 40; i++) { const x = ((i * 61 + t0 * 14) % (W - 150)) + 150; ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x, WY + 8 + (i * 29) % (H - WY - 12), 30, 2); } ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(150, WY, W - 150, 3);
    const py = WY - this.h0 * PXM; ctx.fillStyle = '#9aa3b2'; ctx.fillRect(plat ? 70 : 100, py, 24, WY - py); ctx.fillStyle = plat ? '#d6dbe4' : '#f1f1f4'; ctx.fillRect(plat ? 20 : 30, py - 5, plat ? 140 : 150, 7); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(plat ? 20 : 30, py + 2, plat ? 140 : 150, 2);
    if (plat) { ctx.strokeStyle = '#9aa3b2'; ctx.lineWidth = 3; ctx.strokeRect(22, py - 40, 6, 36); } text(ctx, num(this.h0) + ' m', 60, WY + 22, { size: 14, color: '#555' });
    const s = 0.5; let cx, cy, rot = 0, pose, sx;
    if (this.phase === 'choose') { cx = 70; cy = py - 5 - (84 + 22) * s; pose = LF_stand; }
    else if (this.phase === 'approach') { const k = ease(this.pt / 0.8), cr = this.pt > 0.8 ? Math.sin((this.pt - 0.8) * 9) * 0.5 : 0; cx = lerp(70, 150, k); cy = py - 5 - (84 + 22) * s + Math.max(0, cr) * 6; pose = this.pt > 0.8 ? mixPose(LF_stand, LF_crouch, clamp((this.pt - 0.8) * 3, 0, 1)) : LF_stand; }
    else { cx = 160 + this.x * PXM; const yy = this.phase === 'air' ? this.y : Math.max(-3, 1.2 - this.sink); cy = WY - yy * PXM; rot = this.th; if (this.phase !== 'air') rot = Math.PI * this.n + this.err; pose = this.pose(); }
    if (this.phase === 'entry' && cy > WY + 6) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, WY); ctx.clip(); bodyAt(ctx, { cx, cy, rot, s, look: m.look, pose, sx }); ctx.restore(); ctx.save(); ctx.globalAlpha = 0.45; bodyAt(ctx, { cx, cy, rot, s, look: m.look, pose, sx }); ctx.restore(); }
    else if (this.phase !== 'judge' || true) bodyAt(ctx, { cx, cy, rot, s, look: m.look, pose, sx });
    if (this.phase === 'entry' || this.phase === 'judge') { const big = 0.3 + Math.abs(this.err) * 2.2, k = Math.min(1, this.pt / 1.1); ctx.fillStyle = 'rgba(255,255,255,' + (0.85 * (1 - k * 0.6)) + ')'; for (let i = 0; i < 14; i++) { const a = -Math.PI / 2 + (i - 6.5) * 0.16, r = (30 + i % 3 * 14) * big * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.9 + 0.1); ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r * 1.1, WY - Math.abs(Math.sin(a)) * r * 1.8 * (1 - k * 0.4), 3 + (i % 4), 0, TAU); ctx.fill(); } }
  }
  hud(ctx, inp) {
    const m = this.m; panel(ctx, 12, 12, 250, 86, '#0b1020', 12); text(ctx, t('dive.round', { n: num(Math.min(this.round + 1, this.NR)), m: num(this.NR) }), 24, 32, { size: 16, align: 'left', color: '#cde' });
    text(ctx, num(this.total.toFixed(1)), 24, 66, { size: 32, align: 'left', color: '#ffd23f' }); text(ctx, t(this.h0 === 10 ? 'dive.plat' : 'dive.spring'), 250, 32, { size: 14, align: 'right', color: '#cde' });
    if (this.phase !== 'choose') text(ctx, t('dive.n' + this.n) + '  DD ' + num(this.dd.toFixed(1)), 250, 70, { size: 14, align: 'right', color: '#fff' });
    if (this.phase === 'choose') {
      lbl(ctx, t('dive.choose'), 480, 40, 24, '#ffd23f'); for (let i = 0; i < this.list.length; i++) { const x = 480 + (i - (this.list.length - 1) / 2) * 150, sel = i === this.sel, used = this.used.indexOf(i) >= 0; ctx.save(); ctx.globalAlpha = used ? 0.4 : 0.9; rrect(ctx, x - 68, 70, 136, 74, 12); ctx.fillStyle = sel ? '#ff9a2e' : '#0b1020'; ctx.fill(); ctx.restore(); text(ctx, t('dive.n' + this.list[i][0]), x, 96, { size: 14 }); text(ctx, 'DD ' + num(this.list[i][1].toFixed(1)), x, 124, { size: 18, color: sel ? '#fff' : '#ffd23f' }); }
      if (!m.auto) { button(ctx, inp, 'd', 300, 440, 44, '◀', '#7c5cff'); button(ctx, inp, 'c', 660, 440, 44, '▶', '#7c5cff'); button(ctx, inp, 'a', 480, 440, 58, t('lift.go'), '#ff9a2e'); }
    }
    if (this.phase === 'approach') { const R = 28 + Math.max(0, 1.0 - this.pt) * 52 + Math.max(0, this.pt - 1.0) * -40; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(480, 150, 28, 0, TAU); ctx.stroke(); ctx.strokeStyle = Math.abs(this.pt - 1.0) < 0.15 ? '#7CFF8A' : '#ffd23f'; ctx.beginPath(); ctx.arc(480, 150, Math.max(4, R), 0, TAU); ctx.stroke(); text(ctx, t('dive.jump'), 480, 200, { size: 18, color: '#ffd23f' }); if (!m.auto) button(ctx, inp, 'a', 840, 430, 64, t('dive.jumpBtn'), '#ff9a2e'); }
    if (this.phase === 'air') {
      const e = this.pred || 0, x0 = 330, w = 300; rrect(ctx, x0, 112, w, 16, 8); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill(); ctx.fillStyle = '#2ecf7a'; ctx.fillRect(x0 + w / 2 - 22, 114, 44, 12); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x0 + w / 2 + clamp(e / 1.2, -1, 1) * w / 2, 120, 9, 0, TAU); ctx.fill();
      text(ctx, e > 0.25 ? t('dive.more') : e < -0.25 ? t('dive.open') : t('dive.release'), 480, 146, { size: 17, color: Math.abs(e) <= 0.25 ? '#7CFF8A' : '#ffd23f' }); if (!m.auto) button(ctx, inp, 'b', 840, 430, 70, t('dive.tuckBtn'), '#2aa7ff');
    }
    if (this.phase === 'judge') { for (let i = 0; i < 5; i++) { const k = ease((this.pt - i * 0.18) / 0.3); ctx.save(); ctx.globalAlpha = k * (this.dropped.indexOf(i) >= 0 ? 0.45 : 1); rrect(ctx, 330 + i * 62, 110 - (1 - k) * 30, 54, 54, 10); ctx.fillStyle = '#f5f5f5'; ctx.fill(); ctx.restore(); ctx.save(); ctx.globalAlpha = k; text(ctx, this.cards[i].toFixed(1), 357 + i * 62, 137 - (1 - k) * 30, { size: 20, color: '#111' }); ctx.restore(); } lbl(ctx, '+' + num(this.points.toFixed(2)), 480, 200, 34, '#ffd23f'); }
  }
}
const LF_stand = { lean: 0.02, head: 0, legL: [0.02, 0.02], legR: [0, 0.02], armL: [0.15, 0.1], armR: [0.1, 0.1] }, LF_crouch = { lean: 0.3, head: 0, legL: [0.6, 1.2], legR: [0.55, 1.15], armL: [0.9, 0.3], armR: [0.8, 0.3] };

// ====================================================================================== GYMNASTICS
const GP = {
  idle: { lean: 0.05, head: 0, legL: [0.05, 0.05], legR: [-0.05, 0.05], armL: [0.1, 0.3], armR: [-0.1, 0.3] },
  up: { lean: 0, head: 0, legL: [0.02, 0.02], legR: [-0.02, 0.02], armL: [2.7, 0.1], armR: [2.9, 0.1] },
  tuck: { lean: 0.9, head: 0.2, legL: [1.9, 2.4], legR: [1.85, 2.35], armL: [1.3, 1.0], armR: [1.2, 1.0] },
  layout: { lean: 0, head: 0, legL: [0.02, 0.02], legR: [0, 0.02], armL: [2.8, 0.05], armR: [2.7, 0.05] },
  leap: { lean: 0.1, head: 0, legL: [1.3, 0.05], legR: [-1.5, 0.05], armL: [2.1, 0], armR: [-0.8, 0] },
  twist: { lean: 0, head: 0, legL: [0.02, 0.02], legR: [0, 0.02], armL: [1.6, 0.2], armR: [1.5, 0.2] },
  hang: { lean: 0, head: 0, legL: [0.02, 0.02], legR: [0, 0.02], armL: [3.14, 0], armR: [3.1, 0] },
  lsit: { lean: 0, head: 0, legL: [1.45, 0], legR: [1.5, 0], armL: [3.14, 0], armR: [3.1, 0] },
};
const LANEX = [150, 310, 650, 810], LANEC = ['#ff9a2e', '#2aa7ff', '#2ecf7a', '#c46bff'], AP = 1.5, HY = 440, KEYS = ['a', 'b', 'c', 'd'];
class GymMode {
  constructor(m) {
    this.m = m; const o = m.o; this.ev = ['floor', 'vault', 'bars', 'rings'].indexOf(o.event) >= 0 ? o.event : 'floor'; this.lv = clamp(o.level | 0 || 2, 1, 3); this.D = [3.4, 4.6, 5.8][this.lv - 1]; this.E = 10; const n = [10, 14, 18][this.lv - 1] + (o.len === 'std' ? 4 : 0);
    this.cues = []; let tt = 3.0, last = -1, rep = 0; for (let i = 0; i < n; i++) { let lane = m.rng.int(0, 3); if (lane === last && rep >= 1) lane = (lane + 1 + m.rng.int(0, 2)) % 4; rep = lane === last ? rep + 1 : 0; last = lane; if (i === n - 1) lane = 3; this.cues.push({ t: tt, lane, st: 0, last: i === n - 1 }); tt += [1.05, 0.85, 0.7][this.lv - 1] * (0.9 + 0.3 * m.rng.range(0, 1)); }
    this.T = tt + 1.8; this.time = 0; this.anim = null; this.perf = 0; this.good = 0; this.miss = 0; this.wrong = 0; this.combo = 0; this.prog = 0; this.flash = []; this.stuck = null;
  }
  press(lane) {
    const m = this.m; let best = null; this.cues.forEach((c) => { if (c.lane === lane && c.st === 0 && Math.abs(c.t - this.time) < 0.22 && (!best || Math.abs(c.t - this.time) < Math.abs(best.t - this.time))) best = c; });
    if (!best) { this.wrong++; this.E -= 0.05; return; } const dt = Math.abs(best.t - this.time), pf = best.last ? 0.08 : 0.09;
    if (dt <= pf) { best.st = 1; this.perf++; this.combo++; this.say(t('ath.perfect'), '#ffd23f', lane); Sound.sfx('beep'); } else if (best.last && dt > 0.16) { best.st = 3; this.good++; this.E -= 0.3; this.say(t('ath.ok'), '#fff', lane); } else { best.st = 2; this.good++; this.combo++; this.E -= 0.12; this.say(t('ath.good'), '#fff', lane); Sound.sfx('swish'); }
    this.anim = { lane, t: 0, dur: lane === 3 ? 0.9 : 0.75 }; if (best.last) this.stuck = best.st === 1 ? 'perfect' : 'ok'; void m;
  }
  say(s, c, lane) { this.flash.push({ s, c, t: 0, x: mx(LANEX[lane]) }); if (this.flash.length > 4) this.flash.shift(); }
  update(dt, inp) {
    const m = this.m; this.time += dt; this.prog = clamp(this.time / this.T, 0, 1); if (this.anim) { this.anim.t += dt; if (this.anim.t > this.anim.dur) this.anim = null; } this.flash.forEach((f) => { f.t += dt; }); this.flash = this.flash.filter((f) => f.t < 0.7);
    if (m.auto) { const j = 0.03 + 0.04 * (1 - m.skill('accuracy')); this.cues.forEach((c) => { if (c.st === 0 && c.at == null) c.at = c.t + m.rng.gauss() * j; if (c.st === 0 && this.time >= c.at) this.press(c.lane); }); } else KEYS.forEach((k, i) => { if (inp.pressed(k)) this.press(i); });
    this.cues.forEach((c) => { if (c.st === 0 && this.time > c.t + 0.22) { c.st = 4; this.miss++; this.combo = 0; this.E -= c.last ? 1.2 : 0.5; this.anim = { lane: -1, t: 0, dur: 0.6 }; this.say(t('gym.wobble'), '#ff8c7a', c.lane); Sound.sfx('buzzer'); if (c.last) this.stuck = 'fall'; } });
    if (this.time > this.T) this.end();
  }
  end() {
    const m = this.m, E = Math.max(0, Math.round(this.E * 100) / 100), val = Math.round((this.D + E) * 100) / 100, rivals = m.rv(this.D + 6.2, this.D + 9.5, 0.012).map((v) => Math.round(v * 100) / 100);
    m.finish(val, 'pts', [['stat.difficulty', num(this.D.toFixed(1))], ['stat.execution', num(E.toFixed(2))], ['stat.perfect', num(this.perf) + '/' + num(this.cues.length)]], 'gym.' + this.ev + '.' + this.lv, rivals, this.D + 5.5, this.D + 9.9);
  }
  figure(ctx, t0) {
    const m = this.m, s = 0.95, a = this.anim, k = a ? a.t / a.dur : 0, lane = a ? a.lane : -2, hang = this.ev === 'bars' || this.ev === 'rings'; let pose = GP.idle, rot = 0, sx, lift = 0, dx = 0;
    if (a && lane >= 0) {
      if (lane === 0) { pose = mixPose(GP.layout, GP.tuck, Math.sin(Math.PI * clamp(k * 1.15, 0, 1))); rot = TAU * ease(k); lift = 120 * Math.sin(Math.PI * k); }
      else if (lane === 1) { pose = GP.twist; sx = Math.cos(k * TAU); lift = 80 * Math.sin(Math.PI * k); }
      else if (lane === 2) { pose = mixPose(GP.idle, GP.leap, Math.sin(Math.PI * clamp(k * 1.1, 0, 1))); lift = 60 * Math.sin(Math.PI * k); dx = 40 * k; }
      else pose = mixPose(GP.idle, GP.up, ease(k * 2));
    } else if (a) { pose = GP.idle; rot = 0.35 * Math.sin(k * 14) * (1 - k); }
    if (this.stuck === 'fall' && this.time > this.cues[this.cues.length - 1].t) { rot = 1.35; pose = GP.idle; }
    const gy = 428, cx0 = 480 + (this.ev === 'floor' ? 70 * Math.sin(this.prog * TAU * 1.5) : this.ev === 'vault' ? lerp(-110, 110, this.prog) : 0);
    if (!hang) { shadow(ctx, cx0 + dx, gy + 4, 36, 7, 0.3 * (1 - lift / 200)); bodyAt(ctx, { cx: cx0 + dx, cy: gy - (84 + 22) * s - lift, rot, sx, s, look: m.look, pose }); return; }
    const px = 480, py = this.ev === 'bars' ? 130 : 110, rings = this.ev === 'rings'; let phi = 0.32 * Math.sin(t0 * 1.9);
    if (a && lane === 0) { phi = TAU * ease(k); } else if (a && lane === 1) { phi = 0.1 * Math.sin(k * 6); } else if (a && lane === 2) { lift = 80 * Math.sin(Math.PI * k); phi = 0.3 * Math.sin(k * 6); } else if (a && lane === 3) { phi = 0.05 * Math.sin(k * 8); } else if (a) phi = 0.45 * Math.sin(k * 14) * (1 - k);
    const P = a && lane === 3 ? (rings ? GP.lsit : mixPose(GP.hang, GP.hang, 0)) : GP.hang; ctx.save(); ctx.translate(px, py - lift); ctx.rotate(phi); if (sx != null) ctx.scale(sx, 1); personSide(ctx, { x: 0, y: 105 * s + fyMax(P, s), s, dir: 1, look: m.look, pose: P }); ctx.restore();
  }
  draw(ctx, inp, t0) {
    const m = this.m, ev = this.ev; arena(ctx, t0, m.seedLook + 91, '#1a2038', '#2b3a63', 260, 0.45); ctx.fillStyle = '#26324f'; ctx.fillRect(0, 250, W, 290);
    if (ev === 'floor') { ctx.fillStyle = '#2a6fdb'; ctx.beginPath(); ctx.moveTo(230, 428); ctx.lineTo(730, 428); ctx.lineTo(800, 480); ctx.lineTo(160, 480); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#f5f5f5'; ctx.lineWidth = 4; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(330, 432, 300, 5); }
    else if (ev === 'vault') { ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(130, 428); ctx.lineTo(830, 428); ctx.lineTo(860, 470); ctx.lineTo(100, 470); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#2a2f40'; rrect(ctx, 430, 380, 100, 44, 8); ctx.fill(); ctx.fillStyle = '#e8c35a'; ctx.fillRect(436, 380, 88, 8); ctx.fillStyle = '#f1f1f1'; ctx.beginPath(); ctx.moveTo(330, 428); ctx.lineTo(380, 410); ctx.lineTo(400, 428); ctx.closePath(); ctx.fill(); }
    else { ctx.fillStyle = '#3a3f55'; ctx.fillRect(0, 428, W, 112); ctx.fillStyle = '#c9cdd6'; ctx.fillRect(360, 142, 6, 290); ctx.fillRect(600, 142, 6, 290); ctx.fillRect(250, 438, 460, 8);
      if (ev === 'bars') { ctx.fillStyle = '#e0e4ea'; ctx.fillRect(350, 126, 260, 6); } else { ctx.strokeStyle = '#d0d4dc'; ctx.lineWidth = 3; for (const rx of [455, 505]) { ctx.beginPath(); ctx.moveTo(rx, 132); ctx.lineTo(rx, 106); ctx.stroke(); ctx.beginPath(); ctx.arc(rx, 104, 11, 0, TAU); ctx.stroke(); } ctx.fillRect(350, 130, 260, 6); } }
    this.figure(ctx, t0);
    for (let i = 0; i < 4; i++) { const x = mx(LANEX[i]); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(x - 40, 120, 80, 350); ctx.strokeStyle = LANEC[i]; ctx.globalAlpha = 0.5; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, HY, 46, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
    this.cues.forEach((c) => { const d = c.t - this.time; if (d > AP || d < -0.3) return; const x = mx(LANEX[c.lane]), y = HY - d / AP * (HY - 130); ctx.save(); ctx.globalAlpha = c.st === 0 ? 1 : c.st === 4 ? 0.35 : clamp(1 + d / 0.3, 0, 1); ctx.fillStyle = LANEC[c.lane]; ctx.beginPath(); ctx.arc(x, y, c.last ? 34 : 28, 0, TAU); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke(); text(ctx, c.last ? '★' : t('gym.k' + c.lane), x, y, { size: 16, color: '#fff', weight: '900' }); ctx.restore(); });
    this.flash.forEach((f) => { ctx.save(); ctx.globalAlpha = 1 - f.t / 0.7; lbl(ctx, f.s, f.x, HY - 70 - f.t * 40, 20, f.c); ctx.restore(); });
  }
  hud(ctx, inp) {
    const m = this.m; panel(ctx, 12, 12, 250, 74, '#0b1020', 12); text(ctx, t('gym.' + this.ev), 24, 32, { size: 18, align: 'left', color: '#ffd23f' }); text(ctx, 'D ' + num(this.D.toFixed(1)) + '   E ' + num(Math.max(0, this.E).toFixed(2)), 24, 62, { size: 20, align: 'left' });
    if (this.combo > 2) lbl(ctx, '×' + num(this.combo), 480, 90, 28, '#ffd23f'); bar(ctx, 330, 24, 300, 8, this.prog, '#4aa3ff');
    if (!m.auto) { KEYS.forEach((k, i) => button(ctx, inp, k, LANEX[i], HY, 46, t('gym.k' + i), LANEC[i])); }
    void pill;
  }
}

// ====================================================================================== SKATEBOARDING
const G = 2000, GX = 240;
class SkateMode {
  constructor(m) { this.m = m; const o = m.o; this.runs = o.len === 'std' ? 2 : 1; this.run = 0; this.RT = o.len === 'std' ? 45 : 40; this.scores = []; this.pops = []; this.reset(); }
  reset() {
    const m = this.m; this.time = -2.2; this.sx = 0; this.v = 360 + 15 * this.run; this.y = 0; this.vy = 0; this.air = false; this.score = 0; this.combo = 0; this.comboT = 0; this.pend = 0; this.trick = null; this.tn = 0; this.bail = 0; this.grind = null; this.rot = 0; this.tAir = 0; this.obs = []; this.pops = []; this.fromKick = false; this.autoT = 0;
    let x = 760; const L = this.v * this.RT + 900; while (x < L) { const r = m.rng.range(0, 1), type = r < 0.3 ? 'rail' : r < 0.55 ? 'box' : r < 0.8 ? 'gap' : 'kicker', len = type === 'rail' ? 150 : type === 'box' ? 110 : type === 'gap' ? 150 : 100, h = type === 'rail' ? 34 : type === 'box' ? 44 : type === 'kicker' ? 48 : 0; this.obs.push({ type, x0: x, len, h, hit: false }); x += len + m.rng.range(400, 600); }
  }
  surf(x) { for (const o of this.obs) { if (x < o.x0) break; if (x >= o.x0 && x <= o.x0 + o.len) return o.type === 'gap' ? -70 : o.type === 'kicker' ? o.h * (x - o.x0) / o.len : o.h; } return 0; }
  obsAt(x) { for (const o of this.obs) if (x >= o.x0 && x <= o.x0 + o.len) return o; return null; }
  pop(s, c) { this.pops.push({ s, c: c || '#ffd23f', t: 0 }); if (this.pops.length > 4) this.pops.shift(); }
  crash(why) { this.bail = 0.95; this.grind = null; this.trick = null; this.pend = 0; this.combo = 0; this.comboT = 0; this.air = true; this.vy = why === 'gap' ? 0 : 260; this.m.say(t('skate.bail'), '#ff5a4a', 40); Sound.sfx('thud'); if (why === 'gap') this.gapSkip = this.obsAt(this.sx); }
  land() {
    if (this.trick) { this.crash('trick'); return; }
    this.air = false; this.vy = 0; this.rot = 0; const o = this.obsAt(this.sx);
    if (o && (o.type === 'rail' || o.type === 'box') && this.y >= o.h - 10) { this.grind = { o, end: o.x0 + o.len }; this.pend += 60; this.m.say(t('skate.grind'), '#2ecf7a', 28); Sound.sfx('grind'); }
    else if (this.pend > 0) { this.combo++; const mult = Math.min(4, 1 + 0.35 * (this.combo - 1)), pts = Math.round(this.pend * mult); this.score += pts; this.comboT = 3.2; this.pop('+' + num(pts) + (mult > 1 ? ' ×' + num(mult.toFixed(1)) : '')); this.pend = 0; Sound.sfx('step'); }
    this.tn = 0;
  }
  doTrick(kind) {
    if (this.trick || !this.air || this.bail > 0 || this.grind) return; const pts = { b: 120, c: 120, d: 150 }[kind]; this.trick = { kind, t: 0, dur: kind === 'd' ? 0.55 : 0.5 }; this.pend += pts + 30 * this.tn; this.tn++; Sound.sfx('swish');
  }
  ollie() { if (this.air || this.bail > 0) return; this.air = true; this.vy = 700; this.pend += 20; this.tAir = 0; Sound.sfx('swish'); }
  update(dt, inp) {
    const m = this.m; this.time += dt; this.pops.forEach((p) => { p.t += dt; }); this.pops = this.pops.filter((p) => p.t < 1.1);
    if (this.time < 0) return; if (this.time >= this.RT) { this.endRun(); return; }
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    const prevX = this.sx; this.tAir += dt; const sPrev = this.surf(prevX);
    if (m.auto) this.autoPlay(dt); else { if (inp.pressed('a')) { if (this.grind) { this.grind = null; this.air = true; this.vy = 520; this.pend += 80; this.tAir = 0; this.m.say(t('skate.out'), '#fff', 26); } else this.ollie(); } if (inp.pressed('b')) this.doTrick('b'); if (inp.pressed('c')) this.doTrick('c'); if (inp.pressed('d')) this.doTrick('d'); }
    if (this.trick) { this.trick.t += dt; if (this.trick.t >= this.trick.dur) { this.trick.done = true; this.trick = null; } }
    if (this.bail > 0) { this.bail -= dt; this.sx += this.v * 0.35 * dt; this.vy -= G * dt; this.y += this.vy * dt; const sf = this.surf(this.sx); if (this.y < sf) { this.y = sf; this.vy = 0; } if (this.bail <= 0) { if (this.gapSkip) { this.sx = this.gapSkip.x0 + this.gapSkip.len + 30; this.gapSkip = null; } this.y = this.surf(this.sx); this.air = false; this.vy = 0; } return; }
    this.sx += this.v * dt;
    if (this.grind) { this.y = this.grind.o.h; this.gAcc = (this.gAcc || 0) + 70 * Math.min(4, 1 + 0.35 * this.combo) * dt; if (this.gAcc >= 1) { this.score += Math.floor(this.gAcc); this.gAcc -= Math.floor(this.gAcc); }; if (this.sx >= this.grind.end) { this.grind = null; this.air = true; this.vy = 0; this.pend += 100; this.tAir = 0; } return; }
    const sNow = this.surf(this.sx);
    if (this.air) {
      this.vy -= G * dt; this.y += this.vy * dt;
      for (const o of this.obs) { if (!o.hit && prevX < o.x0 + o.len && this.sx >= o.x0 + o.len && (o.type === 'gap' || o.type === 'kicker' || this.y > o.h + 4) && this.y > Math.max(0, o.h) - 5 && o.type !== 'kicker') { o.hit = true; this.pend += o.type === 'gap' ? 300 : 150; this.pop(t(o.type === 'gap' ? 'skate.gap' : 'skate.over'), '#7CFF8A'); } }
      if (sNow > sPrev + 8 && this.y < sNow - 10) { this.crash('hit'); return; }
      if (this.vy <= 0 && this.y <= sNow) { this.y = sNow; if (sNow < 0) { this.crash('gap'); return; } this.land(); }
    } else {
      this.y = sNow; if (sNow > sPrev + 8) { this.crash('hit'); return; }
      if (sNow < sPrev - 4) { this.air = true; const kk = this.obsAt(prevX); this.vy = kk && kk.type === 'kicker' ? 760 : 0; this.tAir = 0; if (kk && kk.type === 'kicker') this.pend += 40; if (sNow < 0 && !(kk && kk.type === 'kicker')) { /* falling into a gap */ } }
    }
  }
  autoPlay(dt) {
    const m = this.m; if (this.bail > 0 || this.grind) { if (this.grind && this.sx > this.grind.end - 40 && m.rng.chance(0.5)) { this.grind = null; this.air = true; this.vy = 520; this.pend += 80; this.tAir = 0; } return; }
    const acc = m.skill('accuracy');
    if (!this.air) { const o = this.obs.find((q) => q.x0 + q.len > this.sx - 2 && q.type !== 'kicker'); if (!o) return; const d = o.x0 - this.sx; if (this.nextJ == null) this.nextJ = m.rng.gauss() * 22 * (1.3 - acc); const need = o.type === 'gap' ? 60 : 205; if (d <= need + this.nextJ && d > -4) { this.ollie(); this.nextJ = null; this.auTr = 0; } }
    else if (!this.trick && this.tAir > 0.08) { const rem = (this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * G * (this.y - Math.max(0, this.surf(this.sx + this.v * 0.4)))))) / G; if (rem > 0.62 && this.y > 40) this.doTrick(['b', 'c', 'd'][m.rng.int(0, 2)]); }
    void dt;
  }
  endRun() { this.scores.push(this.score); this.run++; if (this.run >= this.runs) this.end(); else { this.m.say(t('skate.run', { n: num(this.run + 1) }), '#ffd23f', 40); this.reset(); } }
  end() {
    const m = this.m, best = Math.max.apply(null, this.scores), rivals = m.rv(1200, 12000 * (this.runs > 1 ? 1.5 : 1), 0.08).map(Math.round);
    m.finish(best, 'pts', [['stat.best', num(best)], ['stat.runs', this.scores.map((s) => num(s)).join(' / ')]], 'skate.' + this.runs, rivals, 400, 12000);
  }
  draw(ctx, inp, t0) {
    const m = this.m, sc = this.sx; vgrad(ctx, 0, 0, W, 410, '#f6b36a', '#fbe3b0'); ctx.fillStyle = '#c98e5a'; for (let i = 0; i < 12; i++) { const bx = ((i * 190 - sc * 0.15) % (W + 260)) - 120; const hh = 160 + (i * 37) % 110; ctx.fillRect(bx < -120 ? bx + W + 260 : bx, 410 - hh, 120, hh); }
    ctx.fillStyle = '#a97040'; for (let i = 0; i < 9; i++) { const bx = ((i * 260 - sc * 0.3) % (W + 300)) - 140; ctx.fillRect(bx < -140 ? bx + W + 300 : bx, 410 - 150 - (i * 53) % 70, 150, 160); }
    ctx.fillStyle = '#9ea3ad'; ctx.fillRect(0, 410, W, H - 410); ctx.fillStyle = 'rgba(0,0,0,.14)'; for (let x = -((sc) % 140); x < W; x += 140) ctx.fillRect(x, 410, 3, H - 410); ctx.fillStyle = '#7d828c'; ctx.fillRect(0, 410, W, 6);
    const X = (wx) => GX + wx - sc;
    this.obs.forEach((o) => { const x = X(o.x0); if (x > W + 50 || x + o.len < -50) return;
      if (o.type === 'gap') { ctx.fillStyle = '#4a4e58'; ctx.fillRect(x, 410, o.len, 70); ctx.fillStyle = '#656a75'; for (let i = 0; i < 5; i++) ctx.fillRect(x + i * o.len / 5, 410 + i * 8, o.len / 5, 6); }
      else if (o.type === 'box') { ctx.fillStyle = '#c4c8d0'; ctx.fillRect(x, 410 - o.h, o.len, o.h); ctx.fillStyle = '#e8ebf0'; ctx.fillRect(x, 410 - o.h, o.len, 5); ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x, 410 - 8, o.len, 8); }
      else if (o.type === 'rail') { ctx.fillStyle = '#d9dde3'; ctx.fillRect(x, 410 - o.h, o.len, 5); ctx.fillStyle = '#6a6f7a'; ctx.fillRect(x + 8, 410 - o.h, 5, o.h); ctx.fillRect(x + o.len - 13, 410 - o.h, 5, o.h); }
      else { ctx.fillStyle = '#b9805a'; ctx.beginPath(); ctx.moveTo(x, 410); ctx.lineTo(x + o.len, 410 - o.h); ctx.lineTo(x + o.len, 410); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#e0b48a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, 410); ctx.lineTo(x + o.len, 410 - o.h); ctx.stroke(); } });
    const py = 410 - this.y; let rot = 0, pose; const bailing = this.bail > 0;
    if (bailing) { rot = (0.95 - this.bail) * 2.4; pose = { lean: 0.6, head: 0.2, legL: [0.9, 0.5], legR: [-0.6, 0.4], armL: [2.0, 0.2], armR: [1.2, 0.4] }; }
    else if (this.air || this.grind) { pose = { lean: 0.25, head: 0, legL: [0.7, 1.3], legR: [0.55, 1.2], armL: [1.1, 0.2], armR: [-0.7, 0.2] }; if (this.trick) pose = Object.assign({}, pose, { lean: 0.4 }); }
    else pose = { lean: 0.32, head: 0, legL: [0.55, 1.1], legR: [0.4, 0.95], armL: [0.9, 0.2], armR: [-0.7, 0.3] };
    shadow(ctx, GX, 413, 34 * (1 - clamp(this.y / 300, 0, 0.6)), 6, 0.3);
    // board
    ctx.save(); ctx.translate(GX, py - 7); const tr = this.trick; let fl = 1, rr = 0; if (tr) { const k = tr.t / tr.dur; if (tr.kind === 'd') rr = k * TAU; else fl = Math.cos(k * TAU * (tr.kind === 'b' ? 1 : -1)); } if (bailing) { ctx.translate((0.95 - this.bail) * 80, 0); ctx.rotate((0.95 - this.bail) * 5); }
    ctx.rotate(rr * 0); ctx.scale(tr && tr.kind === 'd' ? Math.cos(rr) : 1, fl); ctx.fillStyle = '#e63946'; rrect(ctx, -34, -4, 68, 8, 4); ctx.fill(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-22, 8, 6, 0, TAU); ctx.arc(22, 8, 6, 0, TAU); ctx.fill(); ctx.restore();
    if (bailing) bodyAt(ctx, { cx: GX + (0.95 - this.bail) * 40, cy: py - 55, rot, s: 0.8, look: m.look, pose }); else personSide(ctx, { x: GX, y: py - 7, s: 0.8, dir: 1, look: m.look, pose });
    this.pops.forEach((p) => { ctx.save(); ctx.globalAlpha = 1 - p.t / 1.1; lbl(ctx, p.s, GX + 120, py - 90 - p.t * 50, 24, p.c); ctx.restore(); });
  }
  hud(ctx, inp) {
    const m = this.m; panel(ctx, 12, 12, 240, 74, '#0b1020', 12); text(ctx, num(this.score), 24, 42, { size: 34, align: 'left', color: '#ffd23f' });
    text(ctx, this.runs > 1 ? t('skate.run', { n: num(this.run + 1) }) : t('sport.skateboarding'), 24, 72, { size: 14, align: 'left', color: '#cde' });
    if (this.combo > 0) lbl(ctx, '×' + num(Math.min(4, 1 + 0.35 * (this.combo - 1)).toFixed(1)), 270, 40, 26, '#ffd23f', 'left'); if (this.pend > 0) lbl(ctx, '+' + num(this.pend), 480, 100, 26, '#7CFF8A');
    bar(ctx, 330, 24, 300, 8, clamp(this.time / this.RT, 0, 1), '#4aa3ff'); if (this.time < 0) lbl(ctx, t('ath.marks'), 480, 190, 38, '#fff');
    if (!m.auto) { button(ctx, inp, 'a', 140, 440, 66, t('skate.ollie'), '#ff9a2e'); button(ctx, inp, 'b', 700, 450, 44, t('skate.kickflip'), '#2aa7ff', { size: 12 }); button(ctx, inp, 'c', 800, 410, 44, t('skate.heelflip'), '#2ecf7a', { size: 12 }); button(ctx, inp, 'd', 886, 462, 44, t('skate.shove'), '#c46bff', { size: 12 }); }
    void pill;
  }
}
