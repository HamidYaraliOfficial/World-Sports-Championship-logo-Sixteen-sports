// Golf (top-down): procedurally generated holes (fairway, bunkers, water, trees, OB), wind, clubs, 3-tap swing meter,
// ball flight + roll by lie, penalties, and putting with green slope. Scored against simulated rivals (stroke play).
import { clamp, lerp, TAU, makeRng } from '../core/util.js';
import { text, rrect, shadow, vgrad, vignette, ball as drawBall } from '../core/draw.js';
import { W, H, stick, button, bar, panel, pill, Toasts, Countdown } from '../core/engine.js';
import { t, num } from '../core/i18n.js';
import { Sound, vibrate } from '../core/audio.js';
import { fieldNames } from '../core/field.js';

const CLUBS = [
  { id: 'dr', k: 'golf.driver', carry: 235, roll: 22, err: 1.2, apex: 0.2 }, { id: 'w3', k: 'golf.wood3', carry: 205, roll: 18, err: 1.1, apex: 0.2 }, { id: 'i5', k: 'golf.iron5', carry: 172, roll: 11, err: 1.0, apex: 0.22 },
  { id: 'i7', k: 'golf.iron7', carry: 145, roll: 7, err: 0.95, apex: 0.26 }, { id: 'i9', k: 'golf.iron9', carry: 118, roll: 4, err: 0.9, apex: 0.3 }, { id: 'pw', k: 'golf.pw', carry: 92, roll: 2.5, err: 0.85, apex: 0.34 }, { id: 'sw', k: 'golf.sw', carry: 62, roll: 0.8, err: 0.8, apex: 0.4 },
];
const LIE = { tee: { m: 1, r: 1 }, fairway: { m: 1, r: 1 }, rough: { m: 0.82, r: 0.3 }, sand: { m: 0.62, r: 0.1 }, green: { m: 1, r: 0.8 }, tree: { m: 0.7, r: 0 } };
const MU = [1.5, 1.05, 0.65, 0.3, 0.0, -0.3]; // rival average strokes vs par by difficulty

function makeHole(rng, par) {
  const L = par === 3 ? rng.range(125, 185) : par === 4 ? rng.range(290, 390) : rng.range(450, 530);
  const bend = rng.range(-28, 28), fw = par === 3 ? 30 : 34, Rg = par === 3 ? 14 : 15.5;
  const xc = (y) => bend * Math.sin(Math.PI * clamp(y / L, 0, 1.15));
  const g = { x: xc(L), y: L }; const pin = { x: g.x + rng.range(-5, 5), y: L + rng.range(-5, 5) };
  const slope = { x: rng.range(-0.22, 0.22), y: rng.range(-0.22, 0.22) };
  const bunkers = [], trees = [], water = [];
  const nb = rng.int(2, 4); for (let i = 0; i < nb; i++) { const y = i === 0 ? L - rng.range(6, 18) : rng.range(L * 0.35, L * 0.9), side = rng.chance(0.5) ? 1 : -1, r = rng.range(8, 13); bunkers.push({ x: xc(y) + side * (fw / 2 + r * 0.25 + (i === 0 ? Rg * 0.7 : 0)), y, rx: r, ry: r * rng.range(0.7, 1.2) }); }
  if (par > 3 && rng.chance(0.75)) { const y = rng.range(L * 0.45, L * 0.7), side = rng.chance(0.5) ? 1 : -1, r = rng.range(14, 22); water.push({ x: xc(y) + side * (fw / 2 + r * 0.55), y, rx: r, ry: r * 0.8 }); }
  for (let i = 0; i < 26; i++) { const y = rng.range(-10, L + 30), side = rng.chance(0.5) ? 1 : -1, off = fw / 2 + rng.range(9, 52); trees.push({ x: xc(y) + side * off, y, r: rng.range(3.2, 6.5), s: rng.range(0.85, 1.15) }); }
  return { par, L, fw, Rg, xc, g, pin, slope, bunkers, trees, water };
}

export class GolfMatch {
  constructor(cfg) {
    this.cfg = cfg; this.rng = makeRng(cfg.seed || 21); this.auto = !!cfg.auto; this.training = !!cfg.training; const o = cfg.opts || {};
    this.nHoles = this.training ? 3 : ((o.len === 'std') ? 6 : 3); const pars = [4, 3, 5, 4, 3, 4]; this.holes = []; for (let i = 0; i < this.nHoles; i++) this.holes.push(makeHole(this.rng, pars[i % pars.length]));
    this.attrs = cfg.me.attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 };
    this.hi = 0; this.strokes = []; this.rivals = fieldNames(cfg, 5).map((n) => ({ name: n, total: 0, strokes: [] })); this.toasts = new Toasts(); this.cd = new Countdown(2.0);
    this.done = false; this.result = null; this.endDelay = 1.8; this.state = 'intro'; this.stT = 0; this.t = 0; this.seedLook = (cfg.seed || 1) & 0xff;
    this.ball = { x: 0, y: 0, z: 0 }; this.prev = { x: 0, y: 0 }; this.flight = null; this.sw = { ph: 'idle', pos: 0, P: 0, dir: 1 }; this.aim = 0; this.club = 0; this.hc = 0; this.lie = 'tee'; this.putt = null; this.camZ = 1.6; this.cam = { x: 0, y: 0 };
    this.wind = { x: 0, y: 0, s: 0 }; this.lastDrop = null; this.holeStart();
  }
  get hole() { return this.holes[this.hi]; }
  say(s, c, z) { this.toasts.add(s, c, 1.3, z || 38); }
  holeStart() {
    const h = this.hole; this.ball.x = h.xc(0); this.ball.y = 0; this.prev = { x: this.ball.x, y: this.ball.y }; this.hc = 0; this.lie = 'tee'; this.sw = { ph: 'idle', pos: 0, P: 0, dir: 1 }; this.putt = null; this.flight = null;
    const sp = this.rng.range(0, 7) * (this.cfg.diff >= 0 ? 1 : 1), a = this.rng.range(0, TAU); this.wind = { x: Math.cos(a) * sp, y: Math.sin(a) * sp, s: sp };
    this.aim = Math.atan2(h.pin.x - this.ball.x, h.pin.y - this.ball.y) * 0; this.autoClub(); this.state = 'aim'; this.stT = 0;
    this.say(t('golf.hole') + ' ' + num(this.hi + 1) + ' · ' + t('golf.par') + ' ' + num(h.par), '#ffd23f', 36);
  }
  terrain(x, y) {
    const h = this.hole;
    if (Math.hypot(x - h.pin.x, y - h.pin.y) <= h.Rg + (Math.hypot(h.g.x - h.pin.x, h.g.y - h.pin.y) > 0 ? 0 : 0) && Math.hypot(x - h.g.x, y - h.g.y) <= h.Rg) return 'green';
    for (const w of h.water) if (((x - w.x) / w.rx) ** 2 + ((y - w.y) / w.ry) ** 2 <= 1) return 'water';
    for (const b of h.bunkers) if (((x - b.x) / b.rx) ** 2 + ((y - b.y) / b.ry) ** 2 <= 1) return 'sand';
    if (Math.abs(x - h.xc(y)) > 68 || y < -35 || y > h.L + 60) return 'ob';
    if (y < 6 && y > -6 && Math.abs(x - h.xc(0)) < 5) return 'tee';
    if (Math.abs(x - h.xc(y)) < h.fw / 2 && y > -4 && y < h.L + 6) return 'fairway';
    return 'rough';
  }
  treeAt(x, y) { for (const tr of this.hole.trees) if (Math.hypot(x - tr.x, y - tr.y) < tr.r) return tr; return null; }
  distPin() { const h = this.hole; return Math.hypot(this.ball.x - h.pin.x, this.ball.y - h.pin.y); }
  autoClub() { const d = this.distPin(); let best = 0; for (let i = CLUBS.length - 1; i >= 0; i--) { if (CLUBS[i].carry + CLUBS[i].roll * 0.8 >= d) { best = i; break; } if (i === 0) best = 0; } this.club = this.lie === 'tee' && d > 230 ? 0 : best; if (this.lie === 'sand') this.club = Math.max(this.club, 5); this.aimToPin(); }
  aimToPin() { const h = this.hole; this.aim = Math.atan2(h.pin.x - this.ball.x, h.pin.y - this.ball.y); }
  onGreen() { return this.terrain(this.ball.x, this.ball.y) === 'green'; }
  // ------------------------------------------------------------------ shots
  swing(P, e) {
    const c = CLUBS[this.club], lie = LIE[this.lie] || LIE.rough, acc = 1.5 - this.attrs.accuracy;
    const pow = 0.9 + 0.2 * this.attrs.power;
    const err = (e * 0.19 * c.err * acc) * (this.rng() < 0.5 ? -1 : 1) + this.rng.gauss() * 0.012 * c.err * (this.lie === 'rough' ? 2 : 1);
    const dir = this.aim + err, d = c.carry * Math.pow(P, 0.92) * lie.m * pow * (P > 0.97 ? 1.02 : 1);
    const ft = 1.1 + d / 85, wdrift = { x: this.wind.x * ft * 0.45 * (1 - c.apex), y: this.wind.y * ft * 0.45 * (1 - c.apex) };
    const sx = this.ball.x, sy = this.ball.y;
    const lx = sx + Math.sin(dir) * d + wdrift.x, ly = sy + Math.cos(dir) * d + wdrift.y;
    this.flight = { x0: sx, y0: sy, x1: lx, y1: ly, T: ft, t: 0, apex: Math.max(2, d * c.apex * 0.5), dir, d, club: c, hit: null, rollDist: 0, P, e };
    // tree collision on the ground path early/late in flight
    const steps = 24; for (let i = 1; i < steps; i++) { const s = i / steps; if (s > 0.18 && s < 0.82) continue; const px = lerp(sx, lx, s), py = lerp(sy, ly, s), tr = this.treeAt(px, py); if (tr && c.apex < 0.34) { this.flight.hit = { x: px, y: py }; this.flight.x1 = px + Math.sin(dir) * 5; this.flight.y1 = py + Math.cos(dir) * 5; this.flight.T *= s + 0.1; break; } }
    this.prev = { x: sx, y: sy }; this.hc++; this.state = 'fly'; this.stT = 0; Sound.sfx(P > 0.6 ? 'smash' : 'hitSoft'); vibrate(15, this.cfg.vibrate);
  }
  land() {
    const f = this.flight; let x = f.x1, y = f.y1; const ter = this.terrain(x, y);
    if (f.hit) { this.say(t('golf.tree'), '#ffb347', 30); Sound.sfx('thud'); }
    let roll = f.club.roll * (LIE[ter] ? LIE[ter].r : 0.3) * Math.min(1, f.P * 1.1) * (f.hit ? 0 : 1);
    if (ter === 'water' || ter === 'ob') roll = 0;
    x += Math.sin(f.dir) * roll; y += Math.cos(f.dir) * roll;
    let fin = this.terrain(x, y);
    if (ter === 'sand') { x = f.x1; y = f.y1; fin = 'sand'; }
    this.ball.x = x; this.ball.y = y; this.flight = null;
    if (fin === 'water' || fin === 'ob') { this.hc++; this.say(fin === 'water' ? t('golf.water') : t('golf.ob'), '#6cf', 40); Sound.sfx('splash'); this.ball.x = this.prev.x; this.ball.y = this.prev.y; this.lie = this.terrain(this.ball.x, this.ball.y); }
    else { this.lie = fin; Sound.sfx(fin === 'sand' ? 'thud' : 'bounce'); }
    this.afterLand();
  }
  afterLand() {
    this.sw = { ph: 'idle', pos: 0, P: 0, dir: 1 };
    if (this.hc >= this.hole.par + 4) { this.holeOut(this.hole.par + 4, true); return; }
    if (this.onGreen()) { this.startPutt(); } else { this.autoClub(); this.state = 'aim'; this.stT = 0; }
  }
  startPutt() { const h = this.hole; this.putt = { aim: Math.atan2(h.pin.x - this.ball.x, h.pin.y - this.ball.y), charge: 0, charging: false, v: null }; this.state = 'putt'; this.stT = 0; this.lie = 'green'; }
  doPutt(P) {
    const h = this.hole, a = this.putt.aim, acc = 1.5 - this.attrs.accuracy, v0 = P * 8.6; const dev = this.rng.gauss() * 0.018 * acc + (P > 0.8 ? this.rng.gauss() * 0.01 : 0);
    this.putt.v = { vx: Math.sin(a + dev) * v0, vy: Math.cos(a + dev) * v0 }; this.hc++; this.state = 'roll'; this.stT = 0; Sound.sfx('hitSoft');
  }
  rollStep(dt) {
    const h = this.hole, v = this.putt.v, b = this.ball; const sp = Math.hypot(v.vx, v.vy);
    if (sp > 0.01) { const fr = 1.5; v.vx -= v.vx / sp * fr * dt; v.vy -= v.vy / sp * fr * dt; }
    v.vx += h.slope.x * dt * 3.2; v.vy += h.slope.y * dt * 3.2; b.x += v.vx * dt; b.y += v.vy * dt;
    const dpin = Math.hypot(b.x - h.pin.x, b.y - h.pin.y), s2 = Math.hypot(v.vx, v.vy);
    if (dpin < 0.11 && s2 < 1.9) { b.x = h.pin.x; b.y = h.pin.y; this.holeOut(this.hc); Sound.sfx('clang'); return true; }
    if (dpin < 0.2 && s2 < 2.4) { const k = 0.9; v.vx *= k; v.vy *= k; }
    if (this.terrain(b.x, b.y) !== 'green' && s2 > 0.5) { v.vx *= 0.9; v.vy *= 0.9; }
    return s2 < 0.06;
  }
  holeOut(strokes, pickup) {
    const par = this.hole.par; this.strokes.push(strokes); const d = strokes - par;
    this.rivals.forEach((r) => { const mu = MU[clamp(this.cfg.diff | 0, 0, 5)]; let s = par + Math.round(mu + this.rng.gauss() * 0.85); s = clamp(s, Math.max(1, par - 2), par + 4); r.strokes.push(s); r.total += s; });
    const nm = strokes === 1 ? t('golf.ace') : d <= -2 ? t('golf.eagle') : d === -1 ? t('golf.birdie') : d === 0 ? t('golf.parName') : d === 1 ? t('golf.bogey') : t('golf.double');
    this.say((pickup ? t('golf.pickup') + ' · ' : '') + nm, d <= -1 ? '#ffd23f' : d === 0 ? '#7CFF8A' : '#fff', 46); Sound.sfx(d <= 0 ? 'cheer' : 'clap'); this.state = 'holeout'; this.stT = 0; this.putt = null;
  }
  finish() {
    if (this.done) return; this.done = true; const mine = this.strokes.reduce((a, b) => a + b, 0), par = this.holes.reduce((a, h) => a + h.par, 0);
    let place = 1; this.rivals.forEach((r) => { if (r.total < mine) place++; }); const n = this.rivals.length + 1;
    const board = this.rivals.map((r) => ({ name: r.name, v: r.total })).concat([{ name: this.cfg.me.name, v: mine, me: true }]).sort((a, b) => a.v - b.v);
    this.result = { won: place === 1, place, n, medal: place <= 3, score: [mine, par], line: '', value: mine, board, boardLow: true, rows: [['stat.strokes', num(mine)], ['stat.vspar', (mine - par > 0 ? '+' : '') + num(mine - par)], ['stat.rank', num(place) + '/' + num(n)]], perf: clamp(1 - (mine - par + 2) / 14, 0, 1), record: { key: 'golf.vspar.' + this.nHoles, value: mine - par, better: 'min', unit: '' } };
    if (this.training) { this.result.board = null; this.result.won = mine - par <= 2; this.result.place = this.result.won ? 1 : 2; this.result.training = true; }
    Sound.sfx(place <= 3 ? 'win' : 'lose'); this.say(t('hud.finish'), '#ffd23f', 50);
  }
  // ------------------------------------------------------------------ update
  update(dt, inp) {
    this.toasts.update(dt); this.t += dt; this.stT += dt;
    if (this.cd.active) { this.cd.update(dt, (n) => Sound.sfx(n > 0 ? 'beep' : 'go')); return; }
    if (this.done) return;
    const h = this.hole;
    if (this.state === 'holeout') { if (this.stT > 1.8) { this.hi++; if (this.hi >= this.nHoles) { this.hi = this.nHoles - 1; this.state = 'over'; this.finish(); } else this.holeStart(); } }
    else if (this.state === 'fly') {
      const f = this.flight; f.t += dt; const s = clamp(f.t / f.T, 0, 1); this.ball.x = lerp(f.x0, f.x1, s); this.ball.y = lerp(f.y0, f.y1, s); this.ball.z = 4 * f.apex * s * (1 - s);
      if (s >= 1) { this.ball.z = 0; this.land(); }
    } else if (this.state === 'roll') { let stop = false; for (let i = 0; i < 4 && this.state === 'roll' && !stop; i++) stop = this.rollStep(dt / 4); if (stop && this.state === 'roll') { if (this.hc >= h.par + 4) { this.holeOut(h.par + 4, true); } else this.startPutt(); } }
    else if (this.state === 'aim') this.updateAim(dt, inp);
    else if (this.state === 'putt') this.updatePutt(dt, inp);
    // camera
    const tgt = this.state === 'putt' || this.state === 'roll' ? this.ball : { x: lerp(this.ball.x, h.pin.x, 0.3), y: lerp(this.ball.y, h.pin.y, 0.3) };
    const dp = this.distPin(), z = this.state === 'putt' || this.state === 'roll' ? 13 : dp < 45 ? 4.2 : dp < 110 ? 2.6 : 1.55;
    this.camZ = lerp(this.camZ, z, Math.min(1, dt * 3)); this.cam.x = lerp(this.cam.x, tgt.x, Math.min(1, dt * 5)); this.cam.y = lerp(this.cam.y, tgt.y, Math.min(1, dt * 5));
    Sound.crowd(0.05);
  }
  updateAim(dt, inp) {
    const ax = inp.axis(); if (!this.auto) { this.aim += ax.x * dt * 0.42; if (inp.pressed('c')) this.club = (this.club + 1) % CLUBS.length; if (inp.pressed('d')) this.club = (this.club + CLUBS.length - 1) % CLUBS.length; }
    const s = this.sw, c = CLUBS[this.club];
    const press = inp.pressed('a') || (this.auto && ((s.ph === 'idle' && this.stT > 0.8) || (s.ph === 'power' && s.pos >= clamp(this.autoPow(), 0.3, 1)) || (s.ph === 'acc' && s.pos <= 0.03 + this.rng() * 0.0)));
    if (s.ph === 'idle') { if (press) { s.ph = 'power'; s.pos = 0; } }
    else if (s.ph === 'power') { s.pos += dt / 1.15; if (press || s.pos >= 1) { s.P = clamp(s.pos, 0.05, 1); s.ph = 'acc'; s.pos = s.P; } }
    else if (s.ph === 'acc') { s.pos -= dt / 1.0; if (press) { const e = Math.max(0, s.pos); this.swing(s.P, e); s.ph = 'done'; } else if (s.pos < -0.12) { this.swing(s.P, 0.9); s.ph = 'done'; } }
    void c;
  }
  autoPow() { const c = CLUBS[this.club]; return clamp(this.distPin() / (c.carry + c.roll * 0.6), 0.25, 1); }
  updatePutt(dt, inp) {
    const p = this.putt, h = this.hole, ax = inp.axis();
    if (this.auto) { p.aim = Math.atan2(h.pin.x - this.ball.x - h.slope.x * 1.6 * Math.min(8, this.distPin()) * 0.3, h.pin.y - this.ball.y - h.slope.y * 1.6 * Math.min(8, this.distPin()) * 0.3); const need = clamp(Math.sqrt(2 * 1.5 * (this.distPin() + 0.5)) / 8.6, 0.05, 1); p.charging = true; p.charge = clamp(p.charge + dt / 1.4, 0, 1); if (p.charge >= need) { this.doPutt(p.charge); p.charging = false; p.charge = 0; } return; }
    p.aim += ax.x * dt * 0.5;
    if (inp.down('a')) { p.charging = true; p.charge = clamp(p.charge + dt / 1.4, 0, 1); }
    else if (p.charging) { this.doPutt(Math.max(0.03, p.charge)); p.charging = false; p.charge = 0; }
  }
  // ------------------------------------------------------------------ drawing
  S(x, y) { return [W / 2 + (x - this.cam.x) * this.camZ, H * 0.58 - (y - this.cam.y) * this.camZ]; }
  draw(ctx, inp, t0) {
    const h = this.hole, z = this.camZ;
    ctx.fillStyle = '#2f6a2c'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) { ctx.fillStyle = 'rgba(0,0,0,' + (i % 2 ? 0.05 : 0.0) + ')'; ctx.fillRect(0, i * 36, W, 36); }
    // fairway ribbon
    ctx.fillStyle = '#4a9a3a'; ctx.beginPath(); const step = 12; for (let y = -10; y <= h.L + 8; y += step) { const p = this.S(h.xc(y) - h.fw / 2, y); if (y === -10) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); } for (let y = h.L + 8; y >= -10; y -= step) { const p = this.S(h.xc(y) + h.fw / 2, y); ctx.lineTo(p[0], p[1]); } ctx.closePath(); ctx.fill();
    // stripes
    ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,.05)'; for (let y = 0; y < h.L; y += 24) { const a = this.S(h.xc(y) - h.fw / 2, y), b = this.S(h.xc(y) + h.fw / 2, y + 12); ctx.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]); } ctx.restore();
    // tee
    { const p = this.S(h.xc(0), 0); ctx.fillStyle = '#5db04a'; rrect(ctx, p[0] - 4 * z, p[1] - 4 * z, 8 * z, 8 * z, 3); ctx.fill(); }
    // green + fringe
    { const p = this.S(h.g.x, h.g.y); ctx.fillStyle = '#3f8f35'; ctx.beginPath(); ctx.arc(p[0], p[1], (h.Rg + 2.2) * z, 0, TAU); ctx.fill(); ctx.fillStyle = '#6fd25a'; ctx.beginPath(); ctx.arc(p[0], p[1], h.Rg * z, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.1)'; for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.arc(p[0], p[1], h.Rg * z * i / 5, 0, TAU); ctx.stroke(); } }
    h.water.forEach((w) => { const p = this.S(w.x, w.y); const g = ctx.createRadialGradient(p[0] - w.rx * z * 0.3, p[1] - w.ry * z * 0.3, 2, p[0], p[1], w.rx * z); g.addColorStop(0, '#6ec7ff'); g.addColorStop(1, '#2b79c9'); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p[0], p[1], w.rx * z, w.ry * z, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1.5; ctx.stroke(); });
    h.bunkers.forEach((b) => { const p = this.S(b.x, b.y); ctx.fillStyle = '#e8d49a'; ctx.beginPath(); ctx.ellipse(p[0], p[1], b.rx * z, b.ry * z, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#b9a56a'; ctx.lineWidth = 2; ctx.stroke(); });
    // slope arrows on green when putting
    if (this.state === 'putt' || this.state === 'roll') { ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 2; const sl = h.slope, mag = Math.hypot(sl.x, sl.y); for (let gx = -12; gx <= 12; gx += 6) for (let gy = -12; gy <= 12; gy += 6) { if (Math.hypot(gx, gy) > h.Rg - 2) continue; const p = this.S(h.g.x + gx, h.g.y + gy), L = 7 + mag * 40, dx = sl.x / mag * L, dy = -sl.y / mag * L; ctx.beginPath(); ctx.moveTo(p[0] - dx / 2, p[1] - dy / 2); ctx.lineTo(p[0] + dx / 2, p[1] + dy / 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(p[0] + dx / 2, p[1] + dy / 2); ctx.lineTo(p[0] + dx / 2 - dx * 0.35 + dy * 0.25, p[1] + dy / 2 - dy * 0.35 - dx * 0.25); ctx.stroke(); } }
    // hole + flag
    { const p = this.S(h.pin.x, h.pin.y); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(2.5, 0.11 * z * 2.2), 0, TAU); ctx.fill(); if (z < 9) { ctx.strokeStyle = '#eee'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - 34); ctx.stroke(); ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.moveTo(p[0], p[1] - 34); ctx.lineTo(p[0] + 18 + Math.sin(this.t * 4) * 2, p[1] - 28); ctx.lineTo(p[0], p[1] - 22); ctx.fill(); } }
    // aim line
    const b = this.ball, bp = this.S(b.x, b.y);
    if (this.state === 'aim') { const c = CLUBS[this.club], d = c.carry * z, ax = bp[0] + Math.sin(this.aim) * d, ay = bp[1] - Math.cos(this.aim) * d; ctx.setLineDash([8, 7]); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(bp[0], bp[1]); ctx.lineTo(ax, ay); ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(ax, ay, 8, 0, TAU); ctx.stroke(); }
    if (this.state === 'putt' && this.putt) { const L = 6 * z; ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(bp[0], bp[1]); ctx.lineTo(bp[0] + Math.sin(this.putt.aim) * L * (0.3 + 0.7 * this.putt.charge), bp[1] - Math.cos(this.putt.aim) * L * (0.3 + 0.7 * this.putt.charge)); ctx.stroke(); ctx.setLineDash([]); }
    // trees (drawn after ground)
    h.trees.forEach((tr) => { const p = this.S(tr.x, tr.y); if (p[0] < -60 || p[0] > W + 60 || p[1] < -60 || p[1] > H + 60) return; ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(p[0] + 3, p[1] + 4, tr.r * z, tr.r * z * 0.9, 0, 0, TAU); ctx.fill(); const g = ctx.createRadialGradient(p[0] - tr.r * z * 0.3, p[1] - tr.r * z * 0.3, 1, p[0], p[1], tr.r * z * 1.05); g.addColorStop(0, '#5ec24c'); g.addColorStop(1, '#1f5a24'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p[0], p[1], tr.r * z * 1.05, 0, TAU); ctx.fill(); });
    // ball
    const zz = this.ball.z, r = Math.max(3, 0.21 * z * 1.0) + zz * 0.15; shadow(ctx, bp[0] + zz * 0.4, bp[1] + zz * 0.2, r * 1.3, r * 0.7, 0.35); drawBall(ctx, bp[0], bp[1] - zz * 1.2, r, '#fff');
    vignette(ctx, W, H, 0.25); this.drawHUD(ctx, inp); this.toasts.draw(ctx, 150); this.cd.draw(ctx, 200);
  }
  drawHUD(ctx, inp) {
    const h = this.hole, c = CLUBS[this.club]; const par = this.holes.slice(0, this.hi + (this.state === 'holeout' ? 1 : 0)).reduce((a, x) => a + x.par, 0), tot = this.strokes.reduce((a, b) => a + b, 0);
    panel(ctx, 12, 12, 250, 94, '#0b1020', 12);
    text(ctx, t('golf.hole') + ' ' + num(this.hi + 1) + '/' + num(this.nHoles) + '  ·  ' + t('golf.par') + ' ' + num(h.par), 24, 30, { size: 15, align: 'left', color: '#ffd23f' });
    text(ctx, t('stat.strokes') + ': ' + num(this.hc) + '    (' + num(tot) + ' / ' + num(par) + ')', 24, 54, { size: 14, align: 'left' });
    text(ctx, t('golf.toPin') + ': ' + num(Math.round(this.distPin())) + ' m', 24, 76, { size: 14, align: 'left', color: '#cde' }); text(ctx, t('golf.lie.' + (this.lie || 'rough')), 24, 94, { size: 12, align: 'left', color: '#9ab' });
    panel(ctx, W - 170, 12, 120, 70, '#0b1020', 12); text(ctx, t('arc.wind'), W - 110, 26, { size: 12, color: '#cde' });
    ctx.save(); ctx.translate(W - 110, 52); ctx.rotate(Math.atan2(this.wind.y * -1, this.wind.x)); ctx.strokeStyle = '#7cf'; ctx.lineWidth = 3; const L = 6 + this.wind.s * 2.2; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L, 0); ctx.lineTo(L - 6, -5); ctx.moveTo(L, 0); ctx.lineTo(L - 6, 5); ctx.stroke(); ctx.restore(); text(ctx, num(this.wind.s.toFixed(1)) + ' m/s', W - 110, 74, { size: 11 });
    if (this.state === 'aim' || this.state === 'fly') { pill(ctx, W / 2 - 90, 14, 180, 30, '#0b1020'); text(ctx, t(c.k) + ' · ' + num(c.carry) + ' m', W / 2, 29, { size: 15 }); }
    if (this.state === 'aim') { const s = this.sw, x = W - 60, y0 = 140, hh = 240; rrect(ctx, x - 12, y0, 24, hh, 8); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill(); ctx.fillStyle = 'rgba(80,200,120,.8)'; ctx.fillRect(x - 10, y0 + hh - 22, 20, 18); const p = s.ph === 'power' || s.ph === 'acc' ? s.pos : 0; ctx.fillStyle = s.ph === 'acc' ? '#ffd23f' : '#fff'; ctx.fillRect(x - 15, y0 + hh - hh * clamp(p, 0, 1) - 3, 30, 6); if (s.ph === 'acc') { ctx.strokeStyle = '#ff9a2e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 18, y0 + hh - hh * s.P); ctx.lineTo(x + 18, y0 + hh - hh * s.P); ctx.stroke(); } }
    if (this.state === 'putt' && this.putt) { bar(ctx, W / 2 - 100, H - 44, 200, 12, this.putt.charge, '#ffd23f'); text(ctx, t('golf.puttPower'), W / 2, H - 58, { size: 13 }); }
    if (!this.auto) { stick(ctx, inp, 120, 420, 70); button(ctx, inp, 'a', 850, 430, 56, this.state === 'putt' ? t('golf.putt') : t('golf.swing'), '#ff9a2e'); if (this.state === 'aim') { button(ctx, inp, 'c', 748, 440, 34, t('golf.clubNext'), '#2aa7ff'); button(ctx, inp, 'd', 748, 366, 30, t('golf.clubPrev'), '#7c5cff'); } }
  }
}
