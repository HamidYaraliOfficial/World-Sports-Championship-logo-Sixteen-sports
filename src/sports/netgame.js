// Shared engine for net/racket sports: Tennis, Badminton, Table Tennis.
// Real ball physics (gravity, quadratic drag, Magnus-like spin lift, surface bounce), net collision, in/out judging,
// sport-specific scoring and rules, AI with prediction/reaction/aim, training (rally) mode and auto-play for tests.
import { clamp, lerp, TAU, makeRng, shade, mix } from '../core/util.js';
import { Cam, personFB, resolveLook, text, rrect, shadow, crowd, vgrad, vignette, quad3, FONT } from '../core/draw.js';
import { W, H, stick, button, bar, pill, panel, Toasts, Countdown } from '../core/engine.js';
import { t, num, fmt } from '../core/i18n.js';
import { Sound, vibrate } from '../core/audio.js';

const SURF = {
  hard: { e: 0.76, carry: 0.80, court: '#2d6cb0', out: '#1d4a80' },
  clay: { e: 0.70, carry: 0.70, court: '#c4623a', out: '#9e4a2a' },
  grass: { e: 0.66, carry: 0.87, court: '#4a9838', out: '#3a7a2c' },
  indoor: { e: 0.75, carry: 0.81, court: '#2a8a68', out: '#1d6650' },
};

const CFG = {
  tennis: {
    L: 23.77, hw: 4.115, ow: 5.485, netH: 0.914, netEdge: 1.07, netHW: 5.8, g: 9.81, drag: 0.0085, magnus: 0.55, r: 0.034, ballColor: '#d9f23c',
    reach: 1.95, reachLo: 0, reachHi: 2.9, hitY: 0.95, pspeed: 6.6, zMin: -3.6, zMax: 8.6, xMax: 6.4, startZ: -0.9, startX: 0, margin: 0.7, errScale: 1, vmax: 60,
    cam: { h: 4.3, d: 9.5, f: 760, hy: 100 }, pH: 1.85, serveBox: 6.4, tossV: 5.7, theme: { floor: '#1a2b4c' },
    shots: [
      { id: 'drive', key: 'a', v: 27, spin: 0.15, depth: 0.86, err: 1.0, k: 'shot.drive' },
      { id: 'top', key: 'b', v: 20, spin: 1.1, depth: 0.9, err: 0.8, k: 'shot.topspin' },
      { id: 'slice', key: 'c', v: 15.5, spin: -0.9, depth: 0.8, err: 0.85, k: 'shot.slice' },
      { id: 'lob', key: 'd', v: 8.8, spin: 0.3, depth: 0.94, err: 1.1, k: 'shot.lob' },
    ],
    extra: { smash: { v: 36, spin: 0.1, depth: 0.62, err: 1.35 }, drop: { v: 6.5, spin: -0.8, depth: 0.16, err: 1.2 } },
    serves: [{ v: 34, spin: 0.2, err: 1.5, depthIn: 0.88 }, { v: 23, spin: 1.2, err: 0.8, depthIn: 0.7 }],
    games: { quick: { sets: 1, games: 2 }, std: { sets: 2, games: 3 } },
  },
  bad: {
    L: 13.4, hw: 2.59, ow: 3.05, netH: 1.55, netEdge: 1.55, netHW: 3.4, g: 9.81, drag: 0.2185, magnus: 0, r: 0.035, ballColor: '#ffffff', shuttle: true,
    reach: 2.15, reachLo: 0, reachHi: 3.1, hitY: 2.1, pspeed: 5.4, zMin: -1.4, zMax: 5.0, xMax: 3.3, startZ: 1.0, startX: 0, margin: 0.45, errScale: 0.7, vmax: 95,
    cam: { h: 3.2, d: 6.0, f: 635, hy: 90 }, pH: 1.8, serveBox: 4.7, tossV: 4.2, theme: { floor: '#1a2150', court: '#2d7a48', out: '#232a6c' },
    shots: [
      { id: 'clear', key: 'a', T: 1.25, spin: 0, depth: 0.95, err: 0.9, k: 'shot.clear' },
      { id: 'smash', key: 'b', T: 0.36, spin: 0, depth: 0.62, err: 1.3, k: 'shot.smash' },
      { id: 'drop', key: 'c', T: 0.95, spin: 0, depth: 0.14, err: 1.0, k: 'shot.drop' },
      { id: 'drive', key: 'd', T: 0.55, spin: 0, depth: 0.74, err: 1.0, k: 'shot.drive' },
    ],
    extra: {},
    serves: [{ T: 0.85, depth: 0.22, err: 1.0, long: 0 }],
    games: { quick: { sets: 1, pts: 7 }, std: { sets: 2, pts: 11 } },
  },
  tt: {
    L: 2.74, hw: 0.7625, ow: 0.7625, netH: 0.1525, netEdge: 0.1525, netHW: 0.915, g: 9.81, drag: 0.07, magnus: 0.9, r: 0.02, ballColor: '#ffb040', tableY: 0.76,
    reach: 1.2, reachLo: 0.45, reachHi: 1.5, hitY: 0.95, pspeed: 4.2, zMin: -1.8, zMax: -0.1, xMax: 1.9, startZ: -0.7, startX: 0, margin: 0.12, errScale: 0.16, vmax: 30,
    cam: { h: 1.75, d: 3.3, f: 900, hy: 130 }, pH: 1.75, serveBox: 1.3, tossV: 3.2, theme: { floor: '#0f1830', court: '#1d56a8', out: '#0b1224' }, e: 0.93, carry: 0.9,
    shots: [
      { id: 'drive', key: 'a', v: 9.5, spin: 0.35, depth: 0.85, err: 1.0, k: 'shot.drive' },
      { id: 'top', key: 'b', v: 7.8, spin: 1.5, depth: 0.9, err: 0.85, k: 'shot.topspin' },
      { id: 'chop', key: 'c', v: 5.8, spin: -1.4, depth: 0.85, err: 0.9, k: 'shot.chop' },
      { id: 'smash', key: 'd', v: 16, spin: 0.2, depth: 0.78, err: 1.5, k: 'shot.smash' },
    ],
    extra: {},
    serves: [{ v: 6.5, spin: 0.6, err: 1.0, depthIn: 0.85 }],
    games: { quick: { sets: 1, pts: 5 }, std: { sets: 2, pts: 11 } },
  },
};

// AI profiles by difficulty 0..5 (Beginner .. Legendary)
const AIP = [
  { react: 0.42, speed: 0.62, q: 0.42, aggr: 0.10, err: 0.20 },
  { react: 0.34, speed: 0.72, q: 0.52, aggr: 0.18, err: 0.14 },
  { react: 0.26, speed: 0.84, q: 0.62, aggr: 0.28, err: 0.09 },
  { react: 0.18, speed: 0.96, q: 0.74, aggr: 0.40, err: 0.05 },
  { react: 0.10, speed: 1.08, q: 0.85, aggr: 0.52, err: 0.025 },
  { react: 0.04, speed: 1.20, q: 0.93, aggr: 0.66, err: 0.01 },
];

const netHeightAt = (C, x) => { const k = Math.abs(x) / C.netHW; return C.netH + (C.netEdge - C.netH) * k * k; };
const surfY = (C, x, z) => (C.tableY ? (Math.abs(x) <= C.hw && z >= 0 && z <= C.L ? C.tableY : 0) : 0);

function physStep(C, b, dt) {
  const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz), k = C.drag * sp, hs = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  b.vx -= k * b.vx * dt; b.vz -= k * b.vz * dt; b.vy += (-C.g - k * b.vy - C.magnus * b.spin * hs * 0.1) * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.spin *= 1 - 0.12 * dt;
}
// predicted first landing (+ net crossing height) for a launch
function flight(C, p, v, spin) {
  const b = { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, spin }, zn = C.L / 2, dt = 1 / 120;
  let t0 = 0, yNet = null, xNet = 0;
  for (let i = 0; i < 900; i++) {
    const pz = b.z, py = b.y; physStep(C, b, dt); t0 += dt;
    if (yNet == null && ((pz < zn && b.z >= zn) || (pz > zn && b.z <= zn))) { const f = (zn - pz) / (b.z - pz || 1e-6); yNet = py + (b.y - py) * f; xNet = b.x; }
    if (b.vy < 0 && b.y <= surfY(C, b.x, b.z) + C.r) return { x: b.x, z: b.z, t: t0, yNet: yNet == null ? 99 : yNet, xNet };
  }
  return { x: b.x, z: b.z, t: t0, yNet: yNet == null ? 99 : yNet, xNet };
}
function solveShot(C, p, tx, tz, T, spin, margin) {
  let TT = T, best = null;
  for (let outer = 0; outer < 12; outer++) {
    let vx = (tx - p.x) / TT, vz = (tz - p.z) / TT, vy = (surfY(C, tx, tz) + C.r - p.y + 0.5 * C.g * TT * TT) / TT, f = null;
    for (let i = 0; i < 9; i++) {
      f = flight(C, p, { x: vx, y: vy, z: vz }, spin);
      const ex = tx - f.x, ez = tz - f.z;
      if (Math.abs(ex) + Math.abs(ez) < 0.04 && Math.abs(f.t - TT) < 0.05) break;
      vx += ex / Math.max(f.t, 0.2) * 0.9; vz += ez / Math.max(f.t, 0.2) * 0.9; vy += (TT - f.t) * C.g * 0.5;
    }
    best = { vx, vy, vz, f };
    if (f.yNet >= netHeightAt(C, f.xNet) + C.r + margin || f.yNet === 99) break;
    TT *= 1.07;
  }
  return best;
}

export class NetMatch {
  constructor(sport, cfg) {
    this.sport = sport; this.C = CFG[sport]; this.cfg = cfg; this.rng = makeRng(cfg.seed || 1234);
    const C = this.C; this.S = sport === 'tennis' ? SURF[(cfg.opts && cfg.opts.surface) || 'hard'] : { e: C.e || 0.7, carry: C.carry || 0.8, court: C.theme.court, out: C.theme.out };
    this.fmt = C.games[(cfg.opts && cfg.opts.len) || 'quick'] || C.games.quick;
    this.training = !!cfg.training; this.ai = AIP[clamp(cfg.diff | 0, 0, 5)];
    this.cam = new Cam({ cx: W / 2, hy: C.cam.hy, f: C.cam.f, d: C.cam.d, h: C.cam.h });
    this.toasts = new Toasts(); this.cd = new Countdown(2.5); this.cdBeep = (n) => Sound.sfx(n > 0 ? 'beep' : 'go');
    const look0 = resolveLook(cfg.me.look), look1 = resolveLook(cfg.opp.look);
    const mk = (id, look, name, attrs) => ({ id, look, name, attrs: attrs || { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 }, x: 0, z: 0, vx: 0, vz: 0, swing: null, cool: 0, energy: 1, face: 0, pose: 0, react: 0, tgt: null, code: (name || '').replace(/[^A-Za-z؀-ۿ]/g, '').slice(0, 3).toUpperCase() });
    this.p = [mk(0, look0, cfg.me.name, cfg.me.attrs), mk(1, look1, cfg.opp.name, null)];
    this.p[1].attrs = { power: 0.75, speed: 0.75, accuracy: 0.75, stamina: 0.9 };
    this.auto = !!cfg.auto;
    this.sc = { pts: [0, 0], games: [0, 0], sets: [0, 0] }; this.server = 0; this.pointNo = 0; this.history = [];
    this.st = { aces: [0, 0], winners: [0, 0], errors: [0, 0], longest: 0, top: 0, won: [0, 0] };
    this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, last: -1, bounces: 0, touches: 0, serve: false, netTouched: false, live: false, trail: [] };
    this.state = 'serve'; this.stT = 0; this.serveNo = 1; this.toss = null; this.msg = ''; this.rally = 0; this.rallyBest = 0; this.lastKmh = 0;
    this.time = 0; this.trainT = 90; this.done = false; this.result = null; this.endDelay = 1.2; this.camX = 0; this.shake = 0; this.flash = 0;
    this.seedLook = (cfg.seed || 1) & 0xffff;
    this.resetPoint(true);
  }

  // ------------------------------------------------------------------ rules / state
  isMine() { return this.server === 0; }
  boxFor(server, n) { // allowed landing box for a serve {x0,x1,z0,z1}
    const C = this.C, zn = C.L / 2, par = (this.sc.pts[0] + this.sc.pts[1] + (this.sport === 'tennis' ? this.sc.games[0] + this.sc.games[1] : 0)) % 2;
    if (this.sport === 'tt') return server === 0 ? { x0: -C.hw, x1: C.hw, z0: zn, z1: C.L } : { x0: -C.hw, x1: C.hw, z0: 0, z1: zn };
    // server stands on +x side when par==0 (own right court), serves into the diagonal half
    const xs = par === 0 ? 1 : -1, sx = -xs; // receiving box side
    const x0 = sx > 0 ? 0 : -C.hw, x1 = sx > 0 ? C.hw : 0;
    if (this.sport === 'tennis') return server === 0 ? { x0, x1, z0: zn, z1: zn + C.serveBox } : { x0, x1, z0: zn - C.serveBox, z1: zn };
    return server === 0 ? { x0, x1, z0: zn + 1.98, z1: C.L } : { x0, x1, z0: 0, z1: zn - 1.98 };
  }
  serverX(server) { const par = (this.sc.pts[0] + this.sc.pts[1] + (this.sport === 'tennis' ? this.sc.games[0] + this.sc.games[1] : 0)) % 2; return this.sport === 'tt' ? 0.15 : (par === 0 ? 1 : -1) * (this.sport === 'tennis' ? 1.6 : 0.9); }
  resetPoint(first) {
    const C = this.C, p0 = this.p[0], p1 = this.p[1], b = this.ball;
    const sx = this.serverX(this.server);
    p0.x = this.server === 0 ? sx : -(sx || 0) * 0.5; p0.z = C.startZ; p0.vx = p0.vz = 0; p0.swing = null;
    const oz = C.L - (this.sport === 'tt' ? -(C.startZ + C.L) + C.L : 0);
    p1.z = C.L - C.startZ; p1.x = this.server === 1 ? -sx : sx * 0.5; p1.vx = p1.vz = 0; p1.swing = null; if (oz) { /* keep lint quiet */ }
    b.live = false; b.serve = true; b.last = -1; b.bounces = 0; b.touches = 0; b.netTouched = false; b.vx = b.vy = b.vz = 0; b.spin = 0; b.trail.length = 0;
    this.state = 'serve'; this.stT = 0; this.toss = null; this.rally = 0; this.serveNo = 1;
    this.holdBall();
    this.p[this.server].swing = null; this.p[0].tgt = this.p[1].tgt = null;
  }
  holdBall() {
    const sp = this.p[this.server], dir = this.server === 0 ? 1 : -1, b = this.ball;
    b.x = sp.x + (this.server === 0 ? 0.35 : -0.35); b.z = sp.z + dir * 0.4; b.y = (this.C.tableY ? this.C.tableY + 0.35 : 1.0); b.vx = b.vy = b.vz = 0;
  }
  banner(str, color, size) { this.toasts.add(str, color, 1.5, size); }
  pointTo(w, reason) {
    if (this.state === 'point' || this.done) return;
    const b = this.ball; this.state = 'point'; this.stT = 0; b.live = false; this.pointWinner = w; this.pointReason = reason;
    if (this.training) { this.rallyBest = Math.max(this.rallyBest, this.rally); this.st.longest = Math.max(this.st.longest, this.rally); this.banner(t('hud.rally') + ' ' + num(this.rally), '#ffd23f'); this.rally = 0; Sound.sfx('groan'); return; }
    this.st.longest = Math.max(this.st.longest, this.rally);
    this.st.won[w]++;
    const loser = 1 - w, why = { ace: 'pt.ace', winner: 'pt.winner', out: 'pt.out', net: 'pt.net', fault: 'pt.fault', dfault: 'pt.dfault', error: 'pt.error' }[reason] || 'pt.winner';
    if (reason === 'ace') this.st.aces[w]++; else if (reason === 'winner') this.st.winners[w]++; else if (reason === 'out' || reason === 'net' || reason === 'dfault') this.st.errors[loser]++;
    this.banner(t(why), w === 0 ? '#7CFF8A' : '#ff8c7a', 46);
    Sound.sfx(w === 0 ? 'clap' : 'groan'); if (w === 0) vibrate(30, this.cfg.vibrate);
    const sc = this.sc, F = this.fmt, C = this.C;
    let gameDone = false, setDone = false;
    if (this.sport === 'tennis') {
      sc.pts[w]++;
      if (sc.pts[w] >= 4) { gameDone = true; sc.games[w]++; sc.pts = [0, 0]; this.server = 1 - this.server; if (sc.games[w] >= F.games) setDone = true; }
    } else {
      sc.pts[w]++; const a = sc.pts[w], o = sc.pts[1 - w], cap = F.pts + 4;
      if ((a >= F.pts && a - o >= 2) || a >= cap) { gameDone = true; sc.games[w]++; setDone = true; }
      if (this.sport === 'bad') this.server = w; else { const tot = sc.pts[0] + sc.pts[1]; const deuce = sc.pts[0] >= F.pts - 1 && sc.pts[1] >= F.pts - 1; if (deuce || tot % 2 === 0) this.server = 1 - this.server; }
    }
    if (setDone) {
      if (this.sport === 'tennis') { sc.sets[w]++; sc.games = [0, 0]; this.history.push(this.setLine()); } else { sc.sets[w]++; this.history.push([sc.pts[0], sc.pts[1]]); sc.pts = [0, 0]; sc.games = [sc.sets[0], sc.sets[1]]; }
      if (sc.sets[w] >= F.sets) { this.finish(w); return; }
      this.banner(w === 0 ? t('hud.setWin') : t('hud.setLoss'), '#ffd23f', 40);
    } else if (gameDone) this.banner(w === 0 ? t('hud.gameWin') : t('hud.gameLoss'), '#ffd23f', 36);
    if (C && gameDone && false) this.pointNo++;
  }
  setLine() { return [this.sc.games[0], this.sc.games[1]]; }
  finish(w) {
    this.done = true; const me = w === 0, st = this.st;
    const sets = this.sc.sets, sline = this.history.map((h) => h[0] + '-' + h[1]).join('  ');
    this.result = {
      won: me, place: me ? 1 : 2, n: 2, score: [sets[0], sets[1]], line: sline,
      rows: [['stat.points', num(st.won[0]) + ' - ' + num(st.won[1])], ['stat.aces', num(st.aces[0])], ['stat.winners', num(st.winners[0])], ['stat.errors', num(st.errors[0])], ['stat.rally', num(st.longest)], ['stat.topspeed', num(Math.round(st.top)) + ' km/h']],
      perf: clamp(st.won[0] / Math.max(1, st.won[0] + st.won[1]), 0, 1), record: null,
    };
    this.banner(me ? t('hud.victory') : t('hud.defeat'), me ? '#ffd23f' : '#ff8c7a', 56); Sound.sfx(me ? 'win' : 'lose'); Sound.sfx(me ? 'cheer' : 'groan');
  }

  // ------------------------------------------------------------------ shots
  startSwing(pl, shotId, aim, stickV) { if (pl.swing || pl.cool > 0) return false; pl.swing = { t: 0, shot: shotId, aim: aim == null ? 0 : aim, sy: stickV || 0, hit: false }; return true; }
  shotDef(id, y, pl) {
    const C = this.C; let sh = C.shots.find((s) => s.id === id) || C.shots[0];
    if (this.sport === 'tennis') {
      if (y > 2.15 && (id === 'drive' || id === 'top')) sh = Object.assign({ id: 'smash', k: 'shot.smash' }, C.extra.smash);
      else if (id === 'slice' && Math.abs(pl.z - (pl.id === 0 ? C.L / 2 : C.L / 2)) < 4.2) sh = Object.assign({ id: 'drop', k: 'shot.drop' }, C.extra.drop);
    } else if (this.sport === 'bad') {
      if (id === 'smash' && y < 1.5) sh = C.shots[3]; else if (id === 'smash' && y < 1.9) sh = Object.assign({}, sh, { T: 0.46, depth: 0.7 });
      if (y < 0.7 && (id === 'drive' || id === 'smash')) sh = C.shots[0];
    } else if (this.sport === 'tt') {
      if (id === 'smash' && y < C.tableY + 0.22) sh = C.shots[0];
    }
    return sh;
  }
  strike(pl, sw, q) {
    const C = this.C, b = this.ball, zn = C.L / 2, dir = pl.id === 0 ? 1 : -1, me = pl.id === 0 && !this.auto;
    const sh = this.shotDef(sw.shot, b.y, pl);
    const accF = me ? 1.5 - pl.attrs.accuracy : 1.1 - this.ai.q * 0.6 + 0.2, powF = me ? 0.92 + 0.16 * pl.attrs.power : 0.98 + 0.12 * (this.cfg.diff | 0) / 5;
    let aimX = sw.aim;
    const lim = C.hw - (this.sport === 'tt' ? 0.1 : 0.3);
    let tx = clamp(aimX * lim, -lim, lim);
    let dFrac = sh.depth; if (this.sport === 'bad' && sh.id === 'smash') dFrac = 0.55 + 0.25 * Math.abs(aimX);
    const span = zn - C.margin; let tz = zn + dir * (C.margin + dFrac * span);
    if (this.sport === 'tt') tz = zn + dir * (0.12 + dFrac * (zn - 0.2));
    const sig = (0.10 + (1 - q) * 1.15) * sh.err * accF * C.errScale;
    tx += this.rng.gauss() * sig; tz += dir * this.rng.gauss() * sig * 1.2;
    const tzBad = this.training && pl.id === 1;
    if (tzBad) { tx = clamp(tx, -lim, lim); tz = zn + dir * clamp(Math.abs(tz - zn), C.margin + 0.5, zn - C.margin - 0.3); }
    const dist = Math.sqrt((tx - b.x) * (tx - b.x) + (tz - b.z) * (tz - b.z));
    let T = sh.T ? sh.T : dist / (sh.v * powF);
    T = Math.max(T, 0.22);
    const margin = (sh.id === 'smash' ? 0.02 : 0.1) - (q < 0.35 ? (0.35 - q) * this.rng.range(0, 0.55) : 0);
    const p0 = { x: b.x, y: b.y, z: b.z };
    const sol = solveShot(C, p0, tx, tz, T, sh.spin, margin);
    let sp = Math.sqrt(sol.vx * sol.vx + sol.vy * sol.vy + sol.vz * sol.vz); const k = sp > C.vmax ? C.vmax / sp : 1;
    b.vx = sol.vx * k; b.vy = sol.vy * k; b.vz = sol.vz * k; b.spin = sh.spin * (0.7 + 0.3 * q);
    sp = sp * k; this.lastKmh = sp * 3.6; this.st.top = Math.max(this.st.top, pl.id === 0 ? this.lastKmh : 0);
    b.last = pl.id; b.bounces = 0; b.touches++; b.live = true; b.serve = false; b.netTouched = false; sw.hit = true; this.rally++;
    this.rallyBest = Math.max(this.rallyBest, this.rally);
    this.p[1 - pl.id].react = this.ai.react * (0.7 + 0.6 * this.rng());
    const snd = this.sport === 'tt' ? 'ballTable' : this.sport === 'bad' ? (sh.id === 'smash' ? 'smash' : 'pop') : (sh.id === 'smash' || sh.id === 'drive' ? 'hit' : 'hitSoft');
    Sound.sfx(snd); if (me) vibrate(12, this.cfg.vibrate);
    this.flash = sh.id === 'smash' ? 0.25 : 0;
  }
  doServe(sv, q, aim, stickY, long) {
    const C = this.C, b = this.ball, zn = C.L / 2, dir = sv === 0 ? 1 : -1, box = this.boxFor(sv, this.serveNo), prof = C.serves[Math.min(this.serveNo - 1, C.serves.length - 1)];
    let tx, tz;
    const cx = (box.x0 + box.x1) / 2, hwid = (box.x1 - box.x0) / 2 * 0.78;
    tx = cx + aim * hwid;
    if (this.sport === 'bad') { const lg = stickY > 0.4; tz = sv === 0 ? (lg ? C.L - 0.7 : zn + 2.45) : (lg ? 0.7 : zn - 2.45); }
    else if (this.sport === 'tennis') { const d = prof.depthIn; tz = sv === 0 ? box.z0 + C.serveBox * d : box.z1 - C.serveBox * d; }
    else { const d = prof.depthIn; tz = sv === 0 ? box.z0 + (box.z1 - box.z0) * d : box.z1 - (box.z1 - box.z0) * d; }
    const sig = (0.12 + (1 - q) * 1.3) * prof.err * C.errScale * (sv === 0 && !this.auto ? 1.5 - this.p[0].attrs.accuracy : 1.1 - this.ai.q * 0.6 + 0.2);
    tx += this.rng.gauss() * sig; tz += dir * this.rng.gauss() * sig * 1.1;
    const dist = Math.sqrt((tx - b.x) * (tx - b.x) + (tz - b.z) * (tz - b.z));
    let T = prof.T ? prof.T : dist / prof.v; T = Math.max(T, 0.3);
    const sol = solveShot(C, { x: b.x, y: b.y, z: b.z }, tx, tz, T, prof.spin || 0, q < 0.4 ? 0.0 : 0.07);
    b.vx = sol.vx; b.vy = sol.vy; b.vz = sol.vz; b.spin = prof.spin || 0; b.last = sv; b.bounces = 0; b.touches = 1; b.live = true; b.serve = true; b.netTouched = false;
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz); this.lastKmh = sp * 3.6; if (sv === 0) this.st.top = Math.max(this.st.top, this.lastKmh);
    this.state = 'rally'; this.rally = 1; this.toss = null; Sound.sfx(this.sport === 'tt' ? 'ballTable' : 'hit');
    this.p[sv].swing = { t: 0, shot: 'serve', aim: 0, sy: 0, hit: true }; this.p[1 - sv].react = this.ai.react * (0.7 + 0.6 * this.rng());
  }
  faultServe(reason) {
    if (this.sport === 'tennis' && this.serveNo === 1 && !this.training) {
      this.serveNo = 2; this.state = 'serve'; this.stT = 0; this.toss = null; this.ball.live = false; this.ball.serve = true; this.holdBall(); this.p[this.server].swing = null;
      this.banner(t('pt.fault'), '#ffb347', 40); Sound.sfx('groan'); return;
    }
    if (this.training) { this.state = 'serve'; this.stT = 0; this.toss = null; this.ball.live = false; this.holdBall(); this.rally = 0; return; }
    this.pointTo(1 - this.server, this.sport === 'tennis' ? 'dfault' : 'fault');
  }
  onLand(b) {
    const C = this.C, zn = C.L / 2, side = b.z < zn ? 0 : 1, hitter = b.last, inX = Math.abs(b.x) <= C.hw + 0.02, inZ = b.z >= -0.02 && b.z <= C.L + 0.02;
    const inB = inX && inZ;
    if (this.sport === 'tt' && b.y > C.tableY + 0.3) { /* not a table landing */ }
    if (b.serve && b.bounces === 0) { // first landing of a serve
      const box = this.boxFor(hitter, this.serveNo);
      const ok = b.x >= box.x0 - 0.02 && b.x <= box.x1 + 0.02 && b.z >= box.z0 - 0.02 && b.z <= box.z1 + 0.02;
      if (!ok) { this.faultServe(); return; }
    }
    if (!inB) { if (b.bounces === 0) this.pointTo(1 - hitter, b.netTouched ? 'net' : 'out'); else this.pointTo(hitter, 'winner'); return; }
    if (side === hitter && b.bounces === 0) { this.pointTo(1 - hitter, b.netTouched || (this.sport !== 'tt' && Math.abs(b.z - zn) < 2.2) ? 'net' : 'out'); return; }
    b.bounces++;
    if (this.sport === 'bad') { this.pointTo(hitter, b.touches === 1 ? 'ace' : 'winner'); Sound.sfx('thud'); return; }
    if (b.bounces >= 2) { this.pointTo(hitter, b.touches === 1 ? 'ace' : 'winner'); return; }
    // bounce
    const S = this.S; b.y = surfY(C, b.x, b.z) + C.r; b.vy = -b.vy * S.e * (1 - 0.08 * clamp(b.spin, -1.5, 1.5));
    const cf = S.carry * (1 + 0.1 * clamp(b.spin, -1.5, 1.5)); b.vx *= cf; b.vz *= cf; b.spin *= 0.55;
    Sound.sfx(this.sport === 'tt' ? 'ballTable' : 'bounce');
  }

  // ------------------------------------------------------------------ simulation
  contact(pl, dt) {
    const sw = pl.swing; if (!sw) return;
    sw.t += dt;
    if (sw.t > 0.34) { pl.swing = null; pl.cool = 0.12; return; }
    if (sw.hit || sw.t < 0.035 || sw.shot === 'serve') return;
    const C = this.C, b = this.ball; if (!b.live) return;
    if (b.last === pl.id) return;
    if (this.sport === 'tt' && b.bounces < 1) return;
    const bd = pl.id === 0 ? 1 : -1; if ((b.z - pl.z) * bd < -2.2) return;
    const dx = b.x - pl.x, dz = b.z - pl.z, d = Math.sqrt(dx * dx + dz * dz);
    const sp = pl.attrs.speed, reach = C.reach * (pl.id === 0 && !this.auto ? 0.95 + 0.2 * sp : 1.0) * (this.training && pl.id === 1 ? 1.6 : 1);
    if (d <= reach && b.y >= C.reachLo && b.y <= C.reachHi) {
      const tq = 1 - Math.min(Math.abs(sw.t - 0.11) / 0.17, 0.8), pq = 1 - Math.pow(d / reach, 2) * 0.9, hq = 1 - Math.min(Math.abs(b.y - C.hitY) / (C.reachHi - C.reachLo), 1) * 0.5;
      let q = pq * 0.45 + tq * 0.35 + hq * 0.2;
      if (pl.id === 1) q = clamp(this.ai.q * (0.85 + 0.2 * this.rng()), 0.15, 0.98);
      else if (this.auto) q = clamp(0.8 + 0.15 * this.rng(), 0.4, 1);
      if (pl.id === 1 && !this.training && this.rng() < this.ai.err) q *= 0.35;
      if (this.training && pl.id === 1) q = 0.97;
      this.strike(pl, sw, clamp(q, 0.05, 1));
    }
  }
  aiTarget(pl) { // predicted contact point for ball heading to pl
    const C = this.C, b = this.ball; const t0 = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, spin: b.spin };
    const dirz = pl.id === 1 ? 1 : -1, S = this.S; let bounced = b.bounces > 0, tt = 0;
    for (let i = 0; i < 360; i++) {
      physStep(C, t0, 1 / 60); tt += 1 / 60;
      const sy = surfY(C, t0.x, t0.z) + C.r;
      if (t0.vy < 0 && t0.y <= sy) { if (this.sport === 'bad') break; if (bounced && this.sport !== 'tt') break; bounced = true; t0.y = sy; t0.vy = -t0.vy * S.e; t0.vx *= S.carry; t0.vz *= S.carry; }
      const past = (t0.z - pl.z) * dirz > -0.2 * 0;
      const goodH = t0.vy < 0 && t0.y <= C.hitY + (this.sport === 'bad' ? 0.2 : 0.35) && (bounced || this.sport === 'bad');
      const beyond = (pl.id === 1 ? t0.z >= (this.sport === 'tt' ? C.L + 0.2 : C.L - 1.0) : t0.z <= (this.sport === 'tt' ? -0.2 : 1.0));
      if (this.sport === 'tt' && bounced && t0.vy > 0 && t0.y >= C.tableY + 0.18 && t0.vy < 2.2) break;
      if ((goodH && past) || beyond) break;
    }
    return { x: t0.x, z: t0.z, t: tt };
  }
  aiShot(pl) {
    const b = this.ball, r = this.rng, a = this.ai.aggr, y = b.y;
    if (this.sport === 'tennis') {
      if (y > 2.1 && r() < 0.8) return 'drive';
      const rr = r(); if (Math.abs(pl.x) > 3.4 && rr < 0.35) return 'lob';
      return rr < 0.3 + a * 0.35 ? 'drive' : rr < 0.7 ? 'top' : rr < 0.9 ? 'slice' : 'lob';
    }
    if (this.sport === 'bad') {
      if (y > 1.7 && r() < 0.25 + a) return 'smash';
      if (y < 0.9) return r() < 0.7 ? 'clear' : 'drop';
      const rr = r(); return rr < 0.35 ? 'clear' : rr < 0.6 ? 'drop' : rr < 0.85 ? 'drive' : 'smash';
    }
    const rr = r(); if (y > C_TT_SMASH(this.C) && rr < 0.2 + a * 0.6) return 'smash';
    return rr < 0.35 ? 'top' : rr < 0.65 ? 'drive' : rr < 0.85 ? 'chop' : 'top';
  }
  aiAim(pl) {
    const opp = this.p[1 - pl.id], r = this.rng, a = this.ai.aggr;
    const away = -Math.sign(opp.x - 0.01) || 1;
    if (this.training) return clamp((opp.x / (this.C.hw)) + r.range(-0.4, 0.4), -0.85, 0.85);
    return clamp(away * (0.3 + a * 0.8) * r.range(0.5, 1.1) + r.range(-0.25, 0.25), -0.95, 0.95);
  }
  thinkAI(pl, dt, isHome) {
    const C = this.C, b = this.ball, prof = this.ai, sp = C.pspeed * (this.training && pl.id === 1 ? 1.5 : 1) * (isHome ? 1 : 1) * (pl.id === 0 ? 1.15 : prof.speed);
    const dirTo = pl.id === 1 ? 1 : -1; let tx = 0, tz = pl.id === 0 ? C.startZ : C.L - C.startZ;
    let incoming = this.state === 'rally' && b.live && b.last !== pl.id;
    pl.react -= dt;
    if (incoming) {
      if (pl.react > 0 && pl.id === 1) incoming = false;
      else { pl.predT = (pl.predT || 0) - dt; if (!pl.tgt || pl.predT <= 0) { pl.tgt = this.aiTarget(pl); pl.predT = 0.12; } tx = pl.tgt.x; tz = pl.tgt.z; }
    } else { pl.tgt = null; tx = pl.id === 0 ? (this.p[1].x * -0.2) : (this.p[0].x * -0.2); }
    tx = clamp(tx, -C.xMax, C.xMax);
    const zlo = pl.id === 0 ? C.zMin : C.L - C.zMax, zhi = pl.id === 0 ? C.zMax : C.L - C.zMin;
    tz = clamp(tz, zlo, zhi);
    const dx = tx - pl.x, dz = tz - pl.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0.05) { const mv = Math.min(sp * dt, d); pl.x += dx / d * mv; pl.z += dz / d * mv; pl.vx = dx / d * sp * 0.5; pl.vz = dz / d * sp * 0.5; } else { pl.vx = pl.vz = 0; }
    // swing decision
    if (incoming && !pl.swing && pl.cool <= 0) {
      const ddx = b.x - pl.x, ddz = b.z - pl.z, dd = Math.sqrt(ddx * ddx + ddz * ddz), closing = (b.vx * ddx + b.vz * ddz) < 0;
      const need = dd < C.reach * (this.training && pl.id === 1 ? 1.4 : 1.12) && closing && b.y <= C.reachHi && (this.sport !== 'tt' || b.bounces >= 1);
      if (need) this.startSwing(pl, this.aiShot(pl), this.aiAim(pl), 0);
    }
    void dirTo;
  }
  update(dt, inp) {
    if (this.cd.active) { this.cd.update(dt, this.cdBeep); this.stT = 0; this.stepPlayersIdle(dt, inp); return; }
    this.time += dt; this.toasts.update(dt); this.shake = Math.max(0, this.shake - dt); this.flash = Math.max(0, this.flash - dt);
    if (this.done) return;
    if (this.training) { this.trainT -= dt; if (this.trainT <= 0) { this.finishTraining(); return; } }
    this.stT += dt;
    const p0 = this.p[0], p1 = this.p[1], C = this.C, b = this.ball;
    p0.cool -= dt; p1.cool -= dt;
    // --- player 0 control
    let sY = 0;
    if (this.auto) this.thinkAI(p0, dt, false);
    else {
      const ax = inp.axis(), eMul = 0.72 + 0.28 * p0.energy, sp = C.pspeed * (0.85 + 0.3 * p0.attrs.speed) * eMul;
      const mag = Math.sqrt(ax.x * ax.x + ax.y * ax.y); sY = ax.y;
      p0.vx = ax.x * sp; p0.vz = -ax.y * sp;
      p0.x = clamp(p0.x + p0.vx * dt, -C.xMax, C.xMax); p0.z = clamp(p0.z + p0.vz * dt, C.zMin, C.zMax);
      p0.energy = clamp(p0.energy - (mag > 0.6 ? 0.045 * (1.25 - p0.attrs.stamina) : -0.03) * dt, 0, 1);
      if (this.state !== 'point') {
        for (let i = 0; i < C.shots.length; i++) { const sh = C.shots[i]; if (inp.pressed(sh.key)) { if (this.state === 'rally') this.startSwing(p0, sh.id, ax.x, ax.y); } }
      }
    }
    // --- states
    if (this.state === 'serve') this.updateServe(dt, inp, sY);
    else if (this.state === 'rally') {
      if (!this.auto) { /* human handled above */ }
      if (p1.id === 1) this.thinkAI(p1, dt, false);
      const n = 2, h = dt / n;
      for (let s = 0; s < n && this.state === 'rally'; s++) this.ballStep(h);
      this.contact(p0, dt); this.contact(p1, dt);
      if (this.state === 'rally' && (this.stT > 14 || b.z > C.L + 12 || b.z < -12 || Math.abs(b.x) > 20 || b.y < -3)) this.pointTo(b.bounces > 0 ? b.last : 1 - b.last, b.bounces > 0 ? 'winner' : 'out');
    } else if (this.state === 'point') {
      if (this.training) { if (this.stT > 1.1) this.resetPoint(false); }
      else if (this.stT > 1.7 && !this.done) { this.resetPoint(false); }
      p0.swing && this.contact(p0, dt); p1.swing && this.contact(p1, dt);
      // ball keeps flying after the point for visual continuity
      if (b.y > 0.05 + (C.tableY || 0) || Math.abs(b.vy) > 0.5) { b.live = false; this.freeBall(dt); }
    }
    this.camX = lerp(this.camX, clamp(p0.x * 0.5, -3, 3), Math.min(1, dt * 4));
    // trail
    if (b.live) { b.trail.push([b.x, b.y, b.z]); if (b.trail.length > 9) b.trail.shift(); } else if (b.trail.length) b.trail.shift();
    if (this.state === 'rally') this.st.longest = Math.max(this.st.longest, this.rally);
    Sound.crowd(this.state === 'rally' ? 0.25 + Math.min(this.rally, 12) * 0.04 : 0.15);
  }
  stepPlayersIdle(dt, inp) { void inp; void dt; }
  freeBall(dt) {
    const b = this.ball, C = this.C; physStep(C, b, dt);
    const sy = surfY(C, b.x, b.z) + C.r; if (b.y <= sy) { b.y = sy; b.vy = Math.abs(b.vy) * 0.4 * (this.sport === 'bad' ? 0 : 1); b.vx *= 0.7; b.vz *= 0.7; if (Math.abs(b.vy) < 0.3) b.vy = 0; }
  }
  updateServe(dt, inp, sY) {
    const C = this.C, b = this.ball, sv = this.server, pl = this.p[sv], mine = sv === 0 && !this.auto;
    if (!this.toss) {
      this.holdBall();
      const wait = this.sport === 'tt' ? 0.7 : 0.9;
      if (mine) { if (inp.pressed('a') || inp.pressed('b') || inp.pressed('c') || inp.pressed('d')) { this.toss = { t: 0, vy0: C.tossV }; b.vy = C.tossV; Sound.sfx('swish'); } }
      else if (this.stT > wait + this.rng() * 0.8) { this.toss = { t: 0, vy0: C.tossV }; b.vy = C.tossV; }
      return;
    }
    const T = this.toss; T.t += dt; b.vy -= C.g * dt; b.y += b.vy * dt; b.x = pl.x + (sv === 0 ? 0.35 : -0.35);
    const apex = T.vy0 / C.g, swingNow = mine ? (inp.pressed('a') || inp.pressed('b') || inp.pressed('c') || inp.pressed('d')) : (T.t >= apex - 0.02 + (1 - this.ai.q) * 0.18);
    const floorY = (C.tableY || 0) + 0.55;
    if (swingNow || b.y <= floorY && b.vy < 0) {
      const dtApex = Math.abs(T.t - apex), q = clamp(1 - dtApex / 0.32, 0.15, 1) * (mine ? 1 : clamp(this.ai.q + 0.1, 0.4, 1));
      const aim = mine ? inp.axis().x : clamp(this.rng.range(-1, 1) * (0.5 + this.ai.aggr * 0.6), -0.9, 0.9);
      const qq = this.auto && sv === 0 ? 0.9 : q;
      this.doServe(sv, this.training && sv === 1 ? 0.97 : qq, aim, mine ? inp.axis().y : 0, false);
    }
    void sY;
  }
  ballStep(dt) {
    const b = this.ball, C = this.C, zn = C.L / 2, pz = b.z, py = b.y, px = b.x;
    physStep(C, b, dt);
    // net
    if (((pz < zn && b.z >= zn) || (pz > zn && b.z <= zn)) && Math.abs(b.x) <= C.netHW) {
      const f = (zn - pz) / (b.z - pz || 1e-6), yc = py + (b.y - py) * f, xc = px + (b.x - px) * f;
      if (yc - C.r < netHeightAt(C, xc)) {
        b.z = zn - Math.sign(b.vz || 1) * 0.02; b.vz *= -0.12; b.vx *= 0.3; b.vy = Math.min(b.vy, 0.5); b.netTouched = true; Sound.sfx('net');
        if (b.serve && this.sport === 'tennis') { b.serve = true; }
      }
    }
    // ground / table
    const sy = surfY(C, b.x, b.z) + C.r;
    if (b.vy < 0 && b.y <= sy) {
      if (this.sport === 'tt') {
        const onTable = sy > C.r + 0.1;
        if (!onTable) { b.y = sy; this.onFloorTT(b); return; }
      }
      b.y = sy; this.onLand(b);
    }
  }
  onFloorTT(b) { // ball hit the floor or fell off the table side
    if (b.bounces >= 1 || b.serve === false) { this.pointTo(b.bounces >= 1 ? b.last : 1 - b.last, b.bounces >= 1 ? 'winner' : (b.netTouched ? 'net' : 'out')); }
    else { if (b.serve) this.faultServe(); else this.pointTo(1 - b.last, 'out'); }
  }
  finishTraining() {
    this.done = true; const best = this.rallyBest;
    this.result = { won: best >= 8, place: best >= 8 ? 1 : 2, n: 2, score: [best, 0], line: '', rows: [['stat.rally', num(best)], ['stat.topspeed', num(Math.round(this.st.top)) + ' km/h']], perf: clamp(best / 25, 0, 1), record: { key: this.sport + '.rally', value: best, better: 'max', unit: '' }, training: true };
  }

  // ------------------------------------------------------------------ drawing
  P(x, y, z, o) { return this.cam.p(x, y, z, o); }
  line(ctx, x0, z0, x1, z1, w, col) { const a = this.P(x0, 0, z0), b = this.P(x1, 0, z1); ctx.strokeStyle = col || '#fff'; ctx.lineWidth = Math.max(w * (a.s + b.s) / 2, 1); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  drawBackdrop(ctx, t) {
    const C = this.C, cam = this.cam, S = this.S, far = this.P(0, 0, C.L + (this.sport === 'tt' ? 2.2 : 3.2)).y;
    vgrad(ctx, 0, 0, W, H, '#0a1020', C.theme.floor);
    crowd(ctx, 0, 0, W, Math.max(60, far - 34), { rows: this.sport === 'tt' ? 3 : 5, seed: this.seedLook + (this.sport === 'tennis' ? 1 : this.sport === 'bad' ? 2 : 3), t, excite: this.state === 'point' && this.pointWinner === 0 ? 1 : 0.15, dark: this.sport === 'bad' ? 0.55 : this.sport === 'tt' ? 0.6 : 0.2 });
    // advertising boards (original, generic names)
    const by = far - 34, bh = 28, names = this.sport === 'tennis' ? ['WORLD SPORTS', 'H&H ARENA', 'PERSIAN CUP', 'WSC'] : this.sport === 'bad' ? ['WSC BADMINTON', 'H&H', 'FEATHER CUP'] : ['WSC TABLE TENNIS', 'H&H', 'SPIN CUP'];
    const cols = ['#12306a', '#0b5a4a', '#6a1a2a', '#3a2a7a'], seg = W / (names.length * 2);
    for (let i = 0; i < names.length * 2; i++) { ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(i * seg, by, seg + 1, bh); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(i * seg, by, seg + 1, bh * 0.35); text(ctx, names[i % names.length], i * seg + seg / 2, by + bh / 2 + 1, { size: 15, weight: '900', color: 'rgba(255,255,255,.92)' }); }
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, by + bh, W, 6);
    // floor / surround
    const o = C.ow + (this.sport === 'tt' ? 0.9 : 2.4), z0 = -6.5, z1 = C.L + (this.sport === 'tt' ? 2.2 : 3.2);
    const fl = S.out; ctx.fillStyle = fl; ctx.fillRect(0, by + bh + 6, W, H);
    const g = ctx.createLinearGradient(0, by + bh, 0, H); g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.25)'); ctx.fillStyle = g; ctx.fillRect(0, by + bh + 6, W, H);
    if (this.sport === 'tt') { quad3(ctx, cam, [[-2.4, 0, -4], [2.4, 0, -4], [2.4, 0, C.L + 4], [-2.4, 0, C.L + 4]], 'rgba(30,60,120,.22)'); }
    void o; void z0; void z1; void t;
  }
  drawCourt(ctx) {
    const C = this.C, S = this.S, cam = this.cam, L = C.L, hw = C.hw, ow = C.ow, zn = L / 2;
    if (this.sport === 'tt') {
      const ty = C.tableY, hh = 0.03;
      // legs + shadow
      quad3(ctx, cam, [[-hw, 0, 0.1], [hw, 0, 0.1], [hw, 0, L - 0.1], [-hw, 0, L - 0.1]], 'rgba(0,0,0,.35)');
      quad3(ctx, cam, [[-hw, ty, 0], [hw, ty, 0], [hw, ty, L], [-hw, ty, L]], S.court, '#0c2a5a');
      quad3(ctx, cam, [[-hw, ty, 0], [hw, ty, 0], [hw, ty - hh, 0], [-hw, ty - hh, 0]], '#0f3d80');
      const a = this.P(-hw, ty, 0), b = this.P(hw, ty, 0), c = this.P(hw, ty, L), d = this.P(-hw, ty, L);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.4, 0.02 * a.s); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.stroke();
      const m0 = this.P(0, ty, 0), m1 = this.P(0, ty, L); ctx.lineWidth = Math.max(1, 0.01 * a.s); ctx.beginPath(); ctx.moveTo(m0.x, m0.y); ctx.lineTo(m1.x, m1.y); ctx.stroke();
      [[-hw + 0.1, 0.2], [hw - 0.1, 0.2], [-hw + 0.1, L - 0.2], [hw - 0.1, L - 0.2]].forEach((l) => { const p0 = this.P(l[0], ty - hh, l[1]), p1 = this.P(l[0], 0, l[1]); ctx.strokeStyle = '#1b2438'; ctx.lineWidth = Math.max(2, 0.05 * p0.s); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); });
      return;
    }
    // playing surface + lines
    quad3(ctx, cam, [[-ow - 2.2, 0, -3.2], [ow + 2.2, 0, -3.2], [ow + 2.2, 0, L + 3.2], [-ow - 2.2, 0, L + 3.2]], S.out);
    quad3(ctx, cam, [[-ow, 0, 0], [ow, 0, 0], [ow, 0, L], [-ow, 0, L]], S.court);
    // light bands (stripes) for depth
    for (let i = 0; i < 6; i++) { if (i % 2) continue; const z0 = L / 6 * i, z1 = L / 6 * (i + 1); quad3(ctx, cam, [[-ow, 0, z0], [ow, 0, z0], [ow, 0, z1], [-ow, 0, z1]], 'rgba(255,255,255,.045)'); }
    const lw = this.sport === 'tennis' ? 0.07 : 0.04;
    if (this.sport === 'tennis') {
      this.line(ctx, -ow, 0, ow, 0, lw); this.line(ctx, -ow, L, ow, L, lw);
      this.line(ctx, -hw, 0, -hw, L, lw); this.line(ctx, hw, 0, hw, L, lw); this.line(ctx, -ow, 0, -ow, L, lw); this.line(ctx, ow, 0, ow, L, lw);
      this.line(ctx, -hw, zn - C.serveBox, hw, zn - C.serveBox, lw); this.line(ctx, -hw, zn + C.serveBox, hw, zn + C.serveBox, lw); this.line(ctx, 0, zn - C.serveBox, 0, zn + C.serveBox, lw);
      this.line(ctx, 0, 0, 0, 0.25, lw); this.line(ctx, 0, L, 0, L - 0.25, lw);
    } else {
      this.line(ctx, -ow, 0, ow, 0, lw); this.line(ctx, -ow, L, ow, L, lw); this.line(ctx, -ow, 0, -ow, L, lw); this.line(ctx, ow, 0, ow, L, lw); this.line(ctx, -hw, 0, -hw, L, lw); this.line(ctx, hw, 0, hw, L, lw);
      this.line(ctx, -ow, zn - 1.98, ow, zn - 1.98, lw); this.line(ctx, -ow, zn + 1.98, ow, zn + 1.98, lw);
      this.line(ctx, 0, 0, 0, zn - 1.98, lw); this.line(ctx, 0, zn + 1.98, 0, L, lw);
      this.line(ctx, -ow, 0.76, ow, 0.76, lw); this.line(ctx, -ow, L - 0.76, ow, L - 0.76, lw);
    }
  }
  drawNet(ctx) {
    const C = this.C, zn = C.L / 2, hw = C.netHW, nh = (x) => netHeightAt(C, x), ty = C.tableY || 0;
    const pts = []; for (let i = 0; i <= 12; i++) { const x = -hw + (2 * hw) * i / 12; pts.push([x, nh(x)]); }
    ctx.beginPath(); pts.forEach((p, i) => { const q = this.P(p[0], ty + p[1], zn); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
    for (let i = pts.length - 1; i >= 0; i--) { const q = this.P(pts[i][0], ty + (this.sport === 'tt' ? 0.0 : 0.0), zn); ctx.lineTo(q.x, q.y); }
    ctx.closePath(); ctx.fillStyle = this.sport === 'tt' ? 'rgba(230,240,255,.35)' : 'rgba(235,240,250,.22)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1;
    const topL = this.P(-hw, ty + nh(-hw), zn), botL = this.P(-hw, ty, zn), botR = this.P(hw, ty, zn);
    const cols = this.sport === 'tt' ? 16 : 34;
    for (let i = 0; i <= cols; i++) { const x = -hw + 2 * hw * i / cols; const a = this.P(x, ty + nh(x), zn), b = this.P(x, ty, zn); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    const rows = this.sport === 'tt' ? 2 : 5; for (let j = 1; j < rows; j++) { ctx.beginPath(); pts.forEach((p, i) => { const q = this.P(p[0], ty + p[1] * (1 - j / rows), zn); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke(); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, 0.03 * topL.s); ctx.beginPath(); pts.forEach((p, i) => { const q = this.P(p[0], ty + p[1], zn); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.stroke();
    [-hw, hw].forEach((x) => { const a = this.P(x, ty + nh(x) + 0.02, zn), b = this.P(x, ty, zn); ctx.strokeStyle = this.sport === 'tt' ? '#222a3a' : '#1c2433'; ctx.lineWidth = Math.max(2.5, 0.06 * a.s); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
    void botL; void botR;
  }
  racket(ctx, h, ang, s, col, side) {
    const C = this.C; ctx.save(); ctx.translate(h.x, h.y);
    const rot = Math.atan2(Math.cos(ang), side * Math.sin(ang)); // direction of forearm extended
    ctx.rotate(rot - Math.PI / 2 * 0 + 0); ctx.rotate(-Math.PI / 2 + Math.PI / 2);
    ctx.restore();
    const dx = side * Math.sin(ang), dy = Math.cos(ang), n = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / n, uy = dy / n;
    ctx.save(); ctx.lineCap = 'round';
    if (this.sport === 'tt') { // paddle
      const hx = h.x + ux * 4 * s, hy = h.y + uy * 4 * s; ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3.5 * s; ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(hx + ux * 14 * s, hy + uy * 14 * s); ctx.stroke();
      ctx.translate(hx + ux * 30 * s, hy + uy * 30 * s); ctx.rotate(Math.atan2(uy, ux)); ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, 19 * s, 17 * s, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 1.5 * s; ctx.stroke();
    } else {
      const len = this.sport === 'bad' ? 56 : 52, hd = this.sport === 'bad' ? 24 : 28, hw2 = this.sport === 'bad' ? 14 : 19;
      ctx.strokeStyle = '#222'; ctx.lineWidth = 3.2 * s; ctx.beginPath(); ctx.moveTo(h.x - ux * 4 * s, h.y - uy * 4 * s); ctx.lineTo(h.x + ux * len * 0.55 * s, h.y + uy * len * 0.55 * s); ctx.stroke();
      ctx.translate(h.x + ux * (len * 0.55 + hd * 0.95) * s, h.y + uy * (len * 0.55 + hd * 0.95) * s); ctx.rotate(Math.atan2(uy, ux));
      ctx.strokeStyle = col; ctx.lineWidth = 2.6 * s; ctx.beginPath(); ctx.ellipse(0, 0, hd * s, hw2 * s, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 0.8 * s; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(-hd * s * 0.9, i * hw2 * s / 3.4); ctx.lineTo(hd * s * 0.9, i * hw2 * s / 3.4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i * hd * s / 3.4, -hw2 * s * 0.9); ctx.lineTo(i * hd * s / 3.4, hw2 * s * 0.9); ctx.stroke(); }
    }
    ctx.restore(); void C;
  }
  drawPlayer(ctx, pl, t) {
    const C = this.C, near = pl.id === 0, sp = this.P(pl.x, 0, pl.z), s = sp.s * C.pH / 160;
    if (near && this.sport === 'tt') { return this.drawTTNear(ctx, pl, t); }
    const gy = sp.y + (this.sport === 'tt' ? 0 : 0);
    shadow(ctx, sp.x, gy, 30 * s * 1.6, 9 * s * 1.6, 0.35);
    const mv = Math.min(1, Math.sqrt(pl.vx * pl.vx + pl.vz * pl.vz) / 3), ph = t * 9 + pl.id * 2;
    const sw = pl.swing ? clamp(pl.swing.t / 0.3, 0, 1) : 0;
    let a, e;
    if (pl.swing) { const k = sw < 0.35 ? sw / 0.35 : 1; const fk = sw < 0.35 ? 0 : (sw - 0.35) / 0.65; a = lerp(0.35, 1.7, k) + (-2.3) * fk * (1 - 0.2 * fk); e = lerp(0.5, 0.2, k); if (pl.swing.shot === 'serve') { a = lerp(2.6, 0.2, sw); e = 0.3; } }
    else { a = 0.45 + Math.sin(ph) * 0.06 * mv; e = 0.9; }
    const serving = this.state === 'serve' && this.server === pl.id && !pl.swing;
    if (serving) { a = this.toss ? 2.5 : 0.8; e = 0.3; }
    const other = [0.25 + Math.sin(ph + 3) * 0.2 * mv, 0.5];
    const pose = { crouch: 0.15 + 0.1 * mv + (pl.swing ? 0.12 : 0), spread: 0.35 + 0.25 * mv, stepL: Math.max(0, Math.sin(ph)) * mv, stepR: Math.max(0, -Math.sin(ph)) * mv, tilt: (near ? -1 : 1) * clamp(pl.vx * 0.012, -0.12, 0.12) + (pl.swing ? 0.08 * Math.sin(sw * 3) : 0), twist: pl.swing ? Math.sin(sw * Math.PI) * 0.8 * (near ? 1 : -1) : 0 };
    if (near) { pose.armR = [a, e]; pose.armL = other; } else { pose.armL = [a, e]; pose.armR = other; }
    const J = personFB(ctx, { x: sp.x, y: gy, s, look: pl.look, back: near, pose });
    const hand = near ? J.handR : J.handL, side = near ? 1 : -1, ang = a + e;
    this.racket(ctx, hand, ang, s, near ? '#e8e8e8' : '#d6d6d6', side);
    pl.pose = a;
  }
  drawTTNear(ctx, pl, t) {
    const sp = this.P(pl.x, 0, pl.z), s = sp.s * 1.75 / 160; const sw = pl.swing ? clamp(pl.swing.t / 0.3, 0, 1) : 0;
    const hx = sp.x + 40 + (pl.swing ? Math.sin(sw * Math.PI) * -70 : 0), hy = H - 40 - (pl.swing ? Math.sin(sw * Math.PI) * 40 : 0) + Math.sin(t * 3) * 3;
    ctx.save(); ctx.strokeStyle = shade(pl.look.skin, -0.05); ctx.lineWidth = 34; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(hx + 90, H + 30); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = pl.look.shirt; ctx.lineWidth = 46; ctx.beginPath(); ctx.moveTo(hx + 150, H + 60); ctx.lineTo(hx + 70, hy + 60); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.arc(hx, hy, 17, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(hx - 10, hy - 26); ctx.rotate(-0.25 - (pl.swing ? sw * 0.5 : 0)); ctx.fillStyle = '#c1272d'; ctx.beginPath(); ctx.ellipse(0, -12, 34, 31, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#c9a063'; ctx.fillRect(-4, 14, 8, 22); ctx.restore();
    void s;
  }
  drawBall(ctx) {
    const C = this.C, b = this.ball, ty = C.tableY || 0;
    // shadow
    const gs = this.P(b.x, surfY(C, b.x, b.z), b.z), hgt = Math.max(0, b.y - surfY(C, b.x, b.z)), a = clamp(0.5 - hgt * 0.06, 0.12, 0.5);
    shadow(ctx, gs.x, gs.y, Math.max(2.5, C.r * gs.s * 2.2), Math.max(1.2, C.r * gs.s * 0.9), a);
    // trail
    for (let i = 1; i < b.trail.length; i++) { const p0 = this.P(b.trail[i - 1][0], b.trail[i - 1][1], b.trail[i - 1][2]), p1 = this.P(b.trail[i][0], b.trail[i][1], b.trail[i][2]); ctx.strokeStyle = 'rgba(255,255,255,' + (i / b.trail.length * 0.35) + ')'; ctx.lineWidth = Math.max(1.5, C.r * p1.s * 1.4 * i / b.trail.length); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
    const p = this.P(b.x, b.y, b.z), rr = Math.max(this.sport === 'bad' ? 4.2 : 3.2, C.r * p.s * (this.sport === 'tt' ? 1.6 : 1.5));
    if (this.sport === 'bad') { // shuttlecock oriented along its velocity
      const ang = b.live ? Math.atan2(-(b.vy), b.vx * (this.cam.f / (b.z + this.cam.d))) : -Math.PI / 2 * 0 + 1.2;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(b.live ? Math.atan2(b.vy * -1, (b.vz > 0 ? -1 : 1) * Math.max(0.5, Math.abs(b.vz) * 0.4)) * 0 + (b.vy < 0 ? 1.2 : -0.9) * (b.vz >= 0 ? 1 : -1) : 0.3);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#b8c0d0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(rr * 1.4, 0); ctx.lineTo(-rr * 2.8, -rr * 1.5); ctx.lineTo(-rr * 2.8, rr * 1.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c75b3a'; ctx.beginPath(); ctx.arc(rr * 1.4, 0, rr * 0.7, 0, TAU); ctx.fill(); ctx.restore(); void ang; return;
    }
    const g = ctx.createRadialGradient(p.x - rr * 0.35, p.y - rr * 0.35, rr * 0.1, p.x, p.y, rr);
    g.addColorStop(0, '#fff'); g.addColorStop(0.3, C.ballColor); g.addColorStop(1, shade(C.ballColor, -0.4)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.fill();
    void ty;
  }
  drawHUD(ctx, inp) {
    const C = this.C, sc = this.sc, p = this.p;
    // scoreboard (top-left)
    const bw = 232, bh = 62; panel(ctx, 12, 12, bw, bh, '#0b1020', 10);
    const tennis = this.sport === 'tennis';
    for (let i = 0; i < 2; i++) {
      const y = 12 + 8 + i * 26;
      ctx.fillStyle = i === 0 ? '#ff9a2e' : '#4aa3ff'; ctx.fillRect(18, y + 2, 4, 18);
      text(ctx, p[i].code || (i ? 'OPP' : 'YOU'), 28, y + 11, { size: 15, align: 'left', weight: '900' });
      if (this.server === i) { ctx.fillStyle = '#d9f23c'; ctx.beginPath(); ctx.arc(78, y + 11, 4, 0, TAU); ctx.fill(); }
      const cells = tennis ? [sc.sets[i], sc.games[i], ['0', '15', '30', '40'][Math.min(sc.pts[i], 3)]] : [sc.sets[i], sc.pts[i]];
      cells.forEach((c, k) => { const cx = 12 + bw - 14 - (cells.length - 1 - k) * 40; ctx.fillStyle = k === cells.length - 1 ? '#ffd23f' : 'rgba(255,255,255,.1)'; rrect(ctx, cx - 18, y, 36, 22, 5); ctx.fill(); text(ctx, num(c), cx, y + 11, { size: 15, weight: '900', color: k === cells.length - 1 ? '#111' : '#fff' }); });
    }
    if (this.training) { panel(ctx, 12, 82, 232, 30, '#0b1020', 10); text(ctx, t('hud.rally') + ': ' + num(this.rally) + '   ' + t('hud.best') + ': ' + num(this.rallyBest), 128, 97, { size: 14 }); text(ctx, num(Math.ceil(this.trainT)) + 's', W / 2, 24, { size: 22, stroke: 'rgba(0,0,0,.6)' }); }
    // speed readout
    if (this.lastKmh > 0) { pill(ctx, W / 2 - 52, 12, 104, 26, '#0b1020'); text(ctx, num(Math.round(this.lastKmh)) + ' km/h', W / 2, 26, { size: 14, color: '#d9f23c' }); }
    // energy
    bar(ctx, 14, 80 + (this.training ? 38 : 0), 110, 7, p[0].energy, '#7CFF8A');
    // controls
    if (!this.auto) {
      stick(ctx, inp, 120, 420, 74);
      const lay = [[860, 440, 48], [756, 420, 40], [868, 334, 40], [770, 322, 36]], cols = ['#ff9a2e', '#2aa7ff', '#7c5cff', '#2ecf7a'];
      C.shots.forEach((sh, i) => { const L = lay[i]; const label = this.state === 'serve' && this.server === 0 && i === 0 ? t('shot.serve') : t(sh.k); button(ctx, inp, sh.key, L[0], L[1], L[2], label, cols[i], { size: L[2] > 44 ? 14 : 12, cool: p[0].cool > 0 ? p[0].cool / 0.12 : 0 }); });
      if (this.state === 'serve' && this.server === 0 && !this.toss) text(ctx, t('hud.tapServe'), W / 2, H - 46, { size: 20, stroke: 'rgba(0,0,0,.65)' });
      else if (this.state === 'serve' && this.server === 0 && this.toss) text(ctx, t('hud.tapHit'), W / 2, H - 46, { size: 20, color: '#d9f23c', stroke: 'rgba(0,0,0,.65)' });
    } else text(ctx, 'AUTO', W / 2, H - 20, { size: 14, color: 'rgba(255,255,255,.5)' });
  }
  draw(ctx, inp, t0) {
    const C = this.C; this.cam.x = this.camX;
    ctx.save(); if (this.shake > 0) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    this.drawBackdrop(ctx, t0); this.drawCourt(ctx);
    // far player, net, ball, near player
    this.drawPlayer(ctx, this.p[1], t0); this.drawNet(ctx);
    const nearFirst = this.ball.z > this.p[0].z + 0.4;
    if (nearFirst) this.drawBall(ctx); this.drawPlayer(ctx, this.p[0], t0); if (!nearFirst) this.drawBall(ctx);
    ctx.restore();
    if (this.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + this.flash * 0.5 + ')'; ctx.fillRect(0, 0, W, H); }
    vignette(ctx, W, H, 0.35);
    this.drawHUD(ctx, inp); this.toasts.draw(ctx, 200); this.cd.draw(ctx, 220);
    void C;
  }
}
function C_TT_SMASH(C) { return (C.tableY || 0) + 0.3; }
