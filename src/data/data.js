// Game data: sports registry, option variants, rewards, achievements, career / cup / games structure.
import { clamp, makeRng, hashStr } from '../core/util.js';
import { Store } from '../core/store.js';
import { t, num, fmtTime } from '../core/i18n.js';
import { randLook, randName } from '../core/field.js';
import { NetMatch } from '../sports/netgame.js';
import { DuelMatch } from '../sports/duel.js';
import { BasketMatch } from '../sports/basketball.js';
import { PrecisionMatch } from '../sports/precision.js';
import { GolfMatch } from '../sports/golf.js';
import { AthMatch } from '../sports/athletics.js';
import { RaceMatch } from '../sports/race.js';
import { JudgedMatch } from '../sports/judged.js';

const LEN = { key: 'len', label: 'opt.len', vp: 'opt.len.', vals: ['quick', 'std'], def: 'quick' };
export const SPORTS = [
  { id: 'basketball', color: '#ff7a1a', fmt: 'duel', sim: 'basketball', opts: [LEN], make: (c) => new BasketMatch(c) },
  { id: 'tennis', color: '#7bc043', fmt: 'duel', sim: 'tennis', opts: [{ key: 'surface', label: 'opt.surface', vp: 'surf.', vals: ['hard', 'clay', 'grass', 'indoor'], def: 'hard' }, LEN], make: (c) => new NetMatch('tennis', c) },
  { id: 'boxing', color: '#e63946', fmt: 'duel', sim: 'boxing', opts: [LEN], make: (c) => new DuelMatch('boxing', c) },
  { id: 'golf', color: '#2e9e5b', fmt: 'score', sim: 'golf', opts: [LEN], make: (c) => new GolfMatch(c) },
  { id: 'badminton', color: '#2aa7ff', fmt: 'duel', sim: 'bad', opts: [LEN], make: (c) => new NetMatch('bad', c) },
  { id: 'tabletennis', color: '#c46bff', fmt: 'duel', sim: 'tt', opts: [LEN], make: (c) => new NetMatch('tt', c) },
  { id: 'athletics', color: '#f4b400', fmt: 'race', sim: 'ath', opts: [{ key: 'event', label: 'opt.event', vp: 'ath.ev.', vals: ['100', '200', '400', '800', '1500', '110h', 'long', 'high', 'shot', 'discus', 'javelin'], def: '100' }], make: (c) => new AthMatch(c) },
  { id: 'swimming', color: '#1fa3d6', fmt: 'race', sim: 'swim', opts: [{ key: 'style', label: 'opt.style', vp: 'swim.style.', vals: ['free', 'back', 'fly', 'breast'], def: 'free' }, LEN], make: (c) => new RaceMatch('swim', c) },
  { id: 'gymnastics', color: '#ec4899', fmt: 'score', sim: 'gym', opts: [{ key: 'event', label: 'opt.event', vp: 'gym.', vals: ['floor', 'vault', 'bars', 'rings'], def: 'floor' }, { key: 'level', label: 'opt.level', vp: 'opt.level.', vals: ['1', '2', '3'], def: '2' }, LEN], make: (c) => new JudgedMatch('gym', c) },
  { id: 'archery', color: '#16a34a', fmt: 'score', sim: 'archery', opts: [{ key: 'kind', label: 'opt.kind', vp: 'opt.kind.', vals: ['archery', 'shooting'], def: 'archery' }, { key: 'dist', label: 'opt.dist', vp: 'opt.dist.', vals: ['s30', 's50', 's70'], def: 's50' }, LEN], make: (c) => new PrecisionMatch(c.opts.kind === 'shooting' ? 'shooting' : 'archery', c) },
  { id: 'fencing', color: '#8b45c8', fmt: 'duel', sim: 'fencing', opts: [LEN], make: (c) => new DuelMatch('fencing', c) },
  { id: 'cycling', color: '#f97316', fmt: 'race', sim: 'cycle', opts: [LEN], make: (c) => new RaceMatch('cycle', c) },
  { id: 'weightlifting', color: '#64748b', fmt: 'score', sim: 'lift', opts: [{ key: 'lift', label: 'opt.lift', vp: 'lift.', vals: ['snatch', 'cj', 'total'], def: 'snatch' }], make: (c) => new JudgedMatch('lift', c) },
  { id: 'rowing', color: '#0ea5e9', fmt: 'race', sim: 'row', opts: [{ key: 'boat', label: 'opt.boat', vp: 'row.boat.', vals: ['single', 'double', 'quad'], def: 'single' }, LEN], make: (c) => new RaceMatch('row', c) },
  { id: 'diving', color: '#38bdf8', fmt: 'score', sim: 'dive', opts: [{ key: 'board', label: 'opt.board', vp: 'dive.', vals: ['spring', 'plat'], def: 'spring' }, LEN], make: (c) => new JudgedMatch('dive', c) },
  { id: 'skateboarding', color: '#ef4444', fmt: 'score', sim: 'skate', opts: [LEN], make: (c) => new JudgedMatch('skate', c) },
];
export const SPORT = {}; SPORTS.forEach((s) => { SPORT[s.id] = s; });
export const DIFFS = ['beginner', 'easy', 'normal', 'hard', 'pro', 'legend'];
export const TIERS = ['local', 'regional', 'national', 'continental', 'world'];
export const PTS = [10, 7, 5, 3, 2, 1];

export function defaultOpts(sport) { const o = {}; SPORT[sport].opts.forEach((p) => { o[p.key] = p.def; }); return o; }
export function randomOpts(sport, rng) { const o = defaultOpts(sport); SPORT[sport].opts.forEach((p) => { if (p.key !== 'len') o[p.key] = rng.pick(p.vals); }); return o; }
// Build a full match configuration from the saved profile.
export function buildCfg(sport, o) {
  const p = Store.p, rng = makeRng((o.seed || (Date.now() & 0x7fffffff)) + 17), diff = clamp(o.diff == null ? 2 : o.diff, 0, 5);
  const oppLook = randLook(rng), cfg = { diff, seed: o.seed || (1 + (Date.now() % 99991)), opts: Object.assign(defaultOpts(sport), o.opts || {}), training: !!o.training, auto: !!o.auto,
    me: { name: p.name || t('player.default'), look: p.look, attrs: Store.attrs(sport) }, opp: { name: o.oppName || randName(rng), look: oppLook }, vibrate: !!p.settings.vibrate };
  if (o.field) cfg.field = o.field; return cfg;
}
export function makeMatch(sport, cfg) { return SPORT[sport].make(cfg); }

// ---------------------------------------------------------------- rewards
export function rewards(sport, res, diff, kind) {
  const place = res.place || 1, win = !!res.won, pod = place <= 3, k = 1 + 0.25 * diff, tr = !!res.training;
  let xp = tr ? 15 : win ? 70 : pod ? 45 : 22; xp += Math.round((res.perf || 0) * 20); xp = Math.round(xp * k); let coins = tr ? 8 : win ? 60 : pod ? 38 : 15; coins = Math.round(coins * (1 + 0.15 * diff));
  if (kind === 'daily') { xp *= 2; coins *= 2; } return { xp, coins };
}
export function recordLabel(key) {
  const p = key.split('.'), S = { ath: 'athletics', swim: 'swimming', row: 'rowing', cycle: 'cycling', lift: 'weightlifting', dive: 'diving', gym: 'gymnastics', skate: 'skateboarding', golf: 'golf', tennis: 'tennis', bad: 'badminton', tt: 'tabletennis', archery: 'archery', shooting: 'archery', boxing: 'boxing', fencing: 'fencing' }[p[0]] || p[0];
  let v = '';
  if (p[0] === 'ath') v = t('ath.ev.' + p[1]); else if (p[0] === 'swim') v = t('swim.style.' + p[1]) + ' ' + num(p[2]) + ' m'; else if (p[0] === 'row') v = t('row.boat.' + p[1]) + ' ' + num(p[2]) + ' m'; else if (p[0] === 'cycle') v = num(p[1]) + ' m';
  else if (p[0] === 'lift') v = t('lift.' + p[1]); else if (p[0] === 'dive') v = t(p[1] === '10' ? 'dive.plat' : 'dive.spring') + ' ×' + num(p[2]); else if (p[0] === 'gym') v = t('gym.' + p[1]) + ' · ' + t('opt.level.' + p[2]);
  else if (p[0] === 'skate') v = '×' + num(p[1]); else if (p[0] === 'golf') v = t('rec.vspar') + ' (' + num(p[2]) + ')'; else if (p[1] === 'rally') v = t('stat.rally'); else if (p[1] === 'hits') v = t('stat.hits'); else if (p[0] === 'archery' || p[0] === 'shooting') v = t('stat.total') + (p[0] === 'archery' ? ' ' + num(p[1].replace('s', '')) + ' m' : '');
  return t('sport.' + S) + ' - ' + v;
}
export function fmtRecord(r) {
  if (r.unit === 's') return fmtTime(r.value); if (r.unit === 'm') return num(r.value.toFixed(2)) + ' m'; if (r.unit === 'kg') return num(Math.round(r.value)) + ' kg';
  return num(Math.abs(r.value - Math.round(r.value)) < 0.005 ? Math.round(r.value) : r.value.toFixed(1)) + (r.unit ? ' ' + r.unit : '');
}

// ---------------------------------------------------------------- career (5 tiers x 3 matches)
export function careerState(sport) { const c = Store.p.career; if (!c[sport]) c[sport] = { tier: 0, step: 0, passed: 0, done: 0 }; return c[sport]; }
export function careerDiff(st) { return clamp(st.tier + (st.step === 2 ? 1 : 0), 0, 5); }
export function passed(sport, res) { return SPORT[sport].fmt === 'duel' ? !!res.won : res.place <= 3; }
export function careerAdvance(sport, ok) {
  const st = careerState(sport); if (ok) st.passed++; st.step++; let ev = null;
  if (st.step >= 3) { if (st.passed >= 2) { st.tier++; ev = st.tier >= 5 ? 'complete' : 'tier'; if (st.tier >= 5) { st.tier = 4; st.done++; Store.p.trophies.push({ id: 'career-' + sport, sport, kind: 'career', date: Date.now() }); } } else ev = 'retry'; st.step = 0; st.passed = 0; }
  Store.save(); return ev;
}

// ---------------------------------------------------------------- cups (3 stages)
export function cupStages(sport) { return SPORT[sport].fmt === 'duel' ? ['qf', 'sf', 'final'] : ['heat', 'semi', 'final']; }
export function cupPass(sport, stage, res) { if (SPORT[sport].fmt === 'duel') return !!res.won; return stage === 'final' ? res.place <= 3 : res.place <= (stage === 'heat' ? 4 : 3); }

// ---------------------------------------------------------------- daily challenge
export function todayKey() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
export function dailyChallenge() { const k = todayKey(), r = makeRng(hashStr(k) + 5), sport = r.pick(SPORTS).id; return { key: k, sport, opts: randomOpts(sport, r), diff: 2 + r.int(0, 1), seed: 1000 + (hashStr(k) % 90000) }; }

// ---------------------------------------------------------------- achievements
const played = () => Object.keys(Store.p.stats).filter((k) => Store.p.stats[k].played > 0).length;
export const ACH = [
  { id: 'first', test: () => Store.p.totals.wins >= 1 }, { id: 'wins10', test: () => Store.p.totals.wins >= 10 }, { id: 'wins50', test: () => Store.p.totals.wins >= 50 },
  { id: 'played25', test: () => Store.p.totals.matches >= 25 }, { id: 'allsports', test: () => played() >= SPORTS.length }, { id: 'winsall', test: () => SPORTS.every((s) => (Store.p.stats[s.id] || {}).won > 0) },
  { id: 'gold3', test: () => Store.p.medals.gold >= 3 }, { id: 'gold15', test: () => Store.p.medals.gold >= 15 }, { id: 'legend', test: (c) => c && c.res && c.res.won && c.diff >= 5 && !c.res.training },
  { id: 'perfect', test: (c) => c && c.res && (c.res.perf || 0) >= 0.95 && !c.res.training }, { id: 'rec5', test: () => Object.keys(Store.p.records).length >= 5 }, { id: 'rec20', test: () => Object.keys(Store.p.records).length >= 20 },
  { id: 'tier', test: () => Object.keys(Store.p.career).some((k) => Store.p.career[k].tier >= 1 || Store.p.career[k].done) }, { id: 'career', test: () => Object.keys(Store.p.career).some((k) => Store.p.career[k].done > 0) },
  { id: 'cup', test: () => Store.p.trophies.some((x) => x.kind === 'cup') }, { id: 'games', test: () => Store.p.trophies.some((x) => x.kind === 'games') },
  { id: 'daily', test: () => (Store.p.dailyCount || 0) >= 1 }, { id: 'daily7', test: () => (Store.p.dailyCount || 0) >= 7 },
  { id: 'upgrade', test: () => (Store.p.upgradeCount || 0) >= 10 }, { id: 'rich', test: () => Store.p.coins >= 1000 }, { id: 'level10', test: () => Store.p.level >= 10 }, { id: 'train', test: () => (Store.p.trainCount || 0) >= 10 },
];
export function checkAch(ctx) { const out = []; ACH.forEach((a) => { if (!Store.p.ach[a.id] && a.test(ctx)) { Store.p.ach[a.id] = Date.now(); Store.addCoins(50); out.push(a.id); } }); if (out.length) Store.save(); return out; }

// ---------------------------------------------------------------- record a finished match into the profile
export function applyResult(sport, cfg, res, kind) {
  const p = Store.p, S = Store.stat(sport), out = { newRecord: false, levelUp: 0, ach: [], xp: 0, coins: 0 };
  if (res.training) { p.trainCount = (p.trainCount || 0) + 1; } else { S.played++; if (res.won) S.won++; else S.lost++; p.totals.matches++; if (res.won) p.totals.wins++; if (res.medal) { p.medals[res.place === 1 ? 'gold' : res.place === 2 ? 'silver' : 'bronze']++; }
    p.history.unshift({ sport, won: !!res.won, kind, diff: cfg.diff, date: Date.now(), place: res.place }); if (p.history.length > 40) p.history.length = 40; }
  if (res.record && res.record.value != null) out.newRecord = Store.record(res.record.key, res.record.value, res.record.better, res.record.unit) && !res.training;
  const r = rewards(sport, res, cfg.diff, kind); if (out.newRecord) r.coins += 25; out.xp = r.xp; out.coins = r.coins; out.levelUp = Store.addXp(r.xp); Store.addCoins(r.coins); Store.save();
  out.ach = checkAch({ res, diff: cfg.diff }); return out;
}
