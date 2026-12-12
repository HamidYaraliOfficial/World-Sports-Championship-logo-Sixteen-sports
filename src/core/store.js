// Local save system: versioned JSON + integrity hash + rotating backup. No network, no server.
// NOTE: the hash only detects accidental corruption / casual edits; it is NOT strong anti-cheat.
import { hashStr, clamp } from './util.js';

const KEY = 'wsc.save.v1';
const KEY_BAK = 'wsc.save.v1.bak';
const SALT = 'hy-wsc-1';
export const SAVE_VERSION = 1;

let mem = {}; // fallback when localStorage is unavailable
const ls = {
  get(k) { try { return window.localStorage.getItem(k); } catch (e) { return mem[k] == null ? null : mem[k]; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
  del(k) { try { window.localStorage.removeItem(k); } catch (e) { delete mem[k]; } },
};

export function defaultProfile() {
  return {
    v: SAVE_VERSION,
    created: Date.now(),
    name: '',
    country: 'IR',
    look: { skin: 1, hair: 0, hairColor: 0, shirt: 0, shorts: 0, number: 7 },
    xp: 0, level: 1, coins: 120,
    settings: { lang: 'fa', digitsFa: true, sound: true, music: true, vibrate: true, quality: 1, sens: 1, mirror: false, tutorial: {} },
    stats: {},     // stats[sport] = {played, won, lost, best:{}, ...}
    records: {},   // records[key] = {value, date, unit, better}
    ach: {},       // ach[id] = timestamp
    career: {},    // career[sport] = {tier, step, points, wins, losses}
    upgrades: {},  // upgrades[sport] = {power, speed, accuracy, stamina}
    tourn: {},     // tourn[sport] = state (resume)
    medals: { gold: 0, silver: 0, bronze: 0 },
    trophies: [],  // {id, sport, kind, date}
    history: [],   // last 40 matches {sport, won, mode, diff, date, line}
    totals: { matches: 0, wins: 0, sec: 0 },
    daily: { date: '', done: false },
  };
}

function merge(base, src) { // fill missing keys from defaults (migration-friendly)
  if (src == null || typeof src !== 'object' || Array.isArray(src)) return src == null ? base : src;
  const out = Array.isArray(base) ? src : Object.assign({}, base);
  for (const k in src) {
    if (base && typeof base[k] === 'object' && base[k] && !Array.isArray(base[k]) && typeof src[k] === 'object' && src[k] && !Array.isArray(src[k])) out[k] = merge(base[k], src[k]);
    else out[k] = src[k];
  }
  return out;
}

function pack(p) { const body = JSON.stringify(p); return hashStr(body + SALT).toString(36) + '|' + body; }
function unpack(str) {
  if (!str) return null;
  const i = str.indexOf('|');
  if (i < 0) return null;
  const body = str.slice(i + 1);
  if (hashStr(body + SALT).toString(36) !== str.slice(0, i)) return null;
  try { return JSON.parse(body); } catch (e) { return null; }
}

export const Store = {
  p: defaultProfile(),
  corrupted: false,
  _t: 0,
  listeners: [],

  load() {
    let data = unpack(ls.get(KEY));
    if (!data) {
      const raw = ls.get(KEY);
      if (raw) this.corrupted = true;
      data = unpack(ls.get(KEY_BAK));
    }
    this.p = data ? this.migrate(merge(defaultProfile(), data)) : defaultProfile();
    return this.p;
  },
  migrate(p) { p.v = SAVE_VERSION; return p; },
  save(now) {
    if (now) { this._flush(); return; }
    if (this._t) return;
    this._t = setTimeout(() => this._flush(), 400);
  },
  _flush() {
    if (this._t) { clearTimeout(this._t); this._t = 0; }
    const cur = ls.get(KEY);
    if (cur && unpack(cur)) ls.set(KEY_BAK, cur); // keep last good copy
    ls.set(KEY, pack(this.p));
  },
  reset() { ls.del(KEY); ls.del(KEY_BAK); this.p = defaultProfile(); this.corrupted = false; },
  onChange(fn) { this.listeners.push(fn); },
  emit() { this.listeners.forEach((f) => f()); },

  // Backup / restore as a copy-pasteable text code
  exportCode() { return 'WSC1:' + btoa(unescape(encodeURIComponent(pack(this.p)))); },
  importCode(code) {
    try {
      code = String(code || '').trim();
      if (code.indexOf('WSC1:') !== 0) return false;
      const str = decodeURIComponent(escape(atob(code.slice(5))));
      const data = unpack(str);
      if (!data || typeof data !== 'object') return false;
      this.p = this.migrate(merge(defaultProfile(), data));
      this.save(true);
      return true;
    } catch (e) { return false; }
  },

  // ---- progression ----
  xpForLevel(l) { return 100 + 60 * (l - 1); }, // xp needed to go from level l to l+1
  levelInfo() {
    const p = this.p;
    return { level: p.level, xp: p.xp, need: this.xpForLevel(p.level), frac: clamp(p.xp / this.xpForLevel(p.level), 0, 1) };
  },
  addXp(n) {
    const p = this.p; let up = 0;
    p.xp += Math.round(n);
    while (p.xp >= this.xpForLevel(p.level)) { p.xp -= this.xpForLevel(p.level); p.level++; up++; }
    this.save();
    return up;
  },
  addCoins(n) { this.p.coins = Math.max(0, this.p.coins + Math.round(n)); this.save(); },
  stat(sport) {
    const s = this.p.stats;
    if (!s[sport]) s[sport] = { played: 0, won: 0, lost: 0, best: {}, sum: {} };
    return s[sport];
  },
  // Personal records. better: 'min' (times) or 'max' (distances/points). Returns true if new record.
  record(key, value, better, unit) {
    const r = this.p.records[key];
    const isBetter = !r || (better === 'min' ? value < r.value : value > r.value);
    if (isBetter) { this.p.records[key] = { value, date: Date.now(), unit: unit || '', better }; this.save(); }
    return isBetter;
  },
  upg(sport) {
    const u = this.p.upgrades;
    if (!u[sport]) u[sport] = { power: 0, speed: 0, accuracy: 0, stamina: 0 };
    return u[sport];
  },
  // attributes passed into matches: 0.5 (no upgrades) .. 1.0 (max)
  attrs(sport) {
    const u = this.upg(sport);
    const f = (v) => 0.5 + 0.05 * clamp(v, 0, 10);
    return { power: f(u.power), speed: f(u.speed), accuracy: f(u.accuracy), stamina: f(u.stamina) };
  },
  upgradeCost(level) { return 50 + 40 * level; },
};
