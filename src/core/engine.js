// Game engine: fixed-step loop, logical 960x540 canvas, multi-touch input (buttons / stick / areas / swipes / taps),
// keyboard fallback (also used by automated tests) and shared HUD drawing helpers.
import { clamp } from './util.js';
import { text, rrect, FONT } from './draw.js';
import { t as tr, getLang } from './i18n.js';

export const W = 960, H = 540;
let MIRROR = false;
export function setMirror(v) { MIRROR = !!v; }
export const mx = (x) => (MIRROR ? W - x : x);

export class Input {
  constructor() { this.zones = []; this.nz = []; this.reset(); this.sens = 1; }
  reset() {
    this.held = {}; this.edge = {}; this.rel = {}; this.ptrs = {}; this.swipes = []; this.taps = [];
    this.kstick = { x: 0, y: 0 }; this.stick = { x: 0, y: 0 }; this.keys = {};
    this.ptrStick = null; this.holdT = {};
  }
  // ---- zone registration (called from match.draw each frame) ----
  zone(id, x, y, w, h, kind) { this.nz.push({ id, x, y, w, h, kind: kind || 'btn' }); return !!this.held[id]; }
  circ(id, cx, cy, r, kind) { this.nz.push({ id, x: cx - r, y: cy - r, w: r * 2, h: r * 2, kind: kind || 'btn', round: true }); return !!this.held[id]; }
  swap() { this.zones = this.nz; this.nz = []; }
  _hit(x, y) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (z.round) { const cx = z.x + z.w / 2, cy = z.y + z.h / 2, r = z.w / 2 + 6; if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) return z; }
      else if (x >= z.x - 4 && x <= z.x + z.w + 4 && y >= z.y - 4 && y <= z.y + z.h + 4) return z;
    }
    return null;
  }
  // ---- queries used by matches ----
  down(id) { return !!this.held[id]; }
  pressed(id) { if (this.edge[id]) { this.edge[id] = false; return true; } return false; }
  released(id) { const v = this.rel[id]; if (v != null) { delete this.rel[id]; return v; } return 0; }
  heldFor(id) { return this.held[id] ? this.holdT[id] || 0 : 0; }
  axis() { const a = this.ptrStick ? this.stick : this.kstick; return { x: a.x, y: a.y }; }
  takeSwipes() { const s = this.swipes; this.swipes = []; return s; }
  takeTaps() { const s = this.taps; this.taps = []; return s; }
  area(id) { for (const k in this.ptrs) { const p = this.ptrs[k]; if (p.area === id) return p; } return null; }
  anyPtr() { for (const k in this.ptrs) return this.ptrs[k]; return null; }
  tick(dt) { for (const k in this.held) if (this.held[k]) this.holdT[k] = (this.holdT[k] || 0) + dt; }
  // ---- raw events (logical coords) ----
  pdown(id, x, y) {
    const z = this._hit(x, y);
    const p = { id, x, y, sx: x, sy: y, t0: performance.now(), area: null, zone: null };
    if (z) {
      if (z.kind === 'stick') { p.stick = { cx: z.x + z.w / 2, cy: z.y + z.h / 2, r: Math.min(z.w, z.h) / 2 }; if (!this.ptrStick) this.ptrStick = id; this._stick(p); }
      else if (z.kind === 'area') { p.area = z.id; }
      else { p.zone = z.id; this.held[z.id] = true; this.edge[z.id] = true; this.holdT[z.id] = 0; }
    }
    this.ptrs[id] = p;
  }
  _stick(p) {
    const s = p.stick; let dx = (p.x - s.cx) / s.r, dy = (p.y - s.cy) / s.r;
    const m = Math.sqrt(dx * dx + dy * dy); if (m > 1) { dx /= m; dy /= m; }
    const dz = 0.12, mm = Math.sqrt(dx * dx + dy * dy);
    if (mm < dz) { dx = 0; dy = 0; }
    this.stick = { x: dx, y: dy };
  }
  pmove(id, x, y) { const p = this.ptrs[id]; if (!p) return; p.x = x; p.y = y; if (p.stick && this.ptrStick === id) this._stick(p); }
  pup(id, x, y) {
    const p = this.ptrs[id]; if (!p) return;
    p.x = x; p.y = y;
    const dt = performance.now() - p.t0;
    if (p.zone) { this.rel[p.zone] = this.holdT[p.zone] || 0.01; this.held[p.zone] = false; this.holdT[p.zone] = 0; }
    else if (p.stick) { if (this.ptrStick === id) { this.ptrStick = null; this.stick = { x: 0, y: 0 }; } }
    else {
      const dx = x - p.sx, dy = y - p.sy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 28 && dt < 700) this.swipes.push({ dx, dy, x0: p.sx, y0: p.sy, x1: x, y1: y, dt, area: p.area, v: d / Math.max(dt, 16) * 1000 });
      else if (d <= 28) this.taps.push({ x, y, dt, area: p.area });
    }
    delete this.ptrs[id];
  }
  pcancel() { for (const k in this.ptrs) this.pup(k, this.ptrs[k].x, this.ptrs[k].y); this.held = {}; this.stick = { x: 0, y: 0 }; this.ptrStick = null; }
  // ---- keyboard (desktop / tests) ----
  key(code, down) {
    this.keys[code] = down;
    const k = this.keys;
    this.kstick = { x: (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0), y: (k.ArrowDown || k.KeyS ? 1 : 0) - (k.ArrowUp || k.KeyW ? 1 : 0) };
    const map = { KeyZ: 'a', KeyJ: 'a', Space: 'a', KeyX: 'b', KeyK: 'b', KeyC: 'c', KeyL: 'c', KeyV: 'd', KeyU: 'd', KeyB: 'e', KeyN: 'f' };
    const id = map[code];
    if (id) {
      if (down && !this.held[id]) { this.edge[id] = true; this.holdT[id] = 0; }
      if (!down && this.held[id]) this.rel[id] = this.holdT[id] || 0.01;
      this.held[id] = down;
    }
  }
}

// ------------------------------------------------------------------ HUD helpers
export function bar(ctx, x, y, w, h, frac, color, bg) {
  frac = clamp(frac, 0, 1);
  rrect(ctx, x, y, w, h, h / 2); ctx.fillStyle = bg || 'rgba(0,0,0,.55)'; ctx.fill();
  if (frac > 0.005) { rrect(ctx, x + 1, y + 1, Math.max((w - 2) * frac, h - 2), h - 2, (h - 2) / 2); ctx.fillStyle = color; ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.22)'; rrect(ctx, x + 1, y + 1, Math.max((w - 2) * frac, h - 2), (h - 2) / 2, (h - 2) / 4); ctx.fill(); }
}
export function pill(ctx, x, y, w, h, bg, alpha) { ctx.save(); ctx.globalAlpha = alpha == null ? 0.72 : alpha; rrect(ctx, x, y, w, h, h / 2); ctx.fillStyle = bg || '#0b1020'; ctx.fill(); ctx.restore(); }
export function panel(ctx, x, y, w, h, bg, r) { ctx.save(); ctx.globalAlpha = 0.78; rrect(ctx, x, y, w, h, r == null ? 12 : r); ctx.fillStyle = bg || '#0b1020'; ctx.fill(); ctx.restore(); }

// on-screen button. Returns true while held.
export function button(ctx, inp, id, cx, cy, r, label, color, o) {
  o = o || {};
  const held = inp.circ(id, MIRROR && !o.fixed ? W - cx : cx, cy, r, 'btn');
  cx = MIRROR && !o.fixed ? W - cx : cx;
  ctx.save();
  ctx.globalAlpha = o.dim ? 0.35 : 0.88;
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
  g.addColorStop(0, held ? color : '#ffffff55'); g.addColorStop(1, color);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, held ? r * 0.93 : r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.stroke();
  ctx.restore();
  text(ctx, label, cx, cy + 1, { size: o.size || Math.max(12, r * 0.42), shadow: true, weight: '900' });
  if (o.cool != null && o.cool > 0) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(o.cool, 0, 1)); ctx.closePath(); ctx.fill(); ctx.restore(); }
  return held;
}
export function stick(ctx, inp, cx, cy, r) {
  cx = MIRROR ? W - cx : cx;
  inp.circ('stick', cx, cy, r * 1.25, 'stick');
  const a = inp.ptrStick ? inp.stick : inp.kstick;
  ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.85; ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
  const kx = cx + a.x * r * 0.62, ky = cy + a.y * r * 0.62;
  const g = ctx.createRadialGradient(kx - 6, ky - 8, 2, kx, ky, r * 0.5); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#ff9a2e');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(kx, ky, r * 0.42, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
// big centered banner text with fade (toasts). o = {t, dur, str, color}
export class Toasts {
  constructor() { this.list = []; }
  add(str, color, dur, size) { this.list.push({ str, color: color || '#fff', t: 0, dur: dur || 1.4, size: size || 44 }); if (this.list.length > 3) this.list.shift(); }
  update(dt) { this.list.forEach((x) => { x.t += dt; }); this.list = this.list.filter((x) => x.t < x.dur); }
  draw(ctx, y) {
    this.list.forEach((x, i) => {
      const k = x.t / x.dur, a = k < 0.12 ? k / 0.12 : k > 0.75 ? (1 - k) / 0.25 : 1, sc = k < 0.12 ? 0.7 + 0.3 * (k / 0.12) : 1;
      ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.translate(W / 2, (y || 190) + i * 50); ctx.scale(sc, sc);
      text(ctx, x.str, 0, 0, { size: x.size, color: x.color, stroke: 'rgba(0,0,0,.65)', strokeW: 6, weight: '900' });
      ctx.restore();
    });
  }
}
// "3 2 1 GO" countdown controller
export class Countdown {
  constructor(sec) { this.t = sec || 3; this.last = 99; }
  get active() { return this.t > 0; }
  update(dt, onBeep) { if (this.t <= 0) return; this.t -= dt; const n = Math.ceil(this.t); if (n !== this.last) { this.last = n; if (onBeep) onBeep(n); } }
  draw(ctx, y) {
    if (this.t <= 0) return;
    const n = Math.ceil(this.t), f = this.t - Math.floor(this.t), s = 1 + (1 - f) * 0.3;
    ctx.save(); ctx.globalAlpha = 0.4 + f * 0.6; ctx.translate(W / 2, y || 200); ctx.scale(s, s);
    text(ctx, String(n), 0, 0, { size: 96, color: '#ffd23f', stroke: 'rgba(0,0,0,.7)', strokeW: 8, weight: '900' }); ctx.restore();
  }
}
export function cornerPause(ctx, inp) {
  const held = inp.circ('__pause', W - 34, 34, 22, 'btn');
  ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(W - 34, 34, 22, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillRect(W - 41, 24, 5, 20); ctx.fillRect(W - 31, 24, 5, 20); ctx.restore();
  return held;
}

// ------------------------------------------------------------------ Engine (loop + canvas fit)
export class Engine {
  constructor(canvas, wrap) {
    this.cv = canvas; this.wrap = wrap; this.ctx = canvas.getContext('2d', { alpha: false });
    this.inp = new Input(); this.match = null; this.running = false; this.paused = false;
    this.scale = 1; this.t = 0; this.acc = 0; this.last = 0; this.raf = 0; this.ff = 1; this.hooks = {};
    this.endTimer = 0; this._frame = this._frame.bind(this); this.fps = 60; this.frames = 0; this.fpsT = 0;
    this._bind();
  }
  setQuality(q) { // 0 low .. 3 ultra : backing-store scale
    this.scale = [0.6, 0.8, 1, 1.25][clamp(q | 0, 0, 3)];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.res = Math.min(this.scale * Math.max(dpr, 1) * (q >= 2 ? 1 : 0.8), 2);
    this.cv.width = Math.round(W * this.res); this.cv.height = Math.round(H * this.res);
  }
  fit() {
    const ww = this.wrap.clientWidth || window.innerWidth, wh = this.wrap.clientHeight || window.innerHeight;
    const k = Math.min(ww / W, wh / H);
    this.cv.style.width = Math.floor(W * k) + 'px'; this.cv.style.height = Math.floor(H * k) + 'px';
    this.k = k;
  }
  _pos(e) { const r = this.cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }
  _bind() {
    const c = this.cv, I = this.inp;
    c.addEventListener('pointerdown', (e) => { e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } const p = this._pos(e); I.pdown(e.pointerId, p[0], p[1]); if (this.hooks.gesture) this.hooks.gesture(); });
    c.addEventListener('pointermove', (e) => { e.preventDefault(); const p = this._pos(e); I.pmove(e.pointerId, p[0], p[1]); });
    const up = (e) => { e.preventDefault(); const p = this._pos(e); I.pup(e.pointerId, p[0], p[1]); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => { if (!this.running) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.togglePause(); return; } if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault(); if (!e.repeat) I.key(e.code, true); });
    window.addEventListener('keyup', (e) => { if (this.running) I.key(e.code, false); });
    window.addEventListener('resize', () => this.fit());
    window.addEventListener('orientationchange', () => setTimeout(() => this.fit(), 200));
  }
  run(match, hooks) {
    this.stop(); this.hooks = hooks || {}; this.match = match; this.running = true; this.paused = false; this.endTimer = 0; this._ended = false;
    this.inp.reset(); this.inp.nz = []; this.inp.zones = []; this.t = 0; this.acc = 0; this.last = 0;
    this.fit(); this.raf = requestAnimationFrame(this._frame);
  }
  stop() { this.running = false; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.match = null; }
  togglePause(v) {
    if (!this.running) return;
    const nv = v == null ? !this.paused : v; if (nv === this.paused) return;
    this.paused = nv; this.inp.pcancel();
    if (this.hooks.onPause) this.hooks.onPause(nv);
  }
  _frame(ts) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._frame);
    const m = this.match, ctx = this.ctx, I = this.inp;
    if (!this.last) this.last = ts;
    let dt = Math.min((ts - this.last) / 1000, 0.1); this.last = ts;
    this.frames++; this.fpsT += dt; if (this.fpsT >= 1) { this.fps = this.frames / this.fpsT; this.frames = 0; this.fpsT = 0; if (this.hooks.fps) this.hooks.fps(this.fps); }
    if (!this.paused && !(m.done && this.endTimer >= (m.endDelay == null ? 1.6 : m.endDelay))) {
      this.acc += dt; let n = 0; const step = 1 / 60;
      while (this.acc >= step && n < 6) { for (let i = 0; i < this.ff; i++) { m.update(step, I); I.tick(step); } this.acc -= step; n++; this.t += step; if (m.done) this.endTimer += step; }
      if (n === 6) this.acc = 0;
    }
    ctx.setTransform(this.res, 0, 0, this.res, 0, 0);
    ctx.save(); m.draw(ctx, I, this.t); ctx.restore();
    if (!m.noPauseBtn && !m.done) { if (cornerPause(ctx, I) && !this.paused) { /* held handled via edge below */ } }
    if (I.pressed('__pause')) this.togglePause(true);
    I.swap();
    if (m.done && this.endTimer >= (m.endDelay == null ? 1.6 : m.endDelay) && !this._ended) { this._ended = true; const r = m.result; if (this.hooks.onDone) this.hooks.onDone(r); }
    if (!m.done) this._ended = false;
  }
}
export { clamp, FONT };
