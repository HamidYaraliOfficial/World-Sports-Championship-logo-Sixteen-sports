// Precision sports: Archery (wind, draw, breath hold) and Sport Shooting (air-rifle style, decimal scoring).
// Format "score": you shoot ends against a simulated field of rivals; rank decides the result.
import { clamp, lerp, TAU, makeRng } from '../core/util.js';
import { text, rrect, shadow, vgrad, vignette, crowd, resolveLook, personSide } from '../core/draw.js';
import { W, H, stick, button, bar, panel, pill, Toasts, Countdown } from '../core/engine.js';
import { t, num, fmt } from '../core/i18n.js';
import { Sound, vibrate } from '../core/audio.js';
import { fieldNames } from '../core/field.js';

const DISTS = { archery: { s30: 30, s50: 50, s70: 70 } };
const RING = ['#f5f5f5', '#f5f5f5', '#1b1b1b', '#1b1b1b', '#2a76d2', '#2a76d2', '#d83a3a', '#d83a3a', '#f2c230', '#f2c230'];
// avg points per shot for rivals by difficulty (archery integer 0..10, shooting decimal 0..10.9)
const AIM = [6.2, 7.0, 7.7, 8.3, 8.9, 9.4];

export class PrecisionMatch {
  constructor(sport, cfg) {
    this.sport = sport; this.cfg = cfg; this.rng = makeRng(cfg.seed || 11); this.arch = sport === 'archery'; this.training = !!cfg.training; this.auto = !!cfg.auto;
    const o = cfg.opts || {}; this.dist = this.arch ? (DISTS.archery[o.dist] || 50) : 10;
    this.R = this.arch ? (this.dist >= 70 ? 0.61 : 0.40) : 0.0225 * 5.0; // metres: target radius
    this.ppe = this.arch ? 3 : 5; this.ends = this.training ? 99 : ((o.len === 'std') ? 5 : 3);
    this.end = 0; this.shot = 0; this.shots = []; this.total = 0; this.endScores = [];
    this.attrs = cfg.me.attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 };
    this.aim = { x: 0, y: 0 }; this.drift = { x: 0, y: 0 }; this.wind = this.newWind(); this.draw0 = 0; this.holding = false; this.breath = 1; this.t = 0; this.state = 'intro';
    this.hits = []; this.toasts = new Toasts(); this.cd = new Countdown(2.5); this.done = false; this.result = null; this.endDelay = 1.5; this.stT = 0; this.flinch = 0; this.zoomT = 0;
    this.rivals = fieldNames(cfg, 5).map((n, i) => ({ name: n, total: 0, perShot: AIM[clamp(cfg.diff | 0, 0, 5)] + (this.rng() - 0.5) * 0.9 + (i - 2) * 0.12 }));
    this.trainT = 90; this.seedLook = (cfg.seed || 1) & 0xff; this.lastScore = null; this.sway = this.rng() * 10;
    this.me = resolveLook(cfg.me.look);
  }
  newWind() { const sp = this.arch ? this.rng.range(0, 4.5) * (this.dist / 50) : 0; const ang = this.rng() < 0.5 ? this.rng.range(-0.6, 0.6) : this.rng.range(2.5, 3.8); return { speed: sp, dx: Math.cos(ang) * sp, dy: Math.sin(ang) * sp * 0.25, ang }; }
  say(s, c, z) { this.toasts.add(s, c, 1.1, z || 38); }
  scoreFor(dx, dy) {
    const d = Math.sqrt(dx * dx + dy * dy), w = this.R / 10;
    if (this.arch) { const s = Math.floor(11 - d / w); return clamp(s, 0, 10); }
    // decimal (0..10.9), ring width scaled so the "10" ring is tiny
    const rw = this.R / 10, v = 10.9 - d / rw * 0.97 + 0.0; return Math.floor(clamp(v, 0, 10.9) * 10) / 10;
  }
  fire() {
    // hit point = aim (with sway) + wind drift + dispersion
    const acc = 1.5 - this.attrs.accuracy, q = clamp(this.draw0, 0, 1);
    const disp = (this.arch ? 0.012 * (this.dist / 30) : 0.0016) * acc * (1.4 - 0.6 * q), s = this.R / 1;
    const wx = this.wind.dx * 0.035 * (this.dist / 50) * (this.dist / 50) * 0.5, wy = this.wind.dy * 0.02;
    const sw = this.swayVec();
    let hx = this.aim.x * this.R + sw.x * this.R + wx * 1 + this.rng.gauss() * disp, hy = this.aim.y * this.R + sw.y * this.R + wy + this.rng.gauss() * disp;
    hx += this.flinch * this.R * 0.12 * (this.rng() - 0.5); void s;
    const sc = this.scoreFor(hx, hy); this.shots.push(sc); this.total += sc; this.hits.push({ x: hx, y: hy, sc, end: this.end });
    this.lastScore = sc; this.state = 'flight'; this.stT = 0; this.draw0 = 0; this.holding = false;
    Sound.sfx(this.arch ? 'arrow' : 'gun'); setTimeout(() => Sound.sfx(this.arch ? 'thunk' : 'clang'), this.arch ? 220 : 90); vibrate(20, this.cfg.vibrate);
    this.say(this.arch ? num(sc) : num(sc.toFixed(1)), sc >= (this.arch ? 9 : 10) ? '#ffd23f' : sc >= (this.arch ? 7 : 8) ? '#7CFF8A' : '#fff', sc >= (this.arch ? 10 : 10.5) ? 56 : 44);
    if (sc >= (this.arch ? 10 : 10.5)) Sound.sfx('chime');
  }
  swayVec() {
    const hold = clamp(this.draw0, 0, 1), amp = (0.42 - 0.3 * hold * (this.breath > 0.05 ? 1 : -0.3)) * (this.arch ? 1 : 0.8) * (1.15 - 0.25 * this.attrs.stamina) * (this.breath > 0.05 ? 1 : 1.8) * (this.arch ? 1 : 0.55);
    const k = this.t * 1.7 + this.sway; return { x: Math.sin(k * 1.3) * amp * 0.6 + Math.sin(k * 3.1) * amp * 0.2, y: Math.cos(k * 1.1) * amp * 0.6 + Math.sin(k * 2.3 + 1) * amp * 0.2 + Math.sin(this.t * 2.2) * 0.05 * (1 - this.breath * 0.5) };
  }
  nextShot() {
    this.shot++;
    if (this.shot >= this.ppe) {
      const es = this.shots.slice(-this.ppe).reduce((a, b) => a + b, 0); this.endScores.push(es); this.end++; this.shot = 0;
      this.rivals.forEach((r) => { let s = 0; for (let i = 0; i < this.ppe; i++) { let v = r.perShot + this.rng.gauss() * (this.arch ? 1.25 : 0.9); v = clamp(v, 0, this.arch ? 10 : 10.9); s += this.arch ? Math.round(v) : Math.floor(v * 10) / 10; } r.total += s; });
      this.say(t('arc.end') + ' ' + num(this.end) + ': ' + num(this.arch ? es : es.toFixed(1)), '#fff', 36);
      if (this.end >= this.ends) { this.finish(); return; }
      this.hits = this.hits.filter((h) => h.end === this.end); this.wind = this.newWind();
    }
    this.state = 'aim'; this.stT = 0; this.breath = 1; this.draw0 = 0; this.aim = { x: this.aim.x * 0.5, y: this.aim.y * 0.5 };
  }
  rank() { const mine = this.total; let r = 1; this.rivals.forEach((x) => { if (x.total > mine + 1e-6) r++; }); return r; }
  finish() {
    if (this.done) return; this.done = true; const place = this.rank(), n = this.rivals.length + 1, me = place <= 3 || place === 1;
    const board = this.rivals.map((r) => ({ name: r.name, v: r.total })).concat([{ name: this.cfg.me.name, v: this.total, me: true }]).sort((a, b) => b.v - a.v);
    this.result = { won: place === 1, place, n, medal: place <= 3, score: [this.total, 0], line: '', value: this.total, unit: this.arch ? 'pts' : 'pts', board,
      rows: [['stat.total', num(this.arch ? this.total : this.total.toFixed(1))], ['stat.best', num(this.arch ? Math.max.apply(null, this.shots) : Math.max.apply(null, this.shots).toFixed(1))], ['stat.avg', num((this.total / Math.max(1, this.shots.length)).toFixed(this.arch ? 1 : 2))], ['stat.rank', num(place) + '/' + num(n)]],
      perf: clamp(this.total / (this.shots.length * (this.arch ? 10 : 10.9)), 0, 1), record: { key: this.sport + (this.arch ? '.' + this.dist : '') + '.total' + this.ends, value: this.total, better: 'max', unit: 'pts' } };
    if (this.training) { this.result.won = this.total / Math.max(1, this.shots.length) >= (this.arch ? 8 : 9); this.result.place = this.result.won ? 1 : 2; this.result.training = true; this.result.board = null; this.result.rows = [['stat.total', num(this.arch ? this.total : this.total.toFixed(1))], ['stat.avg', num((this.total / Math.max(1, this.shots.length)).toFixed(2))]]; this.result.record = { key: this.sport + '.trainavg', value: Math.round(this.total / Math.max(1, this.shots.length) * 100) / 100, better: 'max', unit: '' }; }
    this.say(me ? t('hud.victory') : t('hud.finish'), '#ffd23f', 50); Sound.sfx(place <= 3 ? 'win' : 'lose'); void me;
  }
  update(dt, inp) {
    this.toasts.update(dt); this.t += dt; this.stT += dt; this.flinch = Math.max(0, this.flinch - dt * 2);
    if (this.cd.active) { this.cd.update(dt, (n) => Sound.sfx(n > 0 ? 'beep' : 'go')); if (!this.cd.active) { this.state = 'aim'; this.stT = 0; } return; }
    if (this.done) return;
    if (this.training) { this.trainT -= dt; if (this.trainT <= 0 && this.state === 'aim') { this.finish(); return; } }
    if (this.state === 'flight') { if (this.stT > 1.1) this.nextShot(); return; }
    if (this.state !== 'aim') return;
    const ax = inp.axis(); let hold = inp.down('a') || this.auto && this.stT > 0.3;
    // aim nudging (stick moves the sight point)
    const sens = 0.5; this.aim.x = clamp(this.aim.x + (this.auto ? 0 : ax.x) * dt * sens, -1.1, 1.1); this.aim.y = clamp(this.aim.y + (this.auto ? 0 : ax.y) * dt * sens, -1.1, 1.1);
    if (this.auto) { const sw = this.swayVec(), wc = -this.wind.dx * 0.035 * (this.dist / 50) * (this.dist / 50) * 0.5 / this.R; this.aim.x += (wc - sw.x * 0.0 - this.aim.x) * 0.02; this.aim.y += (0 - this.aim.y) * 0.02; }
    if (hold) { this.holding = true; this.draw0 = clamp(this.draw0 + dt / (this.arch ? 1.5 : 1.1), 0, 1); this.breath = clamp(this.breath - dt / (4.2 + 2 * this.attrs.stamina), 0, 1); }
    else if (this.holding) { this.holding = false; if (this.draw0 < 0.22) { this.flinch = 1; this.draw0 = 0.3 * this.draw0; } this.fire(); return; }
    else this.breath = clamp(this.breath + dt * 0.35, 0, 1);
    if (this.auto && this.holding && (this.draw0 >= 0.95 || this.breath < 0.2) && this.stT > 1.6 + this.rng() * 0.8) { const sw = this.swayVec(); if (Math.abs(sw.x) < 0.1 && Math.abs(sw.y) < 0.1) { this.holding = false; this.fire(); } }
    Sound.crowd(0.1);
  }
  // ---------------------------------------------------------------- drawing
  drawTarget(ctx, cx, cy, rad) {
    // stand / backstop
    if (this.arch) { vgrad(ctx, 0, 0, W, H, '#9ad2f2', '#cfe9b0'); ctx.fillStyle = '#4e9a46'; ctx.fillRect(0, 330, W, 210); for (let i = 0; i < 9; i++) { ctx.fillStyle = 'rgba(0,0,0,.05)'; ctx.fillRect(0, 330 + i * 24, W, 12); } ctx.fillStyle = '#6a8f55'; ctx.beginPath(); ctx.moveTo(0, 330); for (let x = 0; x <= W; x += 60) ctx.lineTo(x, 300 - Math.sin(x * 0.011) * 22 - Math.cos(x * 0.02) * 10); ctx.lineTo(W, 330); ctx.fill();
      ctx.fillStyle = '#7b5a36'; ctx.fillRect(cx - 6, cy + rad * 0.9, 12, 140); ctx.fillRect(cx - rad * 0.9, cy + rad * 0.95, rad * 1.8, 10); ctx.fillStyle = '#d6b87a'; ctx.beginPath(); ctx.arc(cx, cy, rad * 1.12, 0, TAU); ctx.fill(); }
    else { vgrad(ctx, 0, 0, W, H, '#1b2133', '#2a3248'); ctx.fillStyle = '#e8e9ee'; ctx.fillRect(cx - rad * 1.3, cy - rad * 1.3, rad * 2.6, rad * 2.6); }
    for (let i = 10; i >= 1; i--) { ctx.fillStyle = this.arch ? RING[10 - i] : (i >= 5 ? '#1b1b1b' : '#f2f2f2'); ctx.beginPath(); ctx.arc(cx, cy, rad * i / 10, 0, TAU); ctx.fill(); ctx.strokeStyle = this.arch ? (i > 8 || i <= 6 && i > 4 ? '#222' : '#fff') : (i >= 5 ? '#888' : '#333'); ctx.lineWidth = 1; ctx.stroke(); }
    if (this.arch) { ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.arc(cx, cy, rad * 0.05, 0, TAU); ctx.stroke(); }
  }
  draw(ctx, inp, t0) {
    const cx = W / 2 + 40, cy = 250, rad = 170;
    this.drawTarget(ctx, cx, cy, rad);
    // impacts
    this.hits.forEach((h, i) => { const hx = cx + h.x / this.R * rad, hy = cy + h.y / this.R * rad; if (this.arch) { ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - 30, hy - 8); ctx.stroke(); ctx.fillStyle = '#e8453c'; ctx.beginPath(); ctx.moveTo(hx - 30, hy - 8); ctx.lineTo(hx - 44, hy - 14); ctx.lineTo(hx - 36, hy - 4); ctx.fill(); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx, hy, 3, 0, TAU); ctx.fill(); } else { ctx.fillStyle = 'rgba(255,200,60,.9)'; ctx.beginPath(); ctx.arc(hx, hy, Math.max(2.5, rad * 0.011 * 2), 0, TAU); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke(); } void i; });
    // sight / reticle
    if (this.state === 'aim' || this.state === 'intro') {
      const sw = this.swayVec(), rx = cx + (this.aim.x + sw.x) * rad, ry = cy + (this.aim.y + sw.y) * rad;
      ctx.save(); ctx.strokeStyle = this.holding ? '#ffd23f' : '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(rx, ry, 17, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(rx - 30, ry); ctx.lineTo(rx - 8, ry); ctx.moveTo(rx + 8, ry); ctx.lineTo(rx + 30, ry); ctx.moveTo(rx, ry - 30); ctx.lineTo(rx, ry - 8); ctx.moveTo(rx, ry + 8); ctx.lineTo(rx, ry + 30); ctx.stroke(); ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(rx, ry, 2.5, 0, TAU); ctx.fill(); ctx.restore();
    }
    // scope vignette for shooting
    if (!this.arch) { const g = ctx.createRadialGradient(cx, cy, 190, cx, cy, 420); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.85)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    vignette(ctx, W, H, 0.3);
    // archer bow (draw animation)
    if (this.arch && !this.auto) { ctx.save(); ctx.translate(120, 380); ctx.strokeStyle = '#4a2f18'; ctx.lineWidth = 7; ctx.lineCap = 'round'; const d = this.draw0; ctx.beginPath(); ctx.arc(60 + d * 6, 0, 120, -1.1, 1.1); ctx.stroke(); ctx.strokeStyle = '#eee'; ctx.lineWidth = 1.5; const bx = 60 + Math.cos(1.1) * 120 + d * 6, by = Math.sin(1.1) * 120; ctx.beginPath(); ctx.moveTo(bx, -by); ctx.lineTo(60 - 40 * d + 6 * d - 20, 0); ctx.lineTo(bx, by); ctx.stroke(); ctx.strokeStyle = '#cfa56a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(60 - 40 * d - 20, 0); ctx.lineTo(240, 0); ctx.stroke(); ctx.restore(); }
    this.drawHUD(ctx, inp);
    this.toasts.draw(ctx, 140); this.cd.draw(ctx, 200);
  }
  drawHUD(ctx, inp) {
    panel(ctx, 12, 12, 260, 84, '#0b1020', 12);
    text(ctx, t(this.arch ? 'sport.archery' : 'sport.shooting') + ' · ' + num(this.dist) + 'm', 24, 30, { size: 14, align: 'left', color: '#cde' });
    text(ctx, t('stat.total') + ': ' + num(this.arch ? this.total : this.total.toFixed(1)), 24, 54, { size: 22, align: 'left', color: '#ffd23f' });
    for (let i = 0; i < this.ppe; i++) { const v = this.shots.length >= 0 ? this.shots[this.shots.length - (this.shots.length % this.ppe || (this.state === 'flight' && false ? 0 : 0)) + i] : null; const x = 24 + i * 46; rrect(ctx, x, 66, 40, 22, 6); ctx.fillStyle = v != null && i < (this.shot === 0 && this.shots.length && this.state === 'aim' ? 0 : (this.shot || (this.state === 'flight' ? this.ppe : 0))) ? '#2a3b66' : 'rgba(255,255,255,.08)'; ctx.fill(); if (v != null && i < this.shot) text(ctx, num(this.arch ? v : v.toFixed(1)), x + 20, 77, { size: 13 }); }
    panel(ctx, W / 2 - 80, 12, 160, 40, '#0b1020', 12); text(ctx, this.training ? num(Math.ceil(this.trainT)) + 's' : t('arc.end') + ' ' + num(Math.min(this.end + 1, this.ends)) + '/' + num(this.ends), W / 2, 33, { size: 18 });
    if (this.arch) { // wind
      panel(ctx, W - 160, 70, 130, 66, '#0b1020', 12); text(ctx, t('arc.wind'), W - 95, 86, { size: 12, color: '#cde' });
      ctx.save(); ctx.translate(W - 95, 112); ctx.rotate(Math.atan2(this.wind.dy * 4, this.wind.dx)); ctx.strokeStyle = '#7cf'; ctx.lineWidth = 3; const L = 8 + this.wind.speed * 5; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L, 0); ctx.lineTo(L - 7, -6); ctx.moveTo(L, 0); ctx.lineTo(L - 7, 6); ctx.stroke(); ctx.restore(); text(ctx, num(this.wind.speed.toFixed(1)) + ' m/s', W - 95, 128, { size: 11 });
    }
    // breath + draw
    bar(ctx, W / 2 - 120, H - 36, 240, 11, this.breath, this.breath > 0.2 ? '#4aa3ff' : '#ff5a4a'); text(ctx, t('arc.breath'), W / 2, H - 50, { size: 12, color: '#cde' });
    bar(ctx, W / 2 - 120, H - 20, 240, 7, this.draw0, '#ffd23f');
    if (!this.auto) { stick(ctx, inp, 120, 420, 70); button(ctx, inp, 'a', 850, 430, 58, this.arch ? t('arc.drawBtn') : t('arc.holdBtn'), '#ff9a2e'); if (this.state === 'aim' && this.stT < 6 && this.shot === 0 && this.end === 0) text(ctx, t('arc.hint'), W / 2, H - 84, { size: 16, stroke: 'rgba(0,0,0,.6)' }); }
  }
}
