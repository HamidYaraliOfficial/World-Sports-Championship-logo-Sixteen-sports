// Shared canvas drawing toolkit: perspective camera, vector athletes (side + front/back), crowd, text.
import { clamp, TAU, makeRng, shade } from './util.js';
import { getLang } from './i18n.js';

export const FONT = "Vazirmatn, 'Segoe UI', Roboto, Arial, sans-serif";

export const LOOKS = {
  skin: ['#f3d2b3', '#e5b48c', '#c98f5c', '#a56a3e', '#7a4a2a', '#4f301c'],
  hair: ['#15110e', '#3a2315', '#6a4220', '#b57a2c', '#dcc680', '#8c8c8c', '#9a2a1e'],
  shirt: ['#e63946', '#1fa38f', '#2a6fdb', '#f59e0b', '#8b45c8', '#f4d03f', '#16a34a', '#f1f5f9', '#1e293b', '#ec4899'],
  shorts: ['#111827', '#f8fafc', '#1e3a8a', '#7f1d1d', '#064e3b', '#4b5563'],
  hairStyles: 6,
};
// Turn a look {skin,hair,hairColor,shirt,shorts} (indices) into drawable colors.
export function resolveLook(look, extra) {
  look = look || {};
  const o = {
    skin: LOOKS.skin[(look.skin | 0) % LOOKS.skin.length],
    hair: LOOKS.hair[(look.hairColor | 0) % LOOKS.hair.length],
    hairStyle: (look.hair | 0) % LOOKS.hairStyles,
    shirt: LOOKS.shirt[(look.shirt | 0) % LOOKS.shirt.length],
    shorts: LOOKS.shorts[(look.shorts | 0) % LOOKS.shorts.length],
    shoes: '#f8fafc', sleeve: 'short', number: look.number,
  };
  return extra ? Object.assign(o, extra) : o;
}

// ---------------------------------------------------------------- perspective camera
// World: x lateral (m), y up (m), z away from camera (m). Camera sits at height h, distance d in front of z=0.
export class Cam {
  constructor(o) {
    o = o || {};
    this.cx = o.cx != null ? o.cx : 480; this.hy = o.hy != null ? o.hy : 150;
    this.f = o.f || 900; this.d = o.d || 6; this.h = o.h != null ? o.h : 3; this.x = o.x || 0;
  }
  p(x, y, z, out) {
    const dz = Math.max(z + this.d, 0.15);
    const k = this.f / dz;
    const r = out || {};
    r.x = this.cx + (x - this.x) * k; r.y = this.hy + (this.h - y) * k; r.s = k; r.z = z;
    return r;
  }
  // inverse for ground plane (y=0): screen -> world x,z
  ground(sx, sy) {
    const dy = sy - this.hy;
    if (dy < 1) return { x: 0, z: 1e3 };
    const k = dy / this.h; // = f/(z+d)
    const z = this.f / k - this.d;
    return { x: (sx - this.cx) / k + this.x, z };
  }
}

// ---------------------------------------------------------------- basic helpers
export function text(ctx, str, x, y, o) {
  o = o || {};
  const size = o.size || 20;
  ctx.font = (o.weight || 'bold') + ' ' + size + 'px ' + FONT;
  ctx.textAlign = o.align || 'center';
  ctx.textBaseline = o.base || 'middle';
  ctx.direction = getLang() === 'fa' ? 'rtl' : 'ltr';
  if (o.shadow) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(str, x + 1.5, y + 2); }
  if (o.stroke) { ctx.lineWidth = o.strokeW || 4; ctx.strokeStyle = o.stroke; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
  ctx.fillStyle = o.color || '#fff';
  ctx.fillText(str, x, y);
}
export function rrect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function vgrad(ctx, x, y, w, h, c0, c1, c2) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, c0); if (c2) { g.addColorStop(0.5, c1); g.addColorStop(1, c2); } else g.addColorStop(1, c1);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
}
export function shadow(ctx, x, y, rx, ry, a) {
  ctx.save(); ctx.globalAlpha = a == null ? 0.35 : a; ctx.fillStyle = '#000';
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 1), Math.max(ry, 0.5), 0, 0, TAU); ctx.fill(); ctx.restore();
}
export function ball(ctx, x, y, r, c, opt) {
  c = c || '#fff'; opt = opt || {};
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, c); g.addColorStop(1, shade(c, -0.45));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, Math.max(r, 0.6), 0, TAU); ctx.fill();
  if (opt.seam) { ctx.strokeStyle = opt.seam; ctx.lineWidth = Math.max(r * 0.12, 0.6); ctx.beginPath(); ctx.arc(x, y, r * 0.78, -0.9 + (opt.rot || 0), 0.9 + (opt.rot || 0)); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, r * 0.78, Math.PI - 0.9 + (opt.rot || 0), Math.PI + 0.9 + (opt.rot || 0)); ctx.stroke(); }
}
export function line3(ctx, cam, a, b, w, color) {
  const p = cam.p(a[0], a[1] || 0, a[2]), q = cam.p(b[0], b[1] || 0, b[2]);
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(w * (p.s + q.s) / 2, 0.8);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
}
export function quad3(ctx, cam, pts, fill, stroke) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) { const p = cam.p(pts[i][0], pts[i][1] || 0, pts[i][2]); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
  ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}
export function banner(ctx, x, y, w, h, str, bg, fg) {
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x, y, w, h * 0.35);
  text(ctx, str, x + w / 2, y + h / 2 + 1, { size: Math.max(8, h * 0.55), color: fg || '#fff', weight: '900' });
}

// two-bone IK. Returns knee/elbow position. bend = +1/-1 selects the side of the bend.
export function ik2(ax, ay, bx, by, l1, l2, bend) {
  let dx = bx - ax, dy = by - ay;
  let d = Math.sqrt(dx * dx + dy * dy);
  const maxd = l1 + l2 - 0.01;
  if (d > maxd) { dx *= maxd / d; dy *= maxd / d; d = maxd; }
  if (d < 1) d = 1;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  const mx = ax + (dx / d) * a, my = ay + (dy / d) * a;
  return { x: mx + (-dy / d) * hh * bend, y: my + (dx / d) * hh * bend, ex: ax + dx, ey: ay + dy };
}

function limb(ctx, a, b, w, col, outline) {
  ctx.lineCap = 'round';
  if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = w + 2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}

function hair(ctx, hx, hy, r, st, col, dir, view) {
  ctx.fillStyle = col;
  if (view === 'back') { // whole back of head covered
    ctx.beginPath(); ctx.arc(hx, hy, r * 1.04, 0, TAU); ctx.fill();
    if (st === 2) { ctx.beginPath(); ctx.ellipse(hx, hy + r * 1.1, r * 0.7, r * 1.1, 0, 0, TAU); ctx.fill(); }
    if (st === 5) { ctx.beginPath(); ctx.arc(hx, hy - r * 1.05, r * 0.5, 0, TAU); ctx.fill(); }
    if (st === 4) { ctx.beginPath(); ctx.arc(hx, hy - r * 0.2, r * 1.3, 0, TAU); ctx.fill(); }
    if (st === 3) { ctx.fillStyle = shade(col, 0.5); ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(hx, hy, r, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    return;
  }
  if (st === 3) return;
  ctx.beginPath();
  if (view === 'front') { ctx.arc(hx, hy - r * 0.15, r * 1.05, Math.PI, TAU); ctx.lineTo(hx + r, hy - r * 0.1); ctx.lineTo(hx - r, hy - r * 0.1); }
  else { ctx.arc(hx, hy, r * 1.05, Math.PI * 0.98, TAU * 1.02); ctx.lineTo(hx - dir * r * 1.0, hy + r * 0.5); ctx.lineTo(hx - dir * r * 0.2, hy - r * 0.2); }
  ctx.closePath(); ctx.fill();
  if (st === 1) { for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(hx + i * r * 0.35 - 3, hy - r * 0.9); ctx.lineTo(hx + i * r * 0.35, hy - r * 1.5); ctx.lineTo(hx + i * r * 0.35 + 3, hy - r * 0.9); ctx.fill(); } }
  if (st === 2) { ctx.beginPath(); ctx.ellipse(hx - dir * r * 1.1, hy + r * 0.7, r * 0.45, r * 1.2, 0.2 * dir, 0, TAU); ctx.fill(); }
  if (st === 4) { ctx.beginPath(); ctx.arc(hx - dir * r * 0.1, hy - r * 0.35, r * 1.3, 0, TAU); ctx.fill(); }
  if (st === 5) { ctx.beginPath(); ctx.arc(hx - dir * r * 0.5, hy - r * 1.15, r * 0.5, 0, TAU); ctx.fill(); }
}

// ---------------------------------------------------------------- athlete: SIDE view
// pose angles (radians): 0 = limb points straight down; + = toward facing direction.
// pose = {lean, head, legL:[h,k], legR:[h,k], armL:[a,e], armR:[a,e], crouch}
// returns joint positions in screen space.
export const POSE_IDLE = { lean: 0.05, head: 0, legL: [0.05, 0.05], legR: [-0.05, 0.05], armL: [0.1, 0.5], armR: [-0.1, 0.5] };
export function personSide(ctx, o) {
  const s = o.s || 1, dir = o.dir || 1, L = o.look || resolveLook({}), P = Object.assign({}, POSE_IDLE, o.pose || {});
  const T = 42 * s, S = 42 * s, TO = 52 * s, UA = 29 * s, FA = 27 * s, HR = 11 * s;
  const fx = (a, len) => Math.sin(a) * dir * len, fy = (a, len) => Math.cos(a) * len;
  // feet relative to hip
  const foot = (l) => { const kx = fx(l[0], T), ky = fy(l[0], T); return { kx, ky, fx: kx + fx(l[0] - l[1], S), fy: ky + fy(l[0] - l[1], S) }; };
  const fl = foot(P.legL), fr = foot(P.legR);
  const hipX = o.x, hipY = o.y - Math.max(fl.fy, fr.fy) + (o.air || 0) * 0;
  const J = {};
  J.hip = { x: hipX, y: hipY };
  const mk = (f) => ({ k: { x: hipX + f.kx, y: hipY + f.ky }, f: { x: hipX + f.fx, y: hipY + f.fy } });
  const lg = mk(fl), rg = mk(fr);
  const top = { x: hipX + fx(P.lean, TO) * -0 + Math.sin(P.lean) * dir * TO, y: hipY - Math.cos(P.lean) * TO };
  J.shoulder = { x: top.x, y: top.y + 3 * s }; J.neck = top;
  const ha = P.lean + P.head;
  J.head = { x: top.x + Math.sin(ha) * dir * (HR + 5 * s), y: top.y - Math.cos(ha) * (HR + 5 * s) };
  const arm = (a) => { const e = { x: J.shoulder.x + fx(a[0], UA), y: J.shoulder.y + fy(a[0], UA) }; const hnd = { x: e.x + fx(a[0] + a[1], FA), y: e.y + fy(a[0] + a[1], FA) }; return { e, h: hnd, ang: a[0] + a[1] }; };
  const al = arm(P.armL), ar = arm(P.armR);
  J.handL = al.h; J.handR = ar.h; J.elbowL = al.e; J.elbowR = ar.e; J.footL = lg.f; J.footR = rg.f; J.kneeL = lg.k; J.kneeR = rg.k;
  J.angL = al.ang; J.angR = ar.ang; J.dir = dir; J.s = s;
  const skin = L.skin, skinD = shade(L.skin, -0.18), shirt = L.shirt, shirtD = shade(L.shirt, -0.22), shorts = L.shorts;
  const outline = 'rgba(0,0,0,.35)';
  // far leg + far arm
  const leg = (g, hip, far) => {
    limb(ctx, hip, g.k, 15 * s, far ? shade(skin, -0.2) : skin, outline);
    limb(ctx, g.k, g.f, 12 * s, far ? shade(skin, -0.2) : skin, outline);
    // sock + shoe
    const ang = Math.atan2(g.f.y - g.k.y, g.f.x - g.k.x);
    limb(ctx, { x: g.f.x - Math.cos(ang) * 8 * s, y: g.f.y - Math.sin(ang) * 8 * s }, g.f, 13 * s, '#f1f5f9', null);
    ctx.fillStyle = far ? shade(L.shoes, -0.25) : L.shoes;
    ctx.beginPath(); ctx.ellipse(g.f.x + dir * 6 * s, g.f.y - 1.5 * s, 11 * s, 5 * s, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(g.f.x - 5 * s, g.f.y + 2.5 * s, 22 * s * dir > 0 ? 22 * s : -22 * s + 5 * s, 1.6 * s);
  };
  const armDraw = (a, e, hnd, far) => {
    const sl = L.sleeve === 'long' ? shirt : (L.sleeve === 'none' ? skin : shirt);
    limb(ctx, J.shoulder, e, 11 * s, far ? shirtD : sl, outline);
    limb(ctx, e, hnd, 9 * s, far ? shade(skin, -0.2) : skin, outline);
    ctx.fillStyle = far ? shade(skin, -0.2) : skin; ctx.beginPath(); ctx.arc(hnd.x, hnd.y, 5 * s, 0, TAU); ctx.fill();
  };
  leg(lg, J.hip, true);
  armDraw(P.armL, al.e, al.h, true);
  // torso (shirt) + shorts
  ctx.lineCap = 'round';
  limb(ctx, { x: J.hip.x, y: J.hip.y - 4 * s }, J.shoulder, 25 * s, shirt, outline);
  limb(ctx, { x: J.hip.x, y: J.hip.y - 4 * s }, { x: (J.hip.x + J.shoulder.x) / 2, y: (J.hip.y + J.shoulder.y) / 2 }, 18 * s, shirtD, null);
  limb(ctx, { x: J.hip.x, y: J.hip.y + 1 * s }, { x: J.hip.x + fx(0.05, 14 * s), y: J.hip.y + 15 * s }, 25 * s, shorts, outline);
  if (L.number != null) text(ctx, String(L.number), (J.hip.x + J.shoulder.x) / 2 - dir * 3 * s, (J.hip.y + J.shoulder.y) / 2, { size: 13 * s, color: 'rgba(255,255,255,.75)', weight: '900' });
  leg(rg, J.hip, false);
  // neck + head
  limb(ctx, J.neck, { x: J.head.x, y: J.head.y + 5 * s }, 8 * s, skin, null);
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(J.head.x, J.head.y, HR, 0, TAU); ctx.fill();
  ctx.fillStyle = skinD; ctx.beginPath(); ctx.arc(J.head.x - dir * 3 * s, J.head.y + 1 * s, 3 * s, 0, TAU); ctx.fill(); // ear
  hair(ctx, J.head.x, J.head.y, HR, L.hairStyle, L.hair, dir, 'side');
  ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(J.head.x + dir * 5.5 * s, J.head.y - 1 * s, 1.5 * s, 0, TAU); ctx.fill();
  ctx.strokeStyle = skinD; ctx.lineWidth = 1.2 * s; ctx.beginPath(); ctx.moveTo(J.head.x + dir * 10.5 * s, J.head.y + 1 * s); ctx.lineTo(J.head.x + dir * 12.5 * s, J.head.y + 3.5 * s); ctx.lineTo(J.head.x + dir * 10 * s, J.head.y + 4 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(J.head.x + dir * 5 * s, J.head.y + 6 * s); ctx.lineTo(J.head.x + dir * 9 * s, J.head.y + 6.4 * s); ctx.stroke();
  armDraw(P.armR, ar.e, ar.h, false);
  return J;
}

// ---------------------------------------------------------------- athlete: FRONT / BACK view
// pose = {crouch 0..1, spread 0..1, tilt (rad, body sideways lean), twist -1..1, head,
//         armL:[a,e], armR:[a,e]  (screen-left / screen-right; a: 0 down, + outward, PI up), stepL, stepR (0..1 foot lift)}
export function personFB(ctx, o) {
  const s = o.s || 1, L = o.look || resolveLook({}), back = !!o.back, P = Object.assign({ crouch: 0, spread: 0.3, tilt: 0, twist: 0, head: 0, armL: [0.25, 0.4], armR: [0.25, 0.4], stepL: 0, stepR: 0 }, o.pose || {});
  const LEG = 42 * s, TO = 52 * s, UA = 29 * s, FA = 27 * s, HR = 11 * s, outline = 'rgba(0,0,0,.35)';
  const hipH = (LEG * 2 - 3 * s) * (1 - 0.3 * P.crouch);
  const hx = o.x, hy = o.y - hipH;
  const hipW = 9 * s, shW = (19 + 3 * Math.abs(P.twist) * -1) * s;
  const J = { hip: { x: hx, y: hy }, s };
  const fl = { x: hx - hipW - (6 + 18 * P.spread) * s, y: o.y - P.stepL * 14 * s }, fr = { x: hx + hipW + (6 + 18 * P.spread) * s, y: o.y - P.stepR * 14 * s };
  const kl = ik2(hx - hipW, hy, fl.x, fl.y, LEG, LEG, -1), kr = ik2(hx + hipW, hy, fr.x, fr.y, LEG, LEG, 1);
  J.footL = { x: kl.ex, y: kl.ey }; J.footR = { x: kr.ex, y: kr.ey };
  const top = { x: hx + Math.sin(P.tilt) * TO, y: hy - Math.cos(P.tilt) * TO };
  const shL = { x: top.x - shW + P.twist * 5 * s, y: top.y + 4 * s - P.tilt * 4 * s }, shR = { x: top.x + shW + P.twist * 5 * s, y: top.y + 4 * s + P.tilt * 4 * s };
  J.shL = shL; J.shR = shR; J.neck = top;
  J.head = { x: top.x + Math.sin(P.tilt + P.head) * (HR + 5 * s), y: top.y - Math.cos(P.tilt + P.head) * (HR + 5 * s) };
  const arm = (sh, a, side) => { // side: -1 left (screen), +1 right
    const e = { x: sh.x + side * Math.sin(a[0]) * UA, y: sh.y + Math.cos(a[0]) * UA };
    const an = a[0] + a[1];
    const hd = { x: e.x + side * Math.sin(an) * FA, y: e.y + Math.cos(an) * FA };
    return { e, h: hd };
  };
  const al = arm(shL, P.armL, -1), ar = arm(shR, P.armR, 1);
  J.handL = al.h; J.handR = ar.h; J.elbowL = al.e; J.elbowR = ar.e;
  const skin = L.skin;
  const leg = (hipX, k, f) => {
    const hp = { x: hipX, y: hy };
    limb(ctx, hp, k, 15 * s, skin, outline); limb(ctx, k, f, 12 * s, skin, outline);
    limb(ctx, { x: f.x, y: f.y - 8 * s }, f, 13 * s, '#f1f5f9', null);
    ctx.fillStyle = L.shoes; ctx.beginPath(); ctx.ellipse(f.x, f.y - 1.5 * s, 9 * s, 5 * s, 0, 0, TAU); ctx.fill();
  };
  leg(hx - hipW, kl, J.footL); leg(hx + hipW, kr, J.footR);
  // shorts
  ctx.fillStyle = L.shorts; ctx.beginPath();
  ctx.moveTo(hx - hipW - 8 * s, hy - 3 * s); ctx.lineTo(hx + hipW + 8 * s, hy - 3 * s);
  ctx.lineTo(hx + hipW + (10 + 6 * P.spread) * s, hy + 20 * s); ctx.lineTo(hx - hipW - (10 + 6 * P.spread) * s, hy + 20 * s); ctx.closePath(); ctx.fill();
  // far arm behind torso only for back view when raised? keep simple: arms after torso
  // torso
  const g = ctx.createLinearGradient(hx - shW, 0, hx + shW, 0);
  g.addColorStop(0, shade(L.shirt, -0.2)); g.addColorStop(0.5, L.shirt); g.addColorStop(1, shade(L.shirt, -0.25));
  ctx.fillStyle = g; ctx.strokeStyle = outline; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(shL.x - 4 * s, shL.y - 3 * s); ctx.lineTo(shR.x + 4 * s, shR.y - 3 * s);
  ctx.lineTo(hx + hipW + 7 * s, hy - 2 * s); ctx.lineTo(hx - hipW - 7 * s, hy - 2 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (back && L.number != null) text(ctx, String(L.number), (shL.x + shR.x) / 2, (top.y + hy) / 2, { size: 17 * s, color: 'rgba(255,255,255,.85)', weight: '900' });
  // neck + head
  limb(ctx, top, { x: J.head.x, y: J.head.y + 5 * s }, 9 * s, skin, null);
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(J.head.x, J.head.y, HR, 0, TAU); ctx.fill();
  hair(ctx, J.head.x, J.head.y, HR, L.hairStyle, L.hair, 1, back ? 'back' : 'front');
  if (!back) {
    ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(J.head.x - 4 * s, J.head.y, 1.4 * s, 0, TAU); ctx.arc(J.head.x + 4 * s, J.head.y, 1.4 * s, 0, TAU); ctx.fill();
    ctx.strokeStyle = shade(skin, -0.3); ctx.lineWidth = 1.1 * s; ctx.beginPath(); ctx.moveTo(J.head.x - 3 * s, J.head.y + 5.5 * s); ctx.lineTo(J.head.x + 3 * s, J.head.y + 5.5 * s); ctx.stroke();
  }
  const sl = L.sleeve === 'none' ? skin : L.shirt;
  const armD = (sh, a, side) => { limb(ctx, sh, a.e, 11 * s, sl, outline); limb(ctx, a.e, a.h, 9 * s, skin, outline); ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(a.h.x, a.h.y, 5 * s, 0, TAU); ctx.fill(); };
  armD(shL, al, -1); armD(shR, ar, 1);
  return J;
}

// ---------------------------------------------------------------- crowd (pre-rendered, cheap to animate)
const crowdCache = {};
const CROWD_COLORS = ['#e63946', '#f4a261', '#2a9d8f', '#264653', '#e9c46a', '#8ecae6', '#bde0fe', '#a8dadc', '#f1faee', '#9b5de5', '#f15bb5', '#00bbf9', '#6a994e', '#adb5bd'];
export function crowd(ctx, x, y, w, h, o) {
  o = o || {};
  const rows = o.rows || 5, seed = o.seed || 1, t = o.t || 0, ex = o.excite || 0, dark = o.dark == null ? 0.35 : o.dark;
  const key = seed + ':' + Math.round(w) + 'x' + Math.round(h) + ':' + rows;
  let c = crowdCache[key];
  if (!c) {
    c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d'), rng = makeRng(seed), rh = h / rows;
    g.fillStyle = '#0b1020'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      const by = r * rh, sz = rh * (0.42 + r * 0.03), n = Math.round(w / (sz * 0.95));
      for (let i = 0; i < n; i++) {
        const cx = (i + 0.5 + (rng() - 0.5) * 0.4) * (w / n), cy = by + rh * 0.55 + (rng() - 0.5) * 3;
        const col = rng.pick(CROWD_COLORS), skin = rng.pick(LOOKS.skin), hr = rng.pick(LOOKS.hair);
        g.fillStyle = col; g.beginPath(); g.ellipse(cx, cy + sz * 0.7, sz * 0.62, sz * 0.5, 0, Math.PI, TAU); g.fill(); g.fillRect(cx - sz * 0.62, cy + sz * 0.7, sz * 1.24, rh);
        g.fillStyle = skin; g.beginPath(); g.arc(cx, cy, sz * 0.36, 0, TAU); g.fill();
        g.fillStyle = hr; g.beginPath(); g.arc(cx, cy - sz * 0.06, sz * 0.38, Math.PI, TAU); g.fill();
      }
      g.fillStyle = 'rgba(0,0,0,' + (0.12 + 0.05 * (rows - r)) + ')'; g.fillRect(0, by, w, rh);
    }
    crowdCache[key] = c;
  }
  const rh = h / rows;
  for (let r = 0; r < rows; r++) { // each row bobs with its own phase
    const off = Math.sin(t * (3 + ex * 4) + r * 1.7) * (0.8 + ex * 2.2);
    ctx.drawImage(c, 0, r * rh, c.width, rh, x, y + r * rh + off, w, rh);
  }
  if (dark > 0) { ctx.fillStyle = 'rgba(5,8,20,' + dark + ')'; ctx.fillRect(x, y, w, h); }
  if (ex > 0.6 && (o.flash == null || o.flash)) { // camera flashes
    const rng = makeRng(Math.floor(t * 6));
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + rng() * w, y + rng() * h, 2, 2);
  }
}
export function clearCaches() { for (const k in crowdCache) delete crowdCache[k]; }

export function sky(ctx, w, h, top, bot) { vgrad(ctx, 0, 0, w, h, top, bot); }
export function cloud(ctx, x, y, s, a) {
  ctx.save(); ctx.globalAlpha = a == null ? 0.8 : a; ctx.fillStyle = '#fff';
  [[0, 0, 26], [24, 6, 20], [-26, 8, 18], [8, -10, 18]].forEach((c) => { ctx.beginPath(); ctx.arc(x + c[0] * s, y + c[1] * s, c[2] * s, 0, TAU); ctx.fill(); });
  ctx.restore();
}
export function tree(ctx, x, y, s, rng) {
  ctx.fillStyle = '#4b3524'; ctx.fillRect(x - 3 * s, y - 20 * s, 6 * s, 20 * s);
  const cols = ['#2e7d32', '#388e3c', '#1b5e20'];
  [[0, -38, 22], [-14, -28, 16], [14, -28, 16], [0, -52, 14]].forEach((c, i) => { ctx.fillStyle = cols[i % 3]; ctx.beginPath(); ctx.arc(x + c[0] * s, y + c[1] * s, c[2] * s, 0, TAU); ctx.fill(); });
}
export function vignette(ctx, w, h, a) {
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, h * 1.05);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + (a == null ? 0.45 : a) + ')');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
export { clamp };
