// Basketball 1-on-1 (side view). Timing-based jump shots (release at the jump peak), layups & dunks, crossover to beat the defender,
// blocks, steals, fouls with free throws, 2/3-point scoring, 24 s shot clock, take-back rule, shootout training mode.
import { clamp, lerp, TAU, makeRng, shade } from '../core/util.js';
import { personSide, resolveLook, text, rrect, shadow, crowd, vgrad, vignette, FONT } from '../core/draw.js';
import { W, H, stick, button, bar, panel, pill, Toasts, Countdown } from '../core/engine.js';
import { t, num } from '../core/i18n.js';
import { Sound, vibrate } from '../core/audio.js';

const PX = 62, FLOOR = 462, HOOPX = 14.0, RIMH = 3.05, ARC = HOOPX - 6.75, FT = HOOPX - 4.6;
const sx = (x) => x * PX + 30;
const AIB = [
  { react: 0.55, shoot: 0.38, def: 0.20, move: 0.70, cross: 0.1 }, { react: 0.42, shoot: 0.46, def: 0.30, move: 0.78, cross: 0.2 }, { react: 0.32, shoot: 0.55, def: 0.42, move: 0.86, cross: 0.3 },
  { react: 0.22, shoot: 0.65, def: 0.55, move: 0.94, cross: 0.4 }, { react: 0.14, shoot: 0.76, def: 0.70, move: 1.02, cross: 0.5 }, { react: 0.07, shoot: 0.86, def: 0.82, move: 1.10, cross: 0.6 },
];

class Hoop { /* placeholder to keep module structure obvious */ }

export class BasketMatch {
  constructor(cfg) {
    this.cfg = cfg; this.rng = makeRng(cfg.seed || 5); this.ai = AIB[clamp(cfg.diff | 0, 0, 5)]; this.training = !!cfg.training; this.auto = !!cfg.auto;
    this.target = (cfg.opts && cfg.opts.len) === 'std' ? 11 : 7;
    const mk = (id, look, name, attrs) => ({ id, look, name, attrs: attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 }, x: 0, vx: 0, y: 0, vy: 0, dir: 1, air: false, shot: null, block: 0, steal: 0, beaten: 0, cross: 0, crossCd: 0, think: 0, en: 1, sprint: false, stun: 0, rec: 0, hang: 0, dunk: 0 });
    this.p = [mk(0, resolveLook(cfg.me.look), cfg.me.name, cfg.me.attrs), mk(1, resolveLook(cfg.opp.look), cfg.opp.name, null)];
    this.score = [0, 0]; this.poss = 0; this.state = 'intro'; this.stT = 0; this.sc = 24; this.msg = ''; this.toasts = new Toasts(); this.cd = new Countdown(2.5);
    this.ball = { x: 7, y: 1, vx: 0, vy: 0, state: 'held', h: 0, owner: 0, trail: [] }; this.shotInfo = null; this.done = false; this.result = null; this.endDelay = 1.5;
    this.st = { fgm: [0, 0], fga: [0, 0], tpm: [0, 0], stl: [0, 0], blk: [0, 0], dunk: [0, 0], fouls: [0, 0] }; this.ft = null; this.seedLook = (cfg.seed || 1) & 0xff; this.time = 0; this.shake = 0; this.net = 0; this.camX = 0;
    this.trainT = 60; this.spot = 0; this.spots = [12.2, FT, 8.6, ARC - 0.15, ARC - 1.2]; this.tp = 0;
    this.resetPlay(0);
  }
  resetPlay(poss) {
    const p0 = this.p[0], p1 = this.p[1]; this.poss = poss; const off = this.p[poss], def = this.p[1 - poss];
    if (this.training) { p0.x = this.spots[this.spot % this.spots.length]; p1.x = -9; this.poss = 0; } else { off.x = 6.4; def.x = 7.9; }
    [p0, p1].forEach((p) => { p.vx = 0; p.air = false; p.y = 0; p.vy = 0; p.shot = null; p.block = 0; p.steal = 0; p.beaten = 0; p.stun = 0; p.dunk = 0; p.rec = 0; p.hang = 0; p.cross = 0; });
    this.ball.state = 'held'; this.ball.owner = this.poss; this.sc = 24; this.state = this.state === 'intro' ? 'intro' : 'check'; this.stT = 0; this.shotInfo = null; this.ft = null;
    if (this.training) this.state = 'play';
  }
  say(s, c, z) { this.toasts.add(s, c, 1.1, z || 34); }
  isOff(p) { return this.poss === p.id; }
  // ---------------------------------------------------------------- shooting
  startShot(p) {
    if (p.air || p.shot || p.stun > 0 || this.state !== 'play' || this.ball.state !== 'held' || this.ball.owner !== p.id) return;
    const dist = HOOPX - p.x, near = dist < 2.1;
    p.air = true; p.vy = near ? 5.4 : 5.0; p.y = 0.001;
    p.shot = { g: 0, near, dunk: near && (p.sprint || Math.abs(p.vx) > 3.4) && (p.attrs.power > 0.55 || p.id === 1) && dist < 1.6, rel: false, x0: p.x };
    p.vx *= near ? 0.9 : 0.15;
    Sound.sfx('swish');
  }
  release(p, q) {
    const s = p.shot; if (!s || s.rel) return; s.rel = true; const b = this.ball, d = HOOPX - p.x;
    const def = this.p[1 - p.id]; const dd = Math.abs(def.x - p.x), hoopSide = def.x > p.x - 0.3 && !this.training;
    let contest = (hoopSide ? clamp(1 - dd / 2.2, 0, 1) : 0) * 0.32 + (def.block > 0 ? 0.18 : 0);
    let qq = clamp(q - contest, 0.02, 1);
    const three = (HOOPX - p.x) > 6.75 && !s.near;
    this.shotInfo = { by: p.id, three, q: qq, t: 0, rel: false, x0: p.x, y0: 2.1 + p.y, dunk: s.dunk, layup: s.near && !s.dunk, free: !!this.ft };
    b.state = 'shot'; b.t = 0; b.x = p.x; b.y = 2.1 + p.y; b.owner = -1;
    this.st.fga[p.id]++;
    // outcome
    const acc = p.id === 0 && !this.auto ? 1.4 - p.attrs.accuracy : 1.1 - this.ai.shoot * 0.5;
    const sigma = ((1 - qq) * 0.62 + 0.05 + d * 0.012) * acc * (s.near ? 0.55 : 1);
    let off = this.rng.gauss() * sigma;
    if (s.dunk) off = 0; // dunks always finish unless blocked
    const si = this.shotInfo; si.off = off; si.make = Math.abs(off) < 0.11 || s.dunk ? true : Math.abs(off) < 0.26 ? this.rng() < 0.55 : false; si.rim = Math.abs(off) >= 0.11 && Math.abs(off) < 0.26; si.air = Math.abs(off) > 0.7;
    si.T = s.dunk ? 0.25 : clamp(0.62 + d * 0.045, 0.7, 1.3);
    if (s.dunk) { b.state = 'dunk'; }
  }
  tryBlock(shooter) {
    const def = this.p[1 - shooter.id], si = this.shotInfo; if (!si || si.blocked || si.t > 0.35) return;
    if (def.block > 0 && Math.abs(def.x - shooter.x) < 1.9 && def.y > 0.2 && (def.x > shooter.x - 0.4 || this.training)) {
      if (this.rng() < (si.dunk ? 0.25 : 0.7) * (def.id === 1 ? this.ai.def + 0.2 : 0.9)) { si.blocked = true; this.ball.state = 'loose'; this.ball.vx = (this.rng() < 0.5 ? -1 : 1) * this.rng.range(2, 5); this.ball.vy = this.rng.range(1, 3); this.ball.h = 0; this.st.blk[def.id]++; this.say(t('bb.block'), '#ffd23f', 44); Sound.sfx('smash'); this.shake = 0.15; si.done = true; this.poss = this.poss; }
    }
  }
  scoreShot(si) {
    const by = si.by, pts = si.free ? 1 : (si.three ? 3 : 2);
    this.score[by] += pts; this.st.fgm[by]++; if (si.three) this.st.tpm[by]++; if (si.dunk) this.st.dunk[by]++;
    this.net = 0.6; this.shake = si.dunk ? 0.25 : 0.05;
    Sound.sfx(si.dunk ? 'rim' : (si.rim ? 'rim' : 'swish')); Sound.sfx('net'); if (by === 0) { Sound.sfx('clap'); vibrate(30, this.cfg.vibrate); } else Sound.sfx('groan');
    this.say(si.dunk ? t('bb.dunk') : si.free ? '+1' : si.three ? t('bb.three') : '+2', by === 0 ? '#7CFF8A' : '#ff8c7a', si.dunk ? 50 : 40);
  }
  afterShot(made, by) {
    if (this.ft) { this.ft.n--; if (made) this.ft.made++; if (this.ft.n > 0) { this.state = 'ft'; this.stT = 0; this.ball.state = 'held'; this.ball.owner = this.ft.by; this.p[this.ft.by].think = 0.7; this.p[this.ft.by].shot = null; this.p[this.ft.by].air = false; this.p[this.ft.by].y = 0; this.shotInfo = null; return; } const by2 = this.ft.by, last = made; this.ft = null; if (this.checkEnd()) return; if (last) { this.resetPlay(1 - by2); } else { this.resetPlay(1 - by2); } return; }
    if (this.checkEnd()) return;
    if (this.training) { this.spot++; this.state = 'train-wait'; this.stT = 0; return; }
    if (made) this.resetPlay(1 - by); else { this.state = 'rebound'; this.stT = 0; }
  }
  checkEnd() {
    if (this.training) return false;
    const a = this.score[0], b = this.score[1], T = this.target;
    if ((a >= T || b >= T) && Math.abs(a - b) >= 1) { this.finish(a > b ? 0 : 1); return true; }
    return false;
  }
  finish(w) {
    if (this.done) return; this.done = true; const me = w === 0, s = this.st;
    this.result = { won: me, place: me ? 1 : 2, n: 2, score: [this.score[0], this.score[1]], line: '', rows: [['stat.points', num(this.score[0]) + ' - ' + num(this.score[1])], ['stat.fg', num(s.fgm[0]) + '/' + num(s.fga[0])], ['stat.threes', num(s.tpm[0])], ['stat.steals', num(s.stl[0])], ['stat.blocks', num(s.blk[0])], ['stat.dunks', num(s.dunk[0])]], perf: clamp(this.score[0] / Math.max(1, this.score[0] + this.score[1]), 0, 1), record: null };
    if (this.training) { this.result.won = this.score[0] >= 18; this.result.place = this.result.won ? 1 : 2; this.result.training = true; this.result.record = { key: 'basketball.shootout', value: this.score[0], better: 'max', unit: '' }; this.result.rows = [['stat.points', num(this.score[0])], ['stat.fg', num(s.fgm[0]) + '/' + num(s.fga[0])], ['stat.threes', num(s.tpm[0])]]; }
    this.say(me ? t('hud.victory') : t('hud.defeat'), me ? '#ffd23f' : '#ff8c7a', 56); Sound.sfx(me ? 'win' : 'lose'); Sound.sfx('buzzer'); this.state = 'over';
  }
  foul(def, off) {
    this.st.fouls[def.id]++; this.say(t('bb.foul'), '#ffb347', 42); Sound.sfx('whistle');
    this.ft = { by: off.id, n: 2, made: 0 }; this.state = 'ft-intro'; this.stT = 0; off.x = FT; def.x = FT - 1.6; this.ball.state = 'held'; this.ball.owner = off.id; this.poss = off.id; this.p.forEach((p) => { p.air = false; p.y = 0; p.shot = null; p.steal = 0; p.block = 0; });
  }

  // ---------------------------------------------------------------- AI + input
  humanControl(p, dt, inp) {
    const ax = inp.axis(); p.sprint = inp.down('c') && p.en > 0.05; const def = this.p[1 - p.id];
    let sp = (this.isOff(p) ? 3.9 : 3.7) * (0.85 + 0.3 * p.attrs.speed) * (p.sprint ? 1.35 : 1) * (0.8 + 0.2 * p.en);
    if (p.air || p.stun > 0 || p.rec > 0) sp *= p.shot && !p.shot.rel ? 0.1 : 0.4;
    if (p.beaten > 0) sp *= 0.25;
    p.vx = lerp(p.vx, ax.x * sp, Math.min(1, dt * 9)); void def;
    if (this.state !== 'play' && this.state !== 'ft') return;
    if (this.state === 'ft') { if (this.ft && this.ft.by !== p.id) return; if (!p.shot && !p.air && this.ball.state === 'held' && inp.pressed('a')) this.startFT(p); if (p.shot && !p.shot.rel && inp.released('a')) this.release(p, this.gaugeQ(p)); return; }
    if (this.isOff(p)) {
      if (inp.pressed('a')) this.startShot(p);
      if (p.shot && !p.shot.rel && (inp.released('a') || p.shot.g >= 1)) this.release(p, this.gaugeQ(p));
      if (inp.pressed('b')) this.doCross(p);
    } else {
      if (inp.pressed('a') && !p.air && p.block <= 0) { p.air = true; p.vy = 5.2; p.block = 0.55; p.vx *= 0.4; Sound.sfx('swish'); }
      if (inp.pressed('b')) this.doSteal(p);
    }
  }
  gaugeQ(p) { const g = p.shot.g; return clamp(1 - Math.abs(g - (p.shot.near ? 0.62 : 0.5)) / 0.48, 0, 1) * (p.shot.dunk ? 1.4 : 1) + (p.shot.near ? 0.22 : 0) - 0.02; }
  startFT(p) { p.air = true; p.vy = 3.2; p.y = 0.001; p.shot = { g: 0, near: false, dunk: false, rel: false, x0: p.x }; p.vx = 0; }
  doCross(p) {
    if (p.crossCd > 0 || p.air || this.ball.state !== 'held' || this.ball.owner !== p.id) return; const def = this.p[1 - p.id];
    p.cross = 0.45; p.crossCd = 1.1; p.en = Math.max(0, p.en - 0.12); Sound.sfx('skate');
    const dd = Math.abs(def.x - p.x); if (dd < 1.9) { const win = def.id === 1 ? 0.78 - this.ai.def * 0.55 : 0.55; if (this.rng() < win || (def.stun > 0)) { def.beaten = 0.85; this.say(t('bb.beaten'), '#7cf', 30); } else { def.rec = 0; } }
  }
  doSteal(p) {
    if (p.steal > 0 || p.rec > 0 || p.air) return; p.steal = 0.3; const off = this.p[1 - p.id];
    const dd = Math.abs(off.x - p.x);
    p.vx *= 0.5; Sound.sfx('swish');
    if (this.ball.state === 'held' && this.ball.owner === off.id && !off.air && dd < 1.15) {
      const prob = (p.id === 1 ? 0.12 + this.ai.def * 0.22 : 0.32 + 0.15 * p.attrs.speed) * (off.cross > 0 ? 0.3 : 1) * (off.sprint ? 0.7 : 1);
      if (this.rng() < prob) { this.ball.owner = p.id; this.poss = p.id; this.st.stl[p.id]++; this.say(t('bb.steal'), '#ffd23f', 40); Sound.sfx('clap'); this.sc = 24; off.stun = 0.4; this.sepAfterSteal(); }
      else { p.rec = 0.55; if (dd < 0.85 && this.rng() < 0.2) this.foul(p, off); }
    } else p.rec = 0.35;
  }
  sepAfterSteal() { const o = this.p[this.poss], d = this.p[1 - this.poss]; if (Math.abs(o.x - d.x) < 0.8) { d.x = o.x + (o.x < HOOPX - 3 ? 1 : -1) * 0.9; } }
  aiControl(p, dt) {
    const ai = this.ai, r = this.rng, b = this.ball, o = this.p[1 - p.id]; p.think -= dt; p.sprint = false;
    let tx = p.x, sp = 3.8 * ai.move * (p.id === 0 ? 1.15 : 1);
    if (this.state === 'ft') { if (this.ft && this.ft.by !== p.id) { p.vx = 0; return; } if (!p.shot && p.think <= 0 && !p.air && b.state === 'held') { this.startFT(p); } if (p.shot && !p.shot.rel && p.shot.g >= 0.5 + r.range(-0.05, 0.05) * (1 - ai.shoot)) this.release(p, clamp(0.55 + ai.shoot * 0.35 + r.range(-0.12, 0.12), 0, 1)); p.vx = 0; return; }
    if (this.state !== 'play') { p.vx = 0; return; }
    if (this.isOff(p)) {
      if (b.state === 'held' && b.owner === p.id) {
        const toHoop = HOOPX - p.x, oD = Math.abs(o.x - p.x), open = !(o.x > p.x && oD < 1.6);
        tx = HOOPX - 1.0; p.sprint = toHoop > 5 && open;
        if (p.think <= 0 && !p.air) {
          p.think = 0.25 + ai.react * 0.8 * r();
          if (toHoop < 1.7 && r() < 0.8) this.startShot(p);
          else if (toHoop < 7.9 && open && toHoop > 2.2 && r() < 0.22 + ai.shoot * 0.35) this.startShot(p);
          else if (!open && p.crossCd <= 0 && r() < 0.3 + ai.cross) this.doCross(p);
          else if (toHoop < 5 && r() < 0.18) this.startShot(p);
        }
        if (p.shot && !p.shot.rel) { const ideal = p.shot.near ? 0.62 : 0.5; if (p.shot.g >= ideal + (1 - ai.shoot) * 0.22 * (r() - 0.4)) this.release(p, clamp(1 - (1 - ai.shoot) * 0.9 * r() - 0.04, 0.1, 1)); }
        if (this.sc < 4.5 && !p.air) this.startShot(p);
      } else if (b.state === 'loose') tx = b.x;
    } else { // defense
      const h = o; tx = clamp(h.x + (h.x < HOOPX - 2 ? 1.15 : 0.7), h.x + 0.55, HOOPX - 0.8);
      if (b.state === 'loose') tx = b.x;
      const dd = Math.abs(h.x - p.x);
      if (h.shot && !h.shot.rel && dd < 2.0 && !p.air && p.think <= 0 && r() < ai.def * 0.95) { p.air = true; p.vy = 5.0 + 0.4 * ai.def; p.block = 0.6; p.think = 0.8; }
      else if (dd < 1.2 && p.think <= 0 && !h.air && b.state === 'held') { p.think = 0.45; if (r() < ai.def * 0.3) this.doSteal(p); }
      sp *= 0.95;
    }
    if (p.beaten > 0) sp *= 0.25; if (p.air || p.rec > 0 || p.stun > 0) sp *= p.shot && !p.shot.rel ? 0.1 : 0.4;
    if (p.sprint) sp *= 1.3; const dx = tx - p.x; p.vx = lerp(p.vx, clamp(dx * 3, -1, 1) * sp, Math.min(1, dt * 8)); if (Math.abs(dx) < 0.1) p.vx *= 0.7;
  }
  trainFeed(dt) {
    this.trainT -= dt; if (this.trainT <= 0) { this.finish(0); return; }
    if (this.state === 'train-wait' && this.stT > 0.6) { this.resetPlay(0); this.state = 'play'; this.sc = 24; }
  }

  // ---------------------------------------------------------------- update
  update(dt, inp) {
    this.toasts.update(dt); this.shake = Math.max(0, this.shake - dt); this.net = Math.max(0, this.net - dt);
    if (this.cd.active) { this.cd.update(dt, (n) => Sound.sfx(n > 0 ? 'beep' : 'whistle')); if (!this.cd.active) { this.state = this.training ? 'play' : 'check'; this.stT = 0; if (!this.training) this.say(t('bb.check'), '#ffd23f', 36); } return; }
    if (this.state === 'over') return; this.time += dt; this.stT += dt;
    const p0 = this.p[0], p1 = this.p[1], b = this.ball;
    if (this.state === 'check') { if (this.stT > 0.9) { this.state = 'play'; this.sc = 24; } }
    if (this.state === 'ft-intro') { if (this.stT > 1.2) { this.state = 'ft'; this.stT = 0; p0.think = p1.think = 0.8; } }
    if (this.state === 'ft') { /* human releases manually */ }
    if (this.training) this.trainFeed(dt);
    if (this.state === 'play' && !this.training) { this.sc -= dt; if (this.sc <= 0 && b.state === 'held') { this.say(t('bb.violation'), '#ffb347', 36); Sound.sfx('buzzer'); this.resetPlay(1 - this.poss); return; } }
    // controls
    if (this.auto) this.aiControl(p0, dt); else this.humanControl(p0, dt, inp);
    if (!this.training) this.aiControl(p1, dt); else { p1.vx = 0; }
    // physics per player
    this.p.forEach((p) => {
      p.cross = Math.max(0, p.cross - dt); p.crossCd = Math.max(0, p.crossCd - dt); p.steal = Math.max(0, p.steal - dt); p.beaten = Math.max(0, p.beaten - dt); p.stun = Math.max(0, p.stun - dt); p.rec = Math.max(0, p.rec - dt); p.block = Math.max(0, p.block - dt);
      p.en = clamp(p.en + (p.sprint ? -0.2 * (1.2 - p.attrs.stamina) : 0.08) * dt, 0, 1);
      p.x += p.vx * dt; p.x = clamp(p.x, 0.5, HOOPX - 0.45);
      if (p.air) { p.vy -= 16 * dt; p.y += p.vy * dt; if (p.shot && !p.shot.rel) { p.shot.g = clamp(p.shot.g + dt / 0.62, 0, 1.2); if (p.shot.dunk && p.y > 0.55) this.release(p, 1.2); if (p.shot.dunk) { p.x += (HOOPX - 0.5 - p.x) * dt * 4; } } if (p.y <= 0 && p.vy < 0) { p.y = 0; p.air = false; p.vy = 0; if (p.shot && !p.shot.rel) { this.release(p, this.gaugeQ(p) * 0.5); } p.shot = null; if (this.state === 'ft') { /* wait */ } Sound.sfx('land'); } }
      if (p.dir === undefined) p.dir = 1;
    });
    // face
    p0.dir = this.isOff(p0) ? 1 : (p1.x >= p0.x ? 1 : -1); p1.dir = this.isOff(p1) ? 1 : (p0.x >= p1.x ? 1 : -1);
    if (this.state === 'play' || this.state === 'rebound') this.separate(dt);
    if (this.state === 'rebound') { this.updateLoose(dt); if (this.stT > 4) this.resetPlay(this.rng() < 0.5 ? 0 : 1); }
    // ball
    this.updateBall(dt);
    this.camX = 0;
    Sound.crowd(this.state === 'play' ? 0.3 : 0.2);
  }
  separate(dt) {
    const a = this.p[0], c = this.p[1]; const off = this.p[this.poss], def = this.p[1 - this.poss];
    const pass = off.cross > 0 || def.beaten > 0 || off.air || def.air || this.training;
    if (!pass && Math.abs(a.x - c.x) < 0.55) { const m = (a.x + c.x) / 2; if (off.x < def.x) { off.x = Math.min(off.x, def.x - 0.55); } else { off.x = Math.max(off.x, def.x + 0.55); } void m; }
    // defender can't push offense backwards forever: soft push
    void dt;
  }
  updateLoose(dt) {
    const b = this.ball; if (b.state !== 'loose') return;
    b.x += b.vx * dt; b.vy -= 14 * dt; b.y += b.vy * dt; if (b.y < 0.12) { b.y = 0.12; b.vy = Math.abs(b.vy) * 0.55; if (b.vy < 0.6) b.vy = 0; b.vx *= 0.8; Sound.sfx('bounce'); } b.x = clamp(b.x, 0.5, HOOPX - 0.3);
    const near = this.p.filter((p) => Math.abs(p.x - b.x) < 1.0 && b.y < 2.4);
    if (near.length && b.vy < 4) { near.sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x)); const w = near[0]; b.state = 'held'; b.owner = w.id; this.say(t('bb.rebound'), '#fff', 30); Sound.sfx('thud'); this.resetPlayAfterReb(w.id); }
  }
  resetPlayAfterReb(w) { this.resetPlay(w); }
  updateBall(dt) {
    const b = this.ball, si = this.shotInfo;
    if (b.state === 'held') {
      const o = this.p[b.owner]; if (!o) return; const bounce = o.air ? 0 : Math.abs(Math.sin(this.time * 7 + o.id)) * 0.85;
      b.x = o.x + o.dir * 0.38; b.y = o.air ? 1.5 + o.y + (o.shot && !o.shot.rel ? 0.7 * o.shot.g : 0) : 0.18 + bounce; this.poss = o.id; b.trail.length = 0; return;
    }
    if (b.state === 'dunk' && si) { si.t += dt; const k = clamp(si.t / si.T, 0, 1); b.x = lerp(si.x0, HOOPX - 0.25, k); b.y = lerp(si.y0, RIMH + 0.1, k); if (k >= 1) { si.done = true; this.scoreShot(si); b.state = 'net'; b.t = 0; b.vy = -2; this.after = { made: true, by: si.by }; } return; }
    if (b.state === 'shot' && si) {
      si.t += dt; const T = si.T, k = clamp(si.t / T, 0, 1), tx = HOOPX - 0.2 + si.off * 0.6, ty = RIMH;
      const x0 = si.x0, y0 = si.y0, apex = Math.max(y0, ty) + 0.9 + (tx - x0) * 0.07;
      b.x = lerp(x0, tx, k); const h = (1 - k) * y0 + k * ty + 4 * (apex - (y0 + ty) / 2) * k * (1 - k); b.y = h;
      b.trail.push([b.x, b.y]); if (b.trail.length > 10) b.trail.shift();
      if (!si.blockChecked) { this.tryBlock(this.p[si.by]); if (si.t > 0.38) si.blockChecked = true; }
      if (si.blocked) return;
      if (k >= 1) {
        if (si.make) { this.scoreShot(si); b.state = 'net'; b.t = 0; b.vy = -1; b.x = HOOPX - 0.2; b.y = RIMH; this.after = { made: true, by: si.by }; }
        else { // miss: rim / backboard bounce
          Sound.sfx(si.air ? 'thud' : 'rim'); b.state = 'loose'; b.x = HOOPX - 0.2 + si.off * 0.3; b.y = RIMH + 0.1; b.vx = -(si.air ? 1.5 : this.rng.range(1.2, 4.5)); b.vy = this.rng.range(2.5, 5); this.st.blkw = 0; this.after = { made: false, by: si.by };
          this.afterShot(false, si.by); if (this.state === 'rebound') { /* loose play */ }
        }
      }
      return;
    }
    if (b.state === 'net') { b.t += dt; b.y -= 4 * dt * (1 + b.t); b.x = HOOPX - 0.2; if (b.y < 0.2 || b.t > 0.5) { b.state = 'dead'; b.y = 0.2; setTimeout; this.afterShot(true, this.after.by); } return; }
    if (b.state === 'loose' && this.state !== 'rebound') { this.updateLoose(dt); }
    if (b.state === 'dead') { /* waiting for reset */ }
  }

  // ---------------------------------------------------------------- drawing
  poseFor(p, t0) {
    const run = Math.min(1, Math.abs(p.vx) / 3.2), ph = t0 * 11 + p.id * 2, w = Math.sin(ph) * run;
    const P = { lean: 0.12 + run * 0.12, legL: [-0.2 + w * 0.7, 0.4 + Math.max(0, -w) * 0.8], legR: [0.2 - w * 0.7, 0.4 + Math.max(0, w) * 0.8], armL: [0.3, 0.6], armR: [0.5, 0.9] };
    const off = this.isOff(p) && (this.ball.state === 'held' && this.ball.owner === p.id);
    if (off && !p.air) { const bb = Math.abs(Math.sin(this.time * 7 + p.id)); P.armR = [0.5 + bb * 0.3, 0.2 + bb * 0.3]; P.armL = [0.2, 0.7]; if (p.cross > 0) { P.lean = 0.35; P.armR = [1.0, 0.3]; } }
    else if (!this.isOff(p) && !p.air) { const sw = Math.sin(t0 * 6); P.armL = [1.2 + sw * 0.3, 0.2]; P.armR = [1.3 - sw * 0.3, 0.2]; P.lean = 0.2; P.legL = [-0.4 + w * 0.5, 0.6]; P.legR = [0.4 - w * 0.5, 0.6]; if (p.steal > 0) { P.armR = [1.55, 0.0]; P.lean = 0.45; } }
    if (p.air) {
      if (p.shot && !p.shot.rel) { const g = p.shot.g; P.armR = [lerp(1.2, 2.9, clamp(g * 1.2, 0, 1)), 0.1]; P.armL = [lerp(1.0, 2.7, clamp(g * 1.2, 0, 1)), 0.1]; P.legL = [-0.1, 0.5]; P.legR = [0.25, 0.7]; P.lean = 0.05; if (p.shot.dunk) { P.armR = [2.3, 0.2]; P.armL = [2.1, 0.2]; P.legL = [-0.4, 0.8]; P.legR = [0.4, 0.5]; } }
      else if (p.shot && p.shot.rel) { P.armR = [2.7, -0.4]; P.armL = [2.5, 0.2]; P.legL = [-0.1, 0.4]; P.legR = [0.2, 0.5]; }
      else if (p.block > 0) { P.armR = [3.0, 0.0]; P.armL = [2.9, 0.0]; P.legL = [-0.15, 0.3]; P.legR = [0.15, 0.4]; P.lean = -0.05; }
      else { P.legL = [-0.2, 0.5]; P.legR = [0.25, 0.7]; }
    }
    if (p.rec > 0) { P.lean = 0.4; }
    if (p.beaten > 0) { P.lean = -0.2; P.legL = [-0.4, 0.2]; P.legR = [0.5, 0.2]; }
    return P;
  }
  drawCourt(ctx, t0) {
    vgrad(ctx, 0, 0, W, 300, '#0d1328', '#1d2748');
    crowd(ctx, 0, 24, W, 180, { rows: 6, seed: this.seedLook + 31, t: t0, excite: this.net > 0 ? 1 : 0.15, dark: 0.45 });
    // banners
    const names = ['WSC', 'H&H', 'WORLD SPORTS', 'PERSIAN LEAGUE'], cols = ['#12306a', '#0b5a4a', '#6a1a2a', '#3a2a7a'];
    for (let i = 0; i < 8; i++) { ctx.fillStyle = cols[i % 4]; ctx.fillRect(i * 120, 206, 121, 26); text(ctx, names[i % 4], i * 120 + 60, 219, { size: 14, weight: '900', color: 'rgba(255,255,255,.85)' }); }
    ctx.fillStyle = '#15192e'; ctx.fillRect(0, 232, W, 40);
    // wall + floor
    vgrad(ctx, 0, 272, W, FLOOR - 272, '#23294a', '#1a2038');
    const g = ctx.createLinearGradient(0, FLOOR - 6, 0, H); g.addColorStop(0, '#c98f4e'); g.addColorStop(1, '#7a4a22'); ctx.fillStyle = g; ctx.fillRect(0, FLOOR - 6, W, H);
    for (let i = 0; i < 28; i++) { ctx.fillStyle = 'rgba(0,0,0,' + (i % 2 ? 0.06 : 0.02) + ')'; ctx.fillRect(i * 36, FLOOR - 6, 18, H); }
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(0, FLOOR - 6, W, 3);
    // court lines (arc & free-throw) across the floor depth
    [[ARC, '3PT'], [FT, 'FT'], [HOOPX - 1.8, '']].forEach((l) => { const x = sx(l[0]); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, FLOOR + 1); ctx.lineTo(x - 10, FLOOR + 52); ctx.stroke(); if (l[1]) text(ctx, l[1], x - 5, FLOOR + 64, { size: 12, color: 'rgba(255,255,255,.4)' }); });
    ctx.fillStyle = 'rgba(190,40,60,.35)'; ctx.fillRect(sx(HOOPX - 4.9), FLOOR + 6, 4.9 * PX, 45);
    // hoop
    const hx = sx(HOOPX), hy = FLOOR - RIMH * PX;
    ctx.fillStyle = '#39405a'; ctx.fillRect(hx + 38, hy - 150, 12, 150 + (FLOOR - hy) - 0 + 10);
    ctx.fillStyle = '#f2f4fa'; ctx.fillRect(hx + 6, hy - 70, 8, 90); ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(hx - 2, hy - 74, 22, 98); ctx.strokeStyle = '#c33'; ctx.lineWidth = 2; ctx.strokeRect(hx + 4, hy - 30, 12, 26);
    ctx.fillStyle = '#7b8199'; ctx.fillRect(hx + 12, hy - 150, 30, 8);
    ctx.strokeStyle = '#ff6b2a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(hx - 14, hy); ctx.lineTo(hx + 8, hy); ctx.stroke();
    const sw = this.net > 0 ? Math.sin(this.net * 30) * 3 : 0; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.2; for (let i = 0; i < 6; i++) { const nx = hx - 14 + i * 4.4; ctx.beginPath(); ctx.moveTo(nx, hy); ctx.lineTo(hx - 9 + (i - 2.5) * 1.2 + sw, hy + 26); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(hx - 12, hy + 10); ctx.lineTo(hx + 4, hy + 10); ctx.stroke();
  }
  drawPlayers(ctx, t0) {
    const order = this.p.slice().sort((a, b) => a.x - b.x);
    order.forEach((p) => {
      const x = sx(p.x), y = FLOOR + (p.id === 0 ? 14 : 4) - p.y * PX, s = 0.74;
      shadow(ctx, x, FLOOR + (p.id === 0 ? 20 : 10), 34, 8, clamp(0.35 - p.y * 0.1, 0.1, 0.35));
      ctx.save(); const pose = this.poseFor(p, t0); if (p.beaten > 0) { ctx.translate(x, y); ctx.rotate(-0.06); ctx.translate(-x, -y); }
      personSide(ctx, { x, y, s, dir: p.dir, look: p.look, pose }); ctx.restore();
      if (p.id === 0) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, y - 150); ctx.lineTo(x - 7, y - 164); ctx.lineTo(x + 7, y - 164); ctx.closePath(); ctx.fill(); }
    });
  }
  drawBall(ctx) {
    const b = this.ball; if (b.state === 'dead') return;
    for (let i = 1; i < b.trail.length; i++) { ctx.strokeStyle = 'rgba(255,170,70,' + i / b.trail.length * 0.3 + ')'; ctx.lineWidth = 5 * i / b.trail.length; ctx.beginPath(); ctx.moveTo(sx(b.trail[i - 1][0]), FLOOR - b.trail[i - 1][1] * PX); ctx.lineTo(sx(b.trail[i][0]), FLOOR - b.trail[i][1] * PX); ctx.stroke(); }
    const x = sx(b.x), y = FLOOR - b.y * PX + (b.state === 'held' ? 8 : 0), r = 10;
    const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, r); g.addColorStop(0, '#ffb15a'); g.addColorStop(1, '#c4561a'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.strokeStyle = '#3a1a08'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
    shadow(ctx, x, FLOOR + 14, 8, 3, 0.25);
  }
  drawHUD(ctx, inp) {
    panel(ctx, W / 2 - 150, 8, 300, 58, '#0b1020', 12);
    text(ctx, num(this.score[0]), W / 2 - 100, 34, { size: 36, color: '#ff9a2e' }); text(ctx, num(this.score[1]), W / 2 + 100, 34, { size: 36, color: '#4aa3ff' });
    text(ctx, this.training ? num(Math.ceil(this.trainT)) + 's' : t('bb.to') + ' ' + num(this.target), W / 2, 26, { size: 18, color: '#ffd23f' });
    text(ctx, this.p[0].name + '  ·  ' + this.p[1].name, W / 2, 52, { size: 11, color: '#cde' });
    if (!this.training) { pill(ctx, W / 2 - 34, 72, 68, 24, '#0b1020'); text(ctx, num(Math.max(0, Math.ceil(this.sc))), W / 2, 84, { size: 16, color: this.sc < 6 ? '#ff6a5a' : '#fff' }); }
    // shot meter
    const p0 = this.p[0];
    [p0, this.p[1]].forEach((p) => { if (p.shot && !p.shot.rel && (p.id === 0 || false)) { const x = sx(p.x), y = FLOOR - 190 - p.y * PX; ctx.save(); ctx.translate(x, y); rrect(ctx, -34, 0, 68, 11, 5); ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fill(); const ideal = p.shot.near ? 0.62 : 0.5; ctx.fillStyle = '#3fdc6a'; ctx.fillRect(-34 + 68 * (ideal - 0.08), 1, 68 * 0.16, 9); ctx.fillStyle = '#fff'; ctx.fillRect(-34 + 68 * clamp(p.shot.g, 0, 1) - 2, -2, 4, 15); ctx.restore(); } });
    if (!this.auto) {
      stick(ctx, inp, 120, 420, 74);
      const off = this.isOff(p0) || this.state === 'ft';
      button(ctx, inp, 'a', 862, 440, 48, this.state === 'ft' ? t('bb.shoot') : off ? t('bb.shoot') : t('bb.blockBtn'), '#ff9a2e');
      if (this.state !== 'ft') { button(ctx, inp, 'b', 756, 420, 40, off ? t('bb.cross') : t('bb.stealBtn'), '#2aa7ff'); button(ctx, inp, 'c', 868, 334, 38, t('bb.sprint'), '#2ecf7a'); bar(ctx, 830, 288, 76, 7, p0.en, '#7CFF8A'); }
    }
  }
  draw(ctx, inp, t0) {
    ctx.save(); if (this.shake > 0) ctx.translate((Math.random() - 0.5) * this.shake * 30, (Math.random() - 0.5) * this.shake * 30);
    this.drawCourt(ctx, t0); this.drawPlayers(ctx, t0); this.drawBall(ctx); ctx.restore();
    vignette(ctx, W, H, 0.35); this.drawHUD(ctx, inp); this.toasts.draw(ctx, 150); this.cd.draw(ctx, 200);
    if (this.state === 'ft-intro' || this.state === 'ft') text(ctx, t('bb.freeThrow') + ' ' + num(this.ft ? 3 - this.ft.n : 0) + '/2', W / 2, 120, { size: 20, color: '#ffd23f', stroke: 'rgba(0,0,0,.6)' });
  }
}
