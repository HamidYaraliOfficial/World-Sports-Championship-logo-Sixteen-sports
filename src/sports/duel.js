// Duel engine (side view, two fighters): Boxing and Fencing.
// Boxing: jab/cross/hook/uppercut/body punches, block, duck, dodge, stamina, counter hits, knockdown counts, round scoring by 3 judges.
// Fencing: advance/retreat, lunge, thrust, parry+riposte, stop-hit, right-of-way (priority), electronic touch lights.
import { clamp, lerp, TAU, makeRng, shade } from '../core/util.js';
import { personSide, resolveLook, text, rrect, shadow, crowd, vgrad, vignette, FONT } from '../core/draw.js';
import { W, H, stick, button, bar, pill, panel, Toasts, Countdown } from '../core/engine.js';
import { t, num } from '../core/i18n.js';
import { Sound, vibrate } from '../core/audio.js';

const PX = 150; // pixels per metre
const AIB = [
  { react: 0.10, rate: 1.7, acc: 0.30 }, { react: 0.20, rate: 1.3, acc: 0.42 }, { react: 0.34, rate: 1.0, acc: 0.55 },
  { react: 0.50, rate: 0.75, acc: 0.68 }, { react: 0.66, rate: 0.55, acc: 0.80 }, { react: 0.82, rate: 0.40, acc: 0.92 },
];
const BOX = {
  jab: { key: 'a', su: 0.07, act: 0.08, rec: 0.13, dmg: 3.2, st: 3, rng: 1.05, stag: 0.12, arm: 'R', pose: [1.5, 0.0], lean: 0.1 },
  cross: { key: 'b', su: 0.13, act: 0.08, rec: 0.22, dmg: 6.5, st: 6, rng: 1.12, stag: 0.2, arm: 'L', pose: [1.5, 0.05], lean: 0.3 },
  hook: { key: 'c', su: 0.17, act: 0.09, rec: 0.26, dmg: 8, st: 8, rng: 0.95, stag: 0.28, arm: 'R', pose: [1.25, 1.2], lean: 0.25, bypass: 0.5 },
  upper: { key: 'd', su: 0.19, act: 0.08, rec: 0.28, dmg: 9, st: 9, rng: 0.8, stag: 0.32, arm: 'L', pose: [0.8, 2.3], lean: 0.15, low: true },
};
const FENCE = {
  lunge: { key: 'a', su: 0.14, act: 0.10, rec: 0.5, rng: 1.9, adv: 1.1, lean: 0.55 },
  thrust: { key: 'b', su: 0.07, act: 0.07, rec: 0.22, rng: 1.25, adv: 0.25, lean: 0.25 },
  stop: { key: 'd', su: 0.05, act: 0.08, rec: 0.4, rng: 1.4, adv: 0.15, lean: 0.2, counter: true },
};

class Fighter {
  constructor(id, look, name, attrs) {
    this.id = id; this.look = look; this.name = name; this.attrs = attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 };
    this.x = 0; this.vx = 0; this.hp = 100; this.st = 100; this.act = null; this.block = false; this.duck = false; this.dodge = 0; this.dodgeCd = 0; this.stun = 0; this.down = null;
    this.combo = 0; this.comboT = 0; this.flash = 0; this.parry = 0; this.riposte = 0; this.inv = 0; this.kds = 0; this.recoil = 0; this.t = 0;
    this.stats = { thrown: 0, landed: 0, dmg: 0, kd: 0, blocked: 0 }; this.think = 0; this.plan = null; this.touches = 0;
  }
}

export class DuelMatch {
  constructor(sport, cfg) {
    this.sport = sport; this.cfg = cfg; this.rng = makeRng(cfg.seed || 99); this.box = sport === 'boxing'; this.M = this.box ? BOX : FENCE;
    this.ai = AIB[clamp(cfg.diff | 0, 0, 5)]; this.training = !!cfg.training; this.auto = !!cfg.auto;
    this.f = [new Fighter(0, resolveLook(Object.assign({ shirt: 8, shorts: 0 }, cfg.me.look), this.box ? { sleeve: 'none' } : { sleeve: 'long' }), cfg.me.name, cfg.me.attrs), new Fighter(1, resolveLook(cfg.opp.look, this.box ? { sleeve: 'none' } : { sleeve: 'long' }), cfg.opp.name, null)];
    if (this.box) { this.f[0].look.shorts = '#1c4fd1'; this.f[1].look.shorts = '#c0262d'; this.f[0].look.shirt = this.f[0].look.skin; this.f[1].look.shirt = this.f[1].look.skin; this.f[0].look.sleeve = this.f[1].look.sleeve = 'none'; }
    else { this.f[0].look.shirt = '#f1f5f9'; this.f[1].look.shirt = '#e8eef6'; this.f[0].look.shorts = '#f1f5f9'; this.f[1].look.shorts = '#dfe6ee'; }
    this.len = (cfg.opts && cfg.opts.len) || 'quick';
    this.rounds = this.box ? (this.len === 'std' ? 3 : 2) : 1; this.roundTime = this.box ? (this.len === 'std' ? 45 : 30) : (this.len === 'std' ? 150 : 90);
    this.goal = this.box ? 0 : (this.len === 'std' ? 5 : 3);
    this.round = 1; this.time = this.roundTime; this.state = 'intro'; this.stT = 0; this.cd = new Countdown(2.5); this.toasts = new Toasts();
    this.scoreRounds = []; this.dmgRound = [0, 0]; this.kdRound = [0, 0]; this.done = false; this.result = null; this.endDelay = 1.6; this.hitstop = 0; this.shake = 0; this.light = 0; this.lightT = 0;
    this.tNow = 0; this.camX = 0; this.pos = this.box ? [-0.7, 0.7] : [-1.4, 1.4]; this.bound = this.box ? 3.1 : 4.6; this.refCount = 0; this.fx = []; this.seedLook = (cfg.seed || 1) & 0xff;
    if (this.training) { this.roundTime = 60; this.time = 60; this.rounds = 1; }
    this.reset();
  }
  reset() { this.f.forEach((f, i) => { f.x = this.pos[i]; f.vx = 0; f.act = null; f.block = false; f.duck = false; f.stun = 0; f.dodge = 0; f.parry = 0; f.riposte = 0; f.down = null; f.recoil = 0; f.combo = 0; f.inv = 0; }); }
  face(f) { return f.id === 0 ? 1 : -1; }
  opp(f) { return this.f[1 - f.id]; }
  say(str, color, size) { this.toasts.add(str, color, 1.0, size || 34); }

  // ---------------------------------------------------------------- actions
  begin(f, id) {
    if (f.act || f.stun > 0 || f.down || this.state !== 'fight') return false;
    const m = this.M[id]; if (!m) return false;
    let low = false; let slow = 1;
    if (this.box) { if (f.st < 15) slow = 1.3; low = f.duck === false && false; f.st = Math.max(0, f.st - m.st); f.stats.thrown++; }
    f.act = { id, ph: 'su', t: 0, hit: false, slow, start: this.tNow, body: this.box && this.opp(f).duck !== true && f.bodyAim === true, m };
    f.block = false; f.duck = false; this.sfx(f, 'swish');
    return true;
  }
  sfx(f, n) { if (n === 'swish') Sound.sfx(this.box ? 'swish' : 'arrow'); }
  stepAct(f, dt) {
    const a = f.act; if (!a) return; const m = a.m; a.t += dt;
    const dur = a.ph === 'su' ? m.su * a.slow : a.ph === 'act' ? m.act : m.rec;
    if (a.t >= dur) { a.t = 0; if (a.ph === 'su') a.ph = 'act'; else if (a.ph === 'act') a.ph = 'rec'; else { f.act = null; return; } }
    if (!this.box && a.ph === 'act') { f.x += this.face(f) * (m.adv / m.act) * dt; }
    if (a.ph === 'act' && !a.hit) this.resolve(f, a);
  }
  resolve(f, a) {
    const o = this.opp(f), m = a.m, dist = Math.abs(o.x - f.x);
    if (this.box) {
      if (dist > m.rng) return;
      a.hit = true;
      const body = a.body || f.bodyAim;
      if (o.down || o.inv > 0) return;
      if (o.dodge > 0) { this.say(t('box.dodged'), '#7cf', 28); o.st = Math.min(100, o.st + 2); f.st = Math.max(0, f.st - 3); Sound.sfx('swish'); return; }
      if (o.duck && !m.low && !body) { this.say(t('box.ducked'), '#7cf', 26); return; }
      let dmg = m.dmg * (0.7 + 0.5 * f.attrs.power) * (f.st < 15 ? 0.6 : 1) * (body ? 0.85 : 1) * (f.id === 1 ? 0.8 + this.ai.acc * 0.45 : 1);
      let blocked = false;
      if (o.block && o.st > 0) { blocked = true; dmg *= (1 - 0.8 * (1 - (m.bypass || 0))); o.st = Math.max(0, o.st - dmg * 1.3); f.stats.blocked++; }
      const counter = !blocked && o.act && o.act.ph !== 'act';
      if (counter) dmg *= 1.5;
      f.combo = f.comboT > 0 ? f.combo + 1 : 1; f.comboT = 1.0; dmg *= 1 + Math.min(f.combo - 1, 4) * 0.08;
      dmg = Math.round(dmg * 10) / 10;
      o.hp = Math.max(0, o.hp - dmg); o.flash = 0.18; f.stats.landed++; f.stats.dmg += dmg; this.dmgRound[f.id] += dmg;
      o.x += this.face(f) * (blocked ? 0.05 : 0.22); o.stun = blocked ? 0.05 : m.stag * (o.hp < 25 ? 1.6 : 1); if (!blocked) { o.act = null; o.recoil = 0.25; }
      if (!blocked) { o.st = Math.max(0, o.st - dmg * 0.6); }
      this.hitstop = blocked ? 0.02 : 0.06; this.shake = blocked ? 0.05 : 0.14;
      Sound.sfx(blocked ? 'block' : (dmg > 8 ? 'punchHard' : 'punch')); if (f.id === 0) vibrate(blocked ? 10 : 25, this.cfg.vibrate);
      this.say(blocked ? t('box.block') : counter ? t('box.counter') : (f.combo >= 3 ? 'x' + num(f.combo) : t('box.hit')), blocked ? '#9bd' : counter ? '#ffd23f' : '#fff', counter ? 40 : 30);
      this.fx.push({ x: (f.x + o.x) / 2, y: 1.45 - (body ? 0.4 : 0), t: 0, c: blocked ? '#9bd' : '#ffb347' });
      if (o.hp <= 0) this.knockdown(o, f);
    } else {
      if (dist > m.rng) return;
      a.hit = true;
      if (o.parry > 0 && !m.counter) { f.stun = 0.6; o.riposte = 0.9; o.parry = 0; Sound.sfx('clang'); this.say(t('fen.parry'), '#7cf', 32); this.fx.push({ x: (f.x + o.x) / 2, y: 1.2, t: 0, c: '#9bd' }); return; }
      let landed = true;
      if (o.act && o.act.ph === 'act' && o.act.t < a.t - 0.001 + 1) { // both active: priority to whoever started attack earlier
        if (o.act.start != null && a.start != null && o.act.start < a.start) landed = false;
      }
      if (m.counter && o.act && o.act.ph === 'su') landed = true;
      else if (m.counter && o.act && o.act.ph === 'act') landed = false;
      if (o.act && o.act.ph === 'rec' && o.act.m.counter) landed = true;
      if (landed) this.touch(f, o);
    }
  }
  touch(f, o) {
    this.state = 'touch'; this.stT = 0; f.touches++; this.light = f.id === 0 ? 1 : 2; this.lightT = 0; Sound.sfx('buzzer'); Sound.sfx(f.id === 0 ? 'clap' : 'groan');
    this.say(f.id === 0 ? t('fen.touchYou') : t('fen.touchOpp'), f.id === 0 ? '#7CFF8A' : '#ff8c7a', 44); f.stats.landed++; this.shake = 0.1; if (f.id === 0) vibrate(40, this.cfg.vibrate);
    this.fx.push({ x: o.x, y: 1.2, t: 0, c: f.id === 0 ? '#6f6' : '#f66' }); void o;
    if (f.touches >= this.goal) this.endMatch(f.id);
  }
  knockdown(o, by) {
    o.kds++; o.down = { t: 0, count: 0, mash: 0 }; o.stats.kd++; this.kdRound[o.id]++; o.act = null; o.block = false; this.say(t('box.knockdown'), '#ff5a4a', 50); Sound.sfx('thud'); Sound.sfx(o.id === 0 ? 'groan' : 'cheer');
    this.shake = 0.3; this.hitstop = 0.15; if (this.kdRound[o.id] >= 3) { o.down.tko = true; } void by;
  }
  endMatch(w, how) {
    this.done = true; const me = w === 0; const f0 = this.f[0], f1 = this.f[1];
    let rows;
    if (this.box) {
      const acc = f0.stats.thrown ? Math.round(f0.stats.landed / f0.stats.thrown * 100) : 0;
      rows = [['stat.punches', num(f0.stats.landed) + '/' + num(f0.stats.thrown)], ['stat.accuracy', num(acc) + '%'], ['stat.knockdowns', num(f1.stats.kd) + ' / ' + num(f0.stats.kd)], ['stat.damage', num(Math.round(f0.stats.dmg))], ['stat.how', how || t('box.decision')]];
    } else rows = [['stat.touches', num(f0.touches) + ' - ' + num(f1.touches)], ['stat.hits', num(f0.stats.landed)]];
    this.result = { won: me, place: me ? 1 : 2, n: 2, score: this.box ? [this.scoreRounds.reduce((a, r) => a + r[0], 0), this.scoreRounds.reduce((a, r) => a + r[1], 0)] : [f0.touches, f1.touches], line: this.box ? this.scoreRounds.map((r) => r[0] + '-' + r[1]).join('  ') : '', rows, perf: clamp(this.box ? f0.stats.dmg / Math.max(1, f0.stats.dmg + f1.stats.dmg) : f0.touches / Math.max(1, f0.touches + f1.touches), 0, 1), record: null };
    if (this.training) { this.result.training = true; this.result.won = f0.stats.landed >= 20; this.result.place = this.result.won ? 1 : 2; this.result.record = { key: this.sport + '.hits', value: f0.stats.landed, better: 'max', unit: '' }; this.result.rows = [['stat.hits', num(f0.stats.landed)], ['stat.accuracy', num(f0.stats.thrown ? Math.round(f0.stats.landed / f0.stats.thrown * 100) : 0) + '%']]; }
    this.state = 'over'; this.say(me ? t('hud.victory') : t('hud.defeat'), me ? '#ffd23f' : '#ff8c7a', 56); Sound.sfx(me ? 'win' : 'lose'); Sound.sfx('bell');
  }
  endRound(ko) {
    const d = this.dmgRound, k = this.kdRound; let s0 = 10, s1 = 10;
    const noise = () => this.rng.range(0.9, 1.1);
    const judge = () => ((d[0] + k[1] * 12) * noise() > (d[1] + k[0] * 12) * noise() ? 0 : 1);
    let win = 0; for (let j = 0; j < 3; j++) win += judge() === 0 ? 1 : 0;
    const wr = win >= 2 ? 0 : 1; const lose = 9 - (wr === 0 ? Math.min(k[1], 2) : Math.min(k[0], 2)); if (wr === 0) s1 = lose; else s0 = lose;
    if (Math.abs(d[0] - d[1]) < 2 && k[0] === 0 && k[1] === 0) { s0 = s1 = 10; }
    this.scoreRounds.push([s0, s1]); this.say(num(s0) + ' - ' + num(s1), '#fff', 44); void ko;
    if (this.round >= this.rounds) { const a = this.scoreRounds.reduce((x, r) => x + r[0], 0), b = this.scoreRounds.reduce((x, r) => x + r[1], 0); this.endMatch(a >= b && (a > b || d[0] >= d[1]) ? 0 : 1); return; }
    this.state = 'rest'; this.stT = 0; Sound.sfx('bell');
  }

  // ---------------------------------------------------------------- AI
  thinkAI(f, dt) {
    const o = this.opp(f), ai = this.ai, r = this.rng, m = this.M, dist = Math.abs(o.x - f.x);
    f.think -= dt; f.vx = 0;
    if (f.stun > 0 || f.down || this.state !== 'fight') return;
    const skill = f.id === 0 ? 0.9 : 1, faceD = this.face(f);
    if (this.box) {
      f.block = false; f.duck = false; f.bodyAim = false;
      const threat = o.act && o.act.ph === 'su' && dist < o.act.m.rng + 0.25;
      if (threat && !f.act && f.think <= 0.0 && r() < (ai.react * 0.6 + 0.08) * skill) { const k = r(); if (k < 0.5) { f.block = true; f.think = 0.35; } else if (k < 0.7 && f.dodgeCd <= 0 && f.st > 12) this.doDodge(f); else if (k < 0.85) { f.duck = true; f.think = 0.3; } else { f.block = true; f.think = 0.3; } }
      if (f.think > 0 && f.block) f.block = true;
      if (f.think > 0 && f.duck) f.duck = true;
      if (!f.act && f.think <= 0) {
        f.think = ai.rate * r.range(0.5, 1.3) * (f.id === 0 ? 0.55 : 1);
        if (f.st < 18) { f.vx = -faceD * 1.0; f.think = 0.5; f.block = r() < 0.6; return; }
        if (dist > 1.25) f.plan = 'in'; else if (dist < 0.62) f.plan = 'back'; else f.plan = r() < 0.65 ? 'atk' : 'wait';
        if (f.plan === 'atk') { const k = r(); f.bodyAim = r() < 0.25 && !o.duck; this.begin(f, k < 0.42 ? 'jab' : k < 0.68 ? 'cross' : k < 0.88 ? 'hook' : 'upper'); }
      }
      if (f.plan === 'in') f.vx = faceD * 1.5 * (0.6 + 0.4 * ai.react); else if (f.plan === 'back') f.vx = -faceD * 1.0;
      else if (f.plan === 'wait') f.vx = Math.sin(this.time * 3 + f.id) * 0.4;
      return;
    }
    // fencing AI
    f.parry = f.parry; const measure = 1.7 + r.range(-0.15, 0.15);
    const threat = o.act && o.act.ph === 'su' && dist < o.act.m.rng + 0.2;
    if (threat && !f.act && f.parry <= 0 && r() < (ai.react * 0.55 + 0.1) * skill && f.think <= 0.1) { this.doParry(f); f.think = 0.5; return; }
    if (f.riposte > 0 && !f.act && dist < 1.4) { this.begin(f, 'thrust'); return; }
    if (!f.act && f.think <= 0) {
      f.think = ai.rate * r.range(0.4, 1.1) * (f.id === 0 ? 0.6 : 1);
      if (dist > m.lunge.rng + 0.5) f.plan = 'in'; else if (dist > m.lunge.rng - 0.1) f.plan = r() < 0.5 * ai.acc + 0.15 ? 'lunge' : 'wait'; else if (dist < 1.15) f.plan = r() < 0.5 ? 'thrust' : 'back'; else f.plan = r() < 0.45 ? 'thrust' : r() < 0.5 ? 'wait' : 'stop';
      if (f.plan === 'lunge') this.begin(f, 'lunge'); else if (f.plan === 'thrust') this.begin(f, 'thrust'); else if (f.plan === 'stop' && o.act) this.begin(f, 'stop');
    }
    if (f.plan === 'in') f.vx = faceD * 1.5; else if (f.plan === 'back') f.vx = -faceD * 1.3; else if (f.plan === 'wait') f.vx = (dist > measure ? faceD : -faceD) * 0.7;
  }
  doDodge(f) { if (f.dodgeCd > 0 || f.act || f.stun > 0 || f.st < 8) return; f.dodge = 0.28; f.dodgeCd = 0.9; f.st -= 8; f.x -= this.face(f) * 0.28; Sound.sfx('swish'); }
  doParry(f) { if (f.parry > 0 || f.act || f.stun > 0 || f.recoil > 0) return; f.parry = 0.3; f.parryCd = 0.55; }

  // ---------------------------------------------------------------- update
  update(dt, inp) {
    if (this.hitstop > 0) { this.hitstop -= dt; return; }
    this.toasts.update(dt); this.shake = Math.max(0, this.shake - dt); this.fx.forEach((e) => { e.t += dt; }); this.fx = this.fx.filter((e) => e.t < 0.4);
    if (this.cd.active) { this.cd.update(dt, (n) => Sound.sfx(n > 0 ? 'beep' : 'bell')); if (!this.cd.active) { this.state = 'fight'; this.say(t('hud.fight'), '#ffd23f', 52); Sound.sfx('bell'); } return; }
    if (this.done && this.state === 'over') { this.stT += dt; return; }
    this.stT += dt; this.tNow += dt;
    const f0 = this.f[0], f1 = this.f[1];
    if (this.state === 'rest') { f0.st = Math.min(100, f0.st + 14 * dt); f1.st = Math.min(100, f1.st + 14 * dt); f0.hp = Math.min(100, f0.hp + 2.5 * dt); f1.hp = Math.min(100, f1.hp + 2.5 * dt); if (this.stT > 3.2) { this.round++; this.time = this.roundTime; this.dmgRound = [0, 0]; this.kdRound = [0, 0]; this.state = 'fight'; this.reset(); this.say(t('box.round') + ' ' + num(this.round), '#ffd23f', 44); Sound.sfx('bell'); } return; }
    if (this.state === 'touch') { this.lightT += dt; if (this.stT > 1.5 && !this.done) { this.state = 'fight'; this.reset(); this.light = 0; } return; }
    if (this.state === 'over') return;
    // timer
    this.time -= dt;
    if (this.time <= 0) { if (this.training) { this.endMatch(0); return; } if (this.box) this.endRound(); else { if (f0.touches !== f1.touches) this.endMatch(f0.touches > f1.touches ? 0 : 1); else { this.time = 15; this.goal = f0.touches + 1; this.say(t('fen.sudden'), '#ffd23f', 36); } } if (this.done || this.state === 'rest') return; }
    // inputs
    if (this.auto) this.thinkAI(f0, dt);
    else if (this.state === 'fight') this.humanInput(f0, dt, inp);
    if (this.training) { this.trainDummy(f1, dt); } else this.thinkAI(f1, dt);
    for (let i = 0; i < 2; i++) {
      const f = this.f[i], o = this.f[1 - i];
      f.t += dt; f.comboT -= dt; f.flash = Math.max(0, f.flash - dt); f.stun = Math.max(0, f.stun - dt); f.dodge = Math.max(0, f.dodge - dt); f.dodgeCd = Math.max(0, f.dodgeCd - dt); f.inv = Math.max(0, f.inv - dt); f.recoil = Math.max(0, f.recoil - dt);
      if (!this.box) { f.parry = Math.max(0, f.parry - dt); f.riposte = Math.max(0, f.riposte - dt); }
      // stamina
      if (this.box) { const idle = !f.act && !f.block; f.st = Math.min(100, f.st + (idle ? (7 + 5 * f.attrs.stamina) : 2) * dt * (f.stun > 0 ? 0.5 : 1)); if (f.block) f.st = Math.max(0, f.st - 1.5 * dt); if (f.st <= 0 && f.block) f.block = false; }
      if (f.down) { this.stepDown(f, dt); continue; }
      // move
      if (f.stun <= 0 && !(f.act && this.box && f.act.ph === 'act')) { const slow = f.act ? 0.25 : f.block ? 0.4 : f.duck ? 0.3 : 1; f.x += f.vx * dt * (0.8 + 0.3 * f.attrs.speed) * slow; }
      f.x = clamp(f.x, -this.bound, this.bound);
      this.stepAct(f, dt);
      void o;
    }
    // keep fighters apart and facing each other
    const gap = this.box ? 0.62 : 0.9; if (f1.x - f0.x < gap) { const m = (f0.x + f1.x) / 2; f0.x = m - gap / 2; f1.x = m + gap / 2; if (f0.x < -this.bound) { f0.x = -this.bound; f1.x = f0.x + gap; } if (f1.x > this.bound) { f1.x = this.bound; f0.x = f1.x - gap; } }
    this.camX = lerp(this.camX, clamp((f0.x + f1.x) / 2, -1.2, 1.2), Math.min(1, dt * 3));
    Sound.crowd(0.28 + (this.f[0].combo > 2 ? 0.2 : 0));
  }
  trainDummy(f, dt) { f.hp = 100; f.st = 100; f.block = Math.sin(this.time * 0.9) > 0.2; f.duck = Math.sin(this.time * 0.7 + 1) > 0.88; f.vx = 0; f.stun = Math.max(0, f.stun - dt); }
  humanInput(f, dt, inp) {
    if (f.down) { if (inp.pressed('a') || inp.pressed('b') || inp.pressed('c') || inp.pressed('d')) f.down.mash++; return; }
    const ax = inp.axis(); f.vx = ax.x * 1.6; f.duck = ax.y > 0.55 && !f.act; f.bodyAim = ax.y > 0.55;
    if (this.box) {
      f.block = inp.down('e') && !f.act && f.st > 0;
      if (inp.pressed('f')) this.doDodge(f);
      ['jab', 'cross', 'hook', 'upper'].forEach((id) => { if (inp.pressed(BOX[id].key)) { const was = f.duck; f.bodyAim = was; this.begin(f, id); } });
    } else {
      if (inp.pressed('c')) this.doParry(f);
      ['lunge', 'thrust', 'stop'].forEach((id) => { if (inp.pressed(FENCE[id].key)) { if (id === 'thrust' && f.riposte > 0) { this.begin(f, 'thrust'); } else this.begin(f, id); } });
    }
    void dt;
  }
  stepDown(f, dt) {
    const d = f.down; d.t += dt; const before = d.count; d.count = Math.floor(d.t * (1 + (d.mash > 0 ? Math.min(d.mash * 0.12, 1.0) : 0)));
    if (d.count !== before && d.count <= 10) { this.say(num(d.count), '#fff', 52); Sound.sfx('tick'); }
    const ai = f.id === 1 || this.auto; const rise = d.count >= (ai ? 4 + Math.floor((5 - Math.min(5, (this.cfg.diff | 0))) * 0.6 * (f.id === 1 ? 1 : 0)) : 3) && (ai ? this.rng() < 0.03 + 0.02 * (f.attrs.stamina) : d.mash >= 5);
    if (d.count >= 10 || d.tko && d.count >= 3) { this.endMatch(1 - f.id, d.tko ? t('box.tko') : t('box.ko')); return; }
    if (rise && d.count >= 3 && !d.tko) { f.down = null; f.hp = 26 + Math.min(14, d.mash * 1.2); f.inv = 0.9; f.stun = 0.4; this.say(t('box.up'), '#7CFF8A', 30); }
  }

  // ---------------------------------------------------------------- drawing
  poseFor(f, t0) {
    const dir = this.face(f), o = this.opp(f);
    const base = this.box ? { legL: [-0.28, 0.45], legR: [0.32, 0.4], armL: [0.35, 2.2], armR: [0.55, 1.9], lean: 0.12 } : { legL: [-0.5, 0.18], legR: [0.55, 0.35], armL: [-0.4, 0.6], armR: [1.35, 0.15], lean: 0.1 };
    const bob = Math.sin(t0 * 7 + f.id * 2) * (Math.abs(f.vx) > 0.2 ? 0.1 : 0.04);
    const p = JSON.parse(JSON.stringify(base)); p.legL[0] += bob; p.legR[0] -= bob;
    if (Math.abs(f.vx) > 0.2) { const w = Math.sin(t0 * 10 + f.id); p.legL[0] += w * 0.25; p.legR[0] -= w * 0.25; }
    if (this.box) {
      if (f.block) { p.armR = [0.35, 2.55]; p.armL = [0.28, 2.6]; p.lean = 0.2; }
      if (f.duck) { p.lean = 0.55; p.legL = [-0.7, 1.2]; p.legR = [0.6, 1.1]; p.armR = [0.5, 2.3]; p.armL = [0.3, 2.4]; }
      if (f.dodge > 0) { p.lean = -0.4; }
      if (f.act) {
        const m = f.act.m, a = f.act, tgt = m.pose, k = a.ph === 'su' ? 0.25 * (a.t / (m.su * a.slow)) : a.ph === 'act' ? 0.25 + 0.75 * (a.t / m.act) : 1 - (a.t / m.rec);
        const key = m.arm === 'R' ? 'armR' : 'armL', from = p[key];
        const targ = f.bodyAim ? [1.1, 0.4] : tgt;
        p[key] = [lerp(from[0], targ[0], k), lerp(from[1], targ[1], k)]; p.lean = lerp(p.lean, f.bodyAim ? 0.5 : m.lean, k);
        if (m.low) { p.legL = [-0.5, 0.9]; }
      }
      if (f.recoil > 0) p.lean = -0.25 * (f.recoil / 0.25) + 0.05;
    } else {
      if (f.parry > 0) { p.armR = [1.0, 1.0]; p.lean = 0.0; }
      if (f.act) { const m = f.act.m, a = f.act, k = a.ph === 'su' ? -0.25 * (a.t / m.su) : a.ph === 'act' ? -0.25 + 1.25 * (a.t / m.act) : 1 - (a.t / m.rec); p.lean = lerp(0.1, m.lean, Math.max(k, 0)); p.armR = [1.55 + (k < 0 ? 0.3 * -k : 0), 0.0]; if (m.adv > 0.5) { p.legR = [lerp(0.55, 1.1, Math.max(k, 0)), lerp(0.35, 0.8, Math.max(k, 0))]; p.legL = [lerp(-0.5, -0.2, Math.max(k, 0)), 0.1]; } }
      if (f.stun > 0) p.lean = -0.3;
    }
    void dir; void o;
    return p;
  }
  drawFighter(ctx, f, t0, cx, gy, s) {
    const dir = this.face(f); let pose = this.poseFor(f, t0);
    const sx = cx + (f.x - this.camX) * PX; const y = gy;
    shadow(ctx, sx, y + 2, 46 * s, 9 * s, 0.35);
    ctx.save();
    let rot = 0, off = 0;
    if (f.down) { const k = clamp(f.down.t / 0.5, 0, 1); rot = -dir * k * 1.35; off = k * 18; pose = Object.assign({}, pose, { lean: 0.0 }); ctx.translate(sx, y); ctx.rotate(rot); ctx.translate(-sx, -y); }
    else if (f.flash > 0) { ctx.translate(-dir * 4 * f.flash * 10, 0); }
    const J = personSide(ctx, { x: sx, y: y - off, s, dir, look: f.look, pose });
    // boxing gloves / fencing gear
    if (this.box) {
      const gc = f.id === 0 ? '#1c63d9' : '#d42a2a';
      [J.handL, J.handR].forEach((h) => { ctx.fillStyle = gc; ctx.beginPath(); ctx.arc(h.x + dir * 2 * s, h.y, 10.5 * s, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(h.x - dir * 1 * s, h.y - 4 * s, 4 * s, 0, TAU); ctx.fill(); ctx.fillStyle = '#f2f2f2'; ctx.fillRect(h.x - 8 * s, h.y + 7 * s, 10 * s, 6 * s); });
      // shorts waistband
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(J.hip.x - 13 * s, J.hip.y - 4 * s, 26 * s, 4 * s);
    } else {
      // mask + sabre
      ctx.fillStyle = 'rgba(190,200,215,.55)'; ctx.beginPath(); ctx.arc(J.head.x, J.head.y, 13 * s, 0, TAU); ctx.fill(); ctx.strokeStyle = '#6a7384'; ctx.lineWidth = 1.2; ctx.stroke();
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(J.head.x + dir * 2 * s + i * 4 * s, J.head.y - 11 * s); ctx.lineTo(J.head.x + dir * 2 * s + i * 4 * s, J.head.y + 11 * s); ctx.stroke(); }
      const hand = J.handR, ang = J.angR, blade = 120 * s; const bx = hand.x + dir * Math.sin(ang) * blade, by = hand.y + Math.cos(ang) * blade;
      ctx.strokeStyle = f.parry > 0 ? '#9fe' : '#d8dde6'; ctx.lineWidth = 2.4 * s; ctx.beginPath(); ctx.moveTo(hand.x, hand.y); ctx.lineTo(bx, by); ctx.stroke();
      ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(hand.x, hand.y, 6 * s, 0, TAU); ctx.fill();
    }
    ctx.restore();
    // down-count indicator
    if (f.down) text(ctx, num(Math.min(10, f.down.count)), sx, y - 190 * s, { size: 38, stroke: 'rgba(0,0,0,.7)' });
    return J;
  }
  drawBackdrop(ctx, t0) {
    if (this.box) {
      vgrad(ctx, 0, 0, W, H, '#0a0e1c', '#171d36');
      crowd(ctx, -30, 20, W + 60, 190, { rows: 6, seed: this.seedLook + 11, t: t0, excite: this.f[0].combo > 2 ? 1 : 0.2, dark: 0.5 });
      // arena lights
      for (let i = 0; i < 6; i++) { const lx = 80 + i * 160 - this.camX * 18; const g = ctx.createRadialGradient(lx, 0, 4, lx, 0, 140); g.addColorStop(0, 'rgba(255,240,200,.55)'); g.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = g; ctx.fillRect(lx - 140, 0, 280, 160); }
      ctx.fillStyle = '#10142a'; ctx.fillRect(0, 205, W, 60);
      ctx.fillStyle = '#c8ccd8'; text(ctx, 'WORLD SPORTS CHAMPIONSHIP', W / 2 - this.camX * 30, 238, { size: 20, color: 'rgba(255,255,255,.28)', weight: '900' });
      // ring: apron, ropes, posts
      const fy = 470; vgrad(ctx, 0, 262, W, H - 262, '#222a46', '#161a30');
      const cl = '#d6d9e4'; ctx.fillStyle = '#bdc3d4'; ctx.fillRect(0, fy - 8, W, 80); ctx.fillStyle = cl; ctx.fillRect(0, fy - 8, W, 5);
      const rope = ['#d8242c', '#f2f2f2', '#1f58d6']; for (let r = 0; r < 3; r++) { ctx.fillStyle = rope[r]; ctx.fillRect(0, 300 + r * 34 - 0, W, 7); ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 307 + r * 34, W, 3); }
      [-3.6, 3.6].forEach((px) => { const sx = W / 2 + (px - this.camX) * PX * 0.7; ctx.fillStyle = '#cfd3e0'; ctx.fillRect(sx - 14, 270, 28, 210); ctx.fillStyle = '#f5f5f5'; ctx.fillRect(sx - 14, 270, 28, 8); });
      ctx.fillStyle = '#2b3558'; ctx.fillRect(0, fy + 10, W, H);
    } else {
      vgrad(ctx, 0, 0, W, H, '#1a2038', '#2a3050');
      crowd(ctx, -30, 30, W + 60, 140, { rows: 4, seed: this.seedLook + 21, t: t0, excite: this.light ? 1 : 0.1, dark: 0.55 });
      ctx.fillStyle = '#1a2038'; ctx.fillRect(0, 170, W, 90);
      const bands = ['#1d4fa0', '#0b6a52', '#7a1e30']; for (let i = 0; i < 8; i++) { ctx.fillStyle = bands[i % 3]; ctx.fillRect(i * 130 - (this.camX * 24) % 130 - 130, 190, 130, 34); text(ctx, 'WSC FENCING', i * 130 - (this.camX * 24) % 130 - 65, 207, { size: 14, color: 'rgba(255,255,255,.75)', weight: '900' }); }
      vgrad(ctx, 0, 262, W, H - 262, '#2a2f48', '#161a2c');
      // piste
      ctx.fillStyle = '#7d8aa1'; ctx.fillRect(0, 440, W, 80); ctx.fillStyle = '#9ba8bf'; ctx.fillRect(0, 440, W, 5);
      for (let m = -9; m <= 9; m++) { const x = W / 2 + (m - this.camX) * PX; ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x - 1, 445, 2, 70); }
      const c = W / 2 - this.camX * PX; ctx.fillStyle = '#d9dee9'; ctx.fillRect(c - 2, 445, 4, 70);
    }
  }
  drawHUD(ctx, inp, t0) {
    const f0 = this.f[0], f1 = this.f[1], box = this.box;
    const bw = 340;
    if (box) {
      [f0, f1].forEach((f, i) => {
        const x = i === 0 ? 20 : W - 66 - bw, align = i === 0 ? 'left' : 'right';
        panel(ctx, x - 6, 8, bw + 12, 64, '#0b1020', 10);
        text(ctx, f.name, i === 0 ? x : x + bw, 22, { size: 15, align, weight: '900' });
        bar(ctx, x, 34, bw, 14, f.hp / 100, f.hp > 30 ? '#4cd964' : '#ff5a4a');
        bar(ctx, x, 52, bw * 0.7 * 1, 7, f.st / 100, '#4aa3ff');
        void align;
      });
      panel(ctx, W / 2 - 62, 8, 124, 58, '#0b1020', 12);
      const tm = Math.max(0, this.time), mm = Math.floor(tm / 60), ss = Math.floor(tm % 60);
      text(ctx, num(mm + ':' + (ss < 10 ? '0' : '') + ss), W / 2, 28, { size: 26, color: '#ffd23f' });
      text(ctx, this.training ? t('mode.training') : t('box.round') + ' ' + num(this.round) + '/' + num(this.rounds), W / 2, 52, { size: 13, color: '#cde' });
    } else {
      panel(ctx, W / 2 - 150, 8, 300, 54, '#0b1020', 12);
      text(ctx, num(f0.touches), W / 2 - 100, 32, { size: 34, color: '#6f6' }); text(ctx, num(f1.touches), W / 2 + 100, 32, { size: 34, color: '#f66' });
      const tm = Math.max(0, this.time), mm = Math.floor(tm / 60), ss = Math.floor(tm % 60); text(ctx, num(mm + ':' + (ss < 10 ? '0' : '') + ss), W / 2, 30, { size: 22, color: '#ffd23f' });
      text(ctx, t('fen.to') + ' ' + num(this.goal), W / 2, 52, { size: 12, color: '#cde' });
      // body-wire lights
      ctx.fillStyle = this.light === 1 ? '#18e24f' : '#143a22'; ctx.beginPath(); ctx.arc(W / 2 - 190, 36, 16, 0, TAU); ctx.fill();
      ctx.fillStyle = this.light === 2 ? '#ff2a2a' : '#401414'; ctx.beginPath(); ctx.arc(W / 2 + 190, 36, 16, 0, TAU); ctx.fill();
      text(ctx, f0.name, 24, 24, { size: 14, align: 'left', weight: '900' }); text(ctx, f1.name, W - 24, 24, { size: 14, align: 'right', weight: '900' });
      bar(ctx, 24, 40, 120, 7, f0.parry > 0 ? 1 : 0, '#9fe'); void t0;
    }
    if (!this.auto) {
      stick(ctx, inp, 120, 420, 74);
      if (box) {
        button(ctx, inp, 'a', 862, 440, 44, t('box.jab'), '#ff9a2e'); button(ctx, inp, 'b', 764, 420, 40, t('box.cross'), '#e8453c'); button(ctx, inp, 'c', 868, 336, 40, t('box.hook'), '#7c5cff'); button(ctx, inp, 'd', 772, 322, 36, t('box.upper'), '#2ecf7a');
        button(ctx, inp, 'e', 252, 448, 38, t('box.blockBtn'), '#2aa7ff'); button(ctx, inp, 'f', 262, 350, 32, t('box.dodgeBtn'), '#c56bff');
      } else {
        button(ctx, inp, 'a', 862, 440, 44, t('fen.lunge'), '#ff9a2e'); button(ctx, inp, 'b', 764, 420, 40, t('fen.thrust'), '#e8453c'); button(ctx, inp, 'c', 262, 440, 40, t('fen.parryBtn'), '#2aa7ff'); button(ctx, inp, 'd', 868, 336, 40, t('fen.stop'), '#7c5cff');
        if (f0.riposte > 0) text(ctx, t('fen.riposte'), W / 2, 100, { size: 24, color: '#ffd23f', stroke: 'rgba(0,0,0,.6)' });
      }
    }
  }
  draw(ctx, inp, t0) {
    ctx.save(); if (this.shake > 0) ctx.translate((Math.random() - 0.5) * this.shake * 40, (Math.random() - 0.5) * this.shake * 40);
    this.drawBackdrop(ctx, t0);
    const gy = this.box ? 468 : 462, s = this.box ? 1.0 : 1.0;
    const order = this.f[0].x < this.f[1].x ? [this.f[1], this.f[0]] : [this.f[0], this.f[1]];
    order.forEach((f) => this.drawFighter(ctx, f, t0, W / 2, gy, s));
    this.fx.forEach((e) => { const sx = W / 2 + (e.x - this.camX) * PX, sy = gy - e.y * PX; const k = e.t / 0.4; ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = e.c; ctx.lineWidth = 4; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, r0 = 10 + k * 8, r1 = 24 + k * 30; ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0); ctx.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1); ctx.stroke(); } ctx.restore(); });
    ctx.restore();
    vignette(ctx, W, H, 0.4);
    this.drawHUD(ctx, inp, t0); this.toasts.draw(ctx, 170); this.cd.draw(ctx, 200);
    if (this.state === 'rest') { panel(ctx, W / 2 - 150, 210, 300, 60, '#0b1020', 12); text(ctx, t('box.rest'), W / 2, 240, { size: 24, color: '#ffd23f' }); }
  }
}
