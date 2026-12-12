// App shell: screens (home, sports, setup, career, cups, games, daily, profile, stats, settings, about, result), match flows, lifecycle.
import { h, clearEl, makeRng, clamp } from '../core/util.js';
import { t, num, fmtTime, setLang, getLang, setDigitsFa, isRTL, missing } from '../core/i18n.js';
import { Store } from '../core/store.js';
import { Sound } from '../core/audio.js';
import { Engine, Input, setMirror, W, H } from '../core/engine.js';
import { personSide, resolveLook, LOOKS, vgrad } from '../core/draw.js';
import { COUNTRIES, countryName, randName } from '../core/field.js';
import { SPORTS, SPORT, DIFFS, TIERS, PTS, ACH, buildCfg, makeMatch, defaultOpts, randomOpts, recordLabel, fmtRecord, careerState, careerDiff, careerAdvance, passed, cupStages, cupPass, dailyChallenge, todayKey, applyResult, checkAch } from '../data/data.js';
import '../data/strings.js';

const $ = (id) => document.getElementById(id);
const S = { stack: [], eng: null, play: null, thumbs: {}, tq: [], tbusy: false, games: null, modal: null, paused: false, last: null };
const LOOK0 = { skin: 1, hair: 0, hairColor: 1, shirt: 0, shorts: 0, number: 7 };
const THUMB_T = { tennis: 16, badminton: 12, tabletennis: 10, golf: 9, basketball: 9, boxing: 12, fencing: 10, athletics: 6, swimming: 7, cycling: 8, rowing: 8, archery: 9, weightlifting: 5, diving: 6, gymnastics: 9, skateboarding: 7 };

// ------------------------------------------------------------------------------------------ small UI helpers
const btn = (label, fn, cls) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: fn }, label);
const chip = (label, on, fn) => h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), onclick: fn }, label);
const sec = (title, ...kids) => h('div', { class: 'sec' }, title ? h('div', { class: 'sec-t' }, title) : null, ...kids);
function toast(s) { const el = $('toast'); el.textContent = s; el.className = 'show'; clearTimeout(toast._t); toast._t = setTimeout(() => { el.className = ''; }, 2200); }
function openModal(content, dismiss) { closeModal(); const m = $('modal'); clearEl(m); m.appendChild(h('div', { class: 'mbox' }, content)); m.className = 'show'; S.modal = { dismiss: dismiss !== false }; if (dismiss !== false) m.onclick = (e) => { if (e.target === m) closeModal(); }; }
function closeModal() { const m = $('modal'); m.className = ''; clearEl(m); S.modal = null; }
function confirmBox(msg, yes, onYes) { openModal([h('div', { class: 'mtxt' }, msg), h('div', { class: 'row c' }, btn(t('ui.cancel'), closeModal, 'ghost'), btn(yes, () => { closeModal(); onYes(); }, 'warn'))]); }
function stars(n) { return h('span', { class: 'pips' }, [0, 1, 2, 3, 4].map((i) => h('i', { class: i < n ? 'on' : '' }))); }
function coinChip() { const p = Store.p, li = Store.levelInfo(); return h('div', { class: 'chips' }, h('div', { class: 'pill lv' }, t('ui.lv') + ' ' + num(p.level), h('div', { class: 'xpb' }, h('b', { style: { width: Math.round(li.frac * 100) + '%' } }))), h('div', { class: 'pill coin' }, num(p.coins))); }
function page(title, body, o) { o = o || {}; const hd = h('div', { class: 'hd' }, o.noBack ? null : h('button', { type: 'button', class: 'back', 'aria-label': t('ui.back'), onclick: () => back() }), h('div', { class: 'ttl' }, title), o.noChips ? null : coinChip()); return h('div', { class: 'page ' + (o.cls || '') }, hd, h('div', { class: 'bd' }, body)); }
const sportName = (id) => t('sport.' + id);
const diffName = (d) => t('diff.' + DIFFS[d]);
function optLabel(sport, o) { return SPORT[sport].opts.filter((p) => p.key !== 'len' || true).map((p) => t(p.vp + o[p.key])).join(' · '); }

// ------------------------------------------------------------------------------------------ thumbnails (rendered from real auto-played matches)
function makeThumb(id) {
  const sp = SPORT[id]; Sound.mute(true);
  try {
    const rng = makeRng(33), cfg = { diff: 2, seed: 11, opts: Object.assign(defaultOpts(id), id === 'athletics' ? { event: '100' } : {}), training: false, auto: true, me: { name: 'You', look: LOOK0, attrs: { power: 0.7, speed: 0.7, accuracy: 0.7, stamina: 0.7 } }, opp: { name: 'Rival', look: { skin: 2, hair: 1, hairColor: 2, shirt: 2, shorts: 1, number: 9 } } };
    void rng; const m = sp.make(cfg), inp = new Input(), n = Math.round((THUMB_T[id] || 8) * 60); for (let i = 0; i < n && !m.done; i++) { m.update(1 / 60, inp); inp.tick(1 / 60); }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d'); m.draw(ctx, inp, 8); const out = document.createElement('canvas'); out.width = 480; out.height = 270; out.getContext('2d').drawImage(cv, 0, 0, 480, 270);
    return out.toDataURL('image/jpeg', 0.82);
  } catch (e) { return ''; } finally { Sound.mute(false); }
}
function ensureThumbs() {
  SPORTS.forEach((s) => { if (!S.thumbs[s.id] && S.tq.indexOf(s.id) < 0) S.tq.push(s.id); }); if (S.tbusy) return; S.tbusy = true;
  const step = () => { const id = S.tq.shift(); if (!id) { S.tbusy = false; return; } S.thumbs[id] = makeThumb(id); document.querySelectorAll('[data-th="' + id + '"]').forEach((el) => { el.style.backgroundImage = 'url(' + S.thumbs[id] + ')'; el.className += ' ld'; }); setTimeout(step, 24); };
  setTimeout(step, 60);
}
const thumbEl = (id, cls) => { const el = h('div', { class: 'th ' + (cls || ''), 'data-th': id, style: { backgroundColor: SPORT[id].color } }); if (S.thumbs[id]) { el.style.backgroundImage = 'url(' + S.thumbs[id] + ')'; el.className += ' ld'; } return el; };

// ------------------------------------------------------------------------------------------ router
function top() { return S.stack[S.stack.length - 1]; }
function go(name, p) { S.stack.push({ name, p }); render(); }
function replace(name, p) { S.stack[S.stack.length - 1] = { name, p }; render(); }
function back() { if (S.stack.length > 1) { S.stack.pop(); render(); return 'menu'; } return 'exit'; }
function render() {
  const root = $('screen'); clearEl(root); $('game').className = 'hidden'; root.className = ''; const cur = top(); const fn = SCREENS[cur.name]; root.appendChild(fn(cur.p || {})); root.scrollTop = 0; ensureThumbs();
  if (Store.p.settings.music) Sound.startMusic();
}
// called by the Android shell on the hardware back button
function androidBack() {
  if (S.busy) return 'busy'; if (S.modal) { if (S.modal.dismiss) closeModal(); return 'menu'; }
  if (S.play) { S.eng.togglePause(); return 'game'; } return back();
}

// ------------------------------------------------------------------------------------------ screens
const SCREENS = {
  home() {
    const p = Store.p, today = dailyChallenge(), done = p.daily.date === today.key && p.daily.done;
    const tile = (k, fn, cls) => h('button', { type: 'button', class: 'tile ' + (cls || ''), onclick: fn }, h('b', null, t('home.' + k)), h('span', null, t('home.' + k + '.d')));
    const bg = h('div', { class: 'mosaic' }, SPORTS.slice(0, 8).map((s) => thumbEl(s.id)));
    return h('div', { class: 'page home' }, bg, h('div', { class: 'hd' }, h('button', { type: 'button', class: 'pill setbtn', onclick: () => go('settings') }, t('home.settings')), h('div', { class: 'ttl' }), coinChip()),
      h('div', { class: 'bd' }, h('div', { class: 'hero' }, h('h1', null, t('app.title')), h('p', null, t('app.tag'))),
        h('div', { class: 'tiles' }, tile('play', () => go('sports'), 'big'), tile('career', () => go('careers')), tile('cups', () => go('cups')), tile('games', () => go('gamesStart')), tile('daily', () => go('daily'), done ? 'dim' : ''), tile('profile', () => go('profile')), tile('stats', () => go('stats'))),
        h('div', { class: 'foot' }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); go('about'); } }, t('app.by') + ' Hamid & Hamed Yarali'))));
  },
  sports() { return page(t('home.play'), h('div', { class: 'grid' }, SPORTS.map((s) => h('button', { type: 'button', class: 'card', style: { borderColor: s.color }, onclick: () => go('setup', { sport: s.id }) }, thumbEl(s.id), h('div', { class: 'cn' }, sportName(s.id)), h('div', { class: 'cs' }, t('fmt.' + s.fmt)))))); },
  setup(p) {
    const sp = SPORT[p.sport], st = S.last && S.last.sport === p.sport ? S.last : { diff: 2, opts: defaultOpts(p.sport), training: false }; const cur = { diff: st.diff, opts: Object.assign({}, st.opts), training: st.training };
    const wrap = h('div', { class: 'setup' }), draw = () => {
      clearEl(wrap); const stt = Store.stat(p.sport);
      wrap.appendChild(h('div', { class: 'sl' }, thumbEl(p.sport, 'big'), h('div', { class: 'desc' }, t('desc.' + p.sport)), btn(t('ui.how'), () => showHelp(p.sport), 'ghost'), h('div', { class: 'mini' }, t('stat.played') + ': ' + num(stt.played) + '  ·  ' + t('stat.won') + ': ' + num(stt.won))));
      const r = h('div', { class: 'sr' }); r.appendChild(sec(t('ui.mode'), h('div', { class: 'chips' }, chip(t('mode.match'), !cur.training, () => { cur.training = false; draw(); }), chip(t('mode.train'), cur.training, () => { cur.training = true; draw(); }))));
      sp.opts.forEach((o) => r.appendChild(sec(t(o.label), h('div', { class: 'chips w' }, o.vals.map((v) => chip(t(o.vp + v), cur.opts[o.key] === v, () => { cur.opts[o.key] = v; draw(); }))))));
      if (!cur.training) r.appendChild(sec(t('ui.diff'), h('div', { class: 'chips w' }, DIFFS.map((d, i) => chip(t('diff.' + d), cur.diff === i, () => { cur.diff = i; draw(); })))));
      r.appendChild(btn(t('ui.start'), () => { S.last = { sport: p.sport, diff: cur.diff, opts: cur.opts, training: cur.training }; startMatch(p.sport, { diff: cur.diff, opts: cur.opts, training: cur.training }, { kind: cur.training ? 'train' : 'quick' }); }, 'go')); wrap.appendChild(r);
    }; draw(); return page(sportName(p.sport), wrap);
  },
  careers() { return page(t('home.career'), h('div', { class: 'grid' }, SPORTS.map((s) => { const c = careerState(s.id); return h('button', { type: 'button', class: 'card', style: { borderColor: s.color }, onclick: () => go('career', { sport: s.id }) }, thumbEl(s.id), h('div', { class: 'cn' }, sportName(s.id)), h('div', { class: 'cs' }, c.done ? t('career.done') : t('tier.' + TIERS[c.tier])), stars(c.done ? 5 : c.tier)); }))); },
  career(p) {
    const c = careerState(p.sport), diff = careerDiff(c);
    const ladder = TIERS.map((tn, i) => h('div', { class: 'step' + (i < c.tier ? ' done' : i === c.tier ? ' cur' : '') }, h('b', null, t('tier.' + tn)), h('span', null, i < c.tier || (c.done && i === 4) ? t('ui.done') : i === c.tier ? t('career.match') + ' ' + num(c.step + 1) + '/' + num(3) : t('ui.locked'))));
    return page(sportName(p.sport), h('div', { class: 'setup' }, h('div', { class: 'sl' }, thumbEl(p.sport, 'big'), h('div', { class: 'desc' }, t('career.rule'))), h('div', { class: 'sr' }, h('div', { class: 'ladder' }, ladder), h('div', { class: 'mini' }, t('diff.' + DIFFS[diff]) + ' · ' + t('career.passed') + ' ' + num(c.passed) + '/' + num(c.step)), btn(c.done ? t('career.again') : t('ui.play'), () => startCareer(p.sport), 'go'))));
  },
  cups() { return page(t('home.cups'), h('div', { class: 'grid' }, SPORTS.map((s) => { const c = Store.p.tourn[s.id]; return h('button', { type: 'button', class: 'card', style: { borderColor: s.color }, onclick: () => go('cup', { sport: s.id }) }, thumbEl(s.id), h('div', { class: 'cn' }, sportName(s.id)), h('div', { class: 'cs' }, c ? t('cup.resume') : t('cup.new'))); }))); },
  cup(p) {
    const sp = p.sport, c = Store.p.tourn[sp], stages = cupStages(sp); const wrap = h('div', { class: 'setup' });
    if (!c) { const cur = { diff: 2 }; const draw = () => { clearEl(wrap); wrap.appendChild(h('div', { class: 'sl' }, thumbEl(sp, 'big'), h('div', { class: 'desc' }, t(SPORT[sp].fmt === 'duel' ? 'cup.ruleDuel' : 'cup.ruleRace')))); wrap.appendChild(h('div', { class: 'sr' }, sec(t('ui.diff'), h('div', { class: 'chips w' }, DIFFS.map((d, i) => chip(t('diff.' + d), cur.diff === i, () => { cur.diff = i; draw(); })))), btn(t('cup.start'), () => { const r = makeRng(Date.now() & 0xffff); Store.p.tourn[sp] = { diff: cur.diff, stage: 0, opts: randomOpts(sp, r), seed: 100 + r.int(0, 8000), log: [] }; Store.save(); replace('cup', { sport: sp }); }, 'go'))); }; draw(); return page(sportName(sp), wrap); }
    wrap.appendChild(h('div', { class: 'sl' }, thumbEl(sp, 'big'), h('div', { class: 'desc' }, optLabel(sp, c.opts) + ' · ' + diffName(c.diff)))); const r = h('div', { class: 'sr' });
    r.appendChild(h('div', { class: 'ladder' }, stages.map((s, i) => { const lg = c.log[i]; return h('div', { class: 'step' + (i < c.stage ? ' done' : i === c.stage ? ' cur' : '') }, h('b', null, t('stage.' + s)), h('span', null, lg ? (SPORT[sp].fmt === 'duel' ? t('res.won') : t('res.place', { p: num(lg.place), n: num(6) })) : i === c.stage ? t('ui.next') : t('ui.locked'))); })));
    r.appendChild(btn(t('cup.play') + ' - ' + t('stage.' + stages[c.stage]), () => startCup(sp), 'go')); r.appendChild(btn(t('cup.leave'), () => confirmBox(t('cup.leaveQ'), t('cup.leave'), () => { delete Store.p.tourn[sp]; Store.save(); back(); }), 'ghost')); wrap.appendChild(r); return page(sportName(sp), wrap);
  },
  gamesStart() {
    const cur = { diff: 2 }; const wrap = h('div', { class: 'setup' }), draw = () => { clearEl(wrap); wrap.appendChild(h('div', { class: 'sl' }, h('div', { class: 'ringsbig' }), h('div', { class: 'desc' }, t('games.rule')))); wrap.appendChild(h('div', { class: 'sr' }, sec(t('ui.diff'), h('div', { class: 'chips w' }, DIFFS.map((d, i) => chip(t('diff.' + d), cur.diff === i, () => { cur.diff = i; draw(); })))), btn(t('games.start'), () => { startGames(cur.diff); }, 'go'))); }; draw(); return page(t('home.games'), wrap);
  },
  gamesHub() {
    const g = S.games; if (!g) return SCREENS.home(); const fin = g.idx >= g.events.length; const rows = [{ name: Store.p.name || t('player.default'), pts: g.pts, me: true, c: Store.p.country }].concat(g.rivals.map((r) => ({ name: countryName(r.c), pts: r.pts, me: false, c: r.c }))).sort((a, b) => b.pts - a.pts);
    const ev = h('div', { class: 'ladder' }, g.events.map((e, i) => h('div', { class: 'step' + (i < g.idx ? ' done' : i === g.idx ? ' cur' : '') }, h('b', null, sportName(e.sport)), h('span', null, e.place ? t('res.place', { p: num(e.place), n: num(6) }) + ' · +' + num(PTS[e.place - 1]) : optLabel(e.sport, e.opts)))));
    const tbl = h('table', { class: 'tbl' }, rows.map((r, i) => h('tr', { class: r.me ? 'me' : '' }, h('td', null, num(i + 1)), h('td', null, r.me ? Store.p.name || t('player.default') : r.name), h('td', null, num(r.pts)))));
    const act = fin ? btn(t('ui.done'), () => { const first = rows[0].me; if (first) { Store.p.trophies.push({ id: 'games', sport: 'all', kind: 'games', date: Date.now() }); Store.p.medals.gold++; Store.addCoins(300); checkAch(); Store.save(); toast(t('games.won')); } S.games = null; S.stack = [S.stack[0]]; render(); }, 'go') : btn(t('games.next') + ' - ' + sportName(g.events[g.idx].sport), () => startGamesEvent(), 'go');
    return page(t('home.games'), h('div', { class: 'setup' }, h('div', { class: 'sl' }, ev), h('div', { class: 'sr' }, tbl, act)), { noBack: false });
  },
  daily() {
    const d = dailyChallenge(), p = Store.p, done = p.daily.date === d.key && p.daily.done;
    return page(t('home.daily'), h('div', { class: 'setup' }, h('div', { class: 'sl' }, thumbEl(d.sport, 'big')), h('div', { class: 'sr' }, h('div', { class: 'desc' }, sportName(d.sport) + ' · ' + optLabel(d.sport, d.opts) + ' · ' + diffName(d.diff)), h('div', { class: 'desc' }, t(SPORT[d.sport].fmt === 'duel' ? 'daily.goalDuel' : 'daily.goalRace')), h('div', { class: 'mini' }, t('daily.reward')), done ? h('div', { class: 'okbox' }, t('daily.done')) : btn(t('ui.start'), () => startMatch(d.sport, { diff: d.diff, opts: d.opts, seed: d.seed }, { kind: 'daily' }), 'go'))));
  },
  profile() { return profileScreen(); },
  stats() { return statsScreen(); },
  settings() { return settingsScreen(); },
  about() {
    return page(t('home.about'), h('div', { class: 'about' }, h('h2', null, t('app.title')), h('p', { class: 'by' }, t('app.by') + ' Hamid & Hamed Yarali'), h('p', null, t('about.text')), h('p', { class: 'mini' }, t('about.ver') + ' 1.0.0'), h('p', { class: 'mini' }, t('about.lic')), h('p', { class: 'mini' }, t('about.fiction'))));
  },
  result(p) { return resultScreen(p); },
};

// ------------------------------------------------------------------------------------------ help / pause
function showHelp(sport, then) {
  const lines = t('help.' + sport).split('\n'); openModal([h('h3', null, sportName(sport)), h('ul', { class: 'help' }, lines.map((l) => h('li', null, l))), h('p', { class: 'mini' }, t('help.common')), h('div', { class: 'row c' }, btn(t('ui.ok'), () => { closeModal(); if (then) then(); }, 'go'))]);
}

// ------------------------------------------------------------------------------------------ playing
function applySettings() {
  const s = Store.p.settings; setLang(s.lang); setDigitsFa(s.digitsFa); Sound.apply(s); setMirror(s.mirror); if (S.eng) { S.eng.setQuality(s.quality); S.eng.inp.sens = s.sens; }
}
function startMatch(sport, o, ctx) {
  const cfg = buildCfg(sport, o); ctx = Object.assign({ sport, o }, ctx); const first = !Store.p.settings.tutorial[sport]; showGame(); const m = makeMatch(sport, cfg); S.play = { sport, cfg, ctx, m }; Sound.init(); Sound.stopMusic();
  S.eng.run(m, { onDone: (res) => onDone(res), onPause: (v) => showPause(v), gesture: () => Sound.init() });
  if (first) { Store.p.settings.tutorial[sport] = 1; Store.save(); S.eng.togglePause(true); showHelp(sport, () => S.eng.togglePause(false)); }
}
function showGame() { $('game').className = ''; $('screen').className = 'off'; S.eng.fit(); }
function hidePauseUI() { clearEl($('pause')); $('pause').className = ''; }
function showPause(v) {
  const pe = $('pause'); clearEl(pe); if (!v) { pe.className = ''; return; } pe.className = 'show'; const pl = S.play;
  pe.appendChild(h('div', { class: 'mbox' }, h('h3', null, t('ui.paused')), h('div', { class: 'col' }, btn(t('ui.resume'), () => S.eng.togglePause(false), 'go'), btn(t('ui.how'), () => showHelp(pl.sport), 'ghost'), btn(t('ui.restart'), () => { const { sport, ctx, cfg } = pl; hidePauseUI(); startMatch(sport, { diff: cfg.diff, opts: cfg.opts, training: cfg.training, seed: ctx.kind === 'daily' ? cfg.seed : undefined, oppName: ctx.oppName, field: cfg.field }, ctx); }, 'ghost'), btn(t('ui.quit'), () => { quitMatch(); }, 'warn'))));
}
function quitMatch() { if (!S.play) return; S.eng.stop(); S.play = null; hidePauseUI(); Sound.mute(false); render(); }
function onDone(res) {
  const pl = S.play; if (!pl) return; S.eng.stop(); S.play = null; hidePauseUI(); const { sport, cfg, ctx } = pl; const out = applyResult(sport, cfg, res, ctx.kind); const info = { sport, cfg, ctx, res, out, extra: {} };
  if (ctx.kind === 'career') { const ok = passed(sport, res); info.extra.ev = careerAdvance(sport, ok); info.extra.ok = ok; }
  else if (ctx.kind === 'cup') { const c = Store.p.tourn[sport], st = cupStages(sport)[c.stage], ok = cupPass(sport, st, res); c.log.push({ stage: st, place: res.place, won: !!res.won }); info.extra.ok = ok; info.extra.stage = st;
    if (ok) { c.stage++; if (c.stage >= 3) { const gold = SPORT[sport].fmt === 'duel' || res.place === 1; info.extra.finished = true; info.extra.gold = gold; if (gold) { Store.p.trophies.push({ id: 'cup-' + sport, sport, kind: 'cup', date: Date.now() }); Store.addCoins(200); } delete Store.p.tourn[sport]; } } else { info.extra.out = true; delete Store.p.tourn[sport]; } }
  else if (ctx.kind === 'games') { const g = S.games, e = g.events[g.idx]; e.place = res.place; g.pts += PTS[res.place - 1]; const rng = makeRng(g.idx * 31 + 7), others = rng.shuffle([1, 2, 3, 4, 5, 6].filter((x) => x !== res.place)); g.rivals.forEach((r, i) => { r.pts += PTS[others[i] - 1]; }); g.idx++; }
  else if (ctx.kind === 'daily') { const ok = passed(sport, res); info.extra.ok = ok; if (ok && !(Store.p.daily.date === todayKey() && Store.p.daily.done)) { Store.p.daily = { date: todayKey(), done: true }; Store.p.dailyCount = (Store.p.dailyCount || 0) + 1; Store.addCoins(150); info.extra.daily = true; } }
  info.out.ach = info.out.ach.concat(checkAch({ res, diff: cfg.diff })); Store.save(true); go('result', info);
}
function startCareer(sport) { const c = careerState(sport), r = makeRng(c.tier * 97 + c.step * 13 + c.done * 5 + (Store.p.totals.matches || 0)); startMatch(sport, { diff: careerDiff(c), opts: randomOpts(sport, r) }, { kind: 'career' }); }
function startCup(sport) { const c = Store.p.tourn[sport], r = makeRng(c.seed), names = []; for (let i = 0; i < 5; i++) names.push(randName(r)); startMatch(sport, { diff: clamp(c.diff + c.stage - (c.diff > 3 ? 1 : 0), 0, 5), opts: c.opts, seed: c.seed + c.stage * 7, oppName: names[c.stage], field: names }, { kind: 'cup', oppName: names[c.stage] }); }
function startGames(diff) {
  const r = makeRng(Date.now() & 0xffff), pool = r.shuffle(SPORTS.map((s) => s.id).filter((i) => i !== 'weightlifting')), cs = r.shuffle(COUNTRIES.filter((c) => c.c !== Store.p.country));
  S.games = { diff, idx: 0, pts: 0, events: pool.slice(0, 5).map((sport) => ({ sport, opts: randomOpts(sport, r), place: 0 })), rivals: cs.slice(0, 5).map((c) => ({ c: c.c, pts: 0 })) }; replace('gamesHub');
}
function startGamesEvent() { const g = S.games, e = g.events[g.idx]; startMatch(e.sport, { diff: g.diff, opts: e.opts }, { kind: 'games' }); }

// ------------------------------------------------------------------------------------------ result screen
function fmtBoardVal(res, v) { if (res.unit === 's') return v >= 900 ? t('ath.dq') : fmtTime(v); if (res.unit === 'm') return num(v.toFixed(2)) + ' m'; if (res.unit === 'kg') return v ? num(Math.round(v)) + ' kg' : '-'; if (res.unit === 'pts') return num(Math.abs(v - Math.round(v)) < 0.005 ? Math.round(v) : v.toFixed(2)); return num(String(v)); }
function resultScreen(info) {
  const { sport, cfg, ctx, res, out, extra } = info, duel = SPORT[sport].fmt === 'duel';
  const head = res.training ? t('res.training') : duel ? (res.won ? t('res.won') : t('res.lost')) : res.place === 1 ? t('res.first') : t('res.place', { p: num(res.place), n: num(res.n) });
  const medal = res.medal ? h('div', { class: 'medal m' + res.place }, num(res.place)) : null, scoreLine = res.score && duel ? h('div', { class: 'sc' }, (Array.isArray(res.score) ? res.score.map((x) => num(x)).join(' - ') : '') + (res.line ? '  (' + res.line + ')' : '')) : null;
  const rows = (res.rows || []).map((r) => h('tr', null, h('td', null, t(r[0])), h('td', null, String(r[1]))));
  const board = res.board ? h('table', { class: 'tbl' }, res.board.map((b, i) => h('tr', { class: b.me ? 'me' : '' }, h('td', null, num(i + 1)), h('td', null, b.me ? (Store.p.name || t('player.default')) : b.name), h('td', null, fmtBoardVal(res, b.v))))) : null;
  const rw = h('div', { class: 'rw' }, h('span', { class: 'pill xp' }, '+' + num(out.xp) + ' ' + t('ui.xp')), h('span', { class: 'pill coin' }, '+' + num(out.coins)), out.newRecord ? h('span', { class: 'pill rec' }, t('res.record')) : null, out.levelUp ? h('span', { class: 'pill lv' }, t('res.levelUp') + ' ' + num(Store.p.level)) : null);
  const notes = []; if (extra.ev === 'tier') notes.push(t('career.tierUp')); if (extra.ev === 'complete') notes.push(t('career.complete')); if (extra.ev === 'retry') notes.push(t('career.retry')); if (extra.finished) notes.push(extra.gold ? t('cup.champion') : t('cup.runner')); else if (extra.out) notes.push(t('cup.out')); else if (extra.ok && ctx.kind === 'cup') notes.push(t('cup.advance')); if (extra.daily) notes.push(t('daily.done'));
  out.ach.forEach((id) => notes.push(t('ach.unlocked') + ': ' + t('ach.' + id)));
  const acts = []; const again = () => { go0(); startMatch(sport, { diff: cfg.diff, opts: cfg.opts, training: cfg.training, seed: ctx.kind === 'daily' ? cfg.seed : undefined, oppName: ctx.oppName, field: cfg.field }, ctx); }; const go0 = () => { S.stack.pop(); };
  if (ctx.kind === 'quick' || ctx.kind === 'train') acts.push(btn(t('ui.again'), again, 'go'));
  if (ctx.kind === 'career') acts.push(btn(t('ui.next'), () => { S.stack.pop(); render(); startCareer(sport); }, 'go'));
  if (ctx.kind === 'cup' && !extra.finished && !extra.out) acts.push(btn(t('ui.next'), () => { S.stack.pop(); render(); startCup(sport); }, 'go'));
  if (ctx.kind === 'games') acts.push(btn(t('ui.next'), () => { S.stack.pop(); render(); }, 'go'));
  acts.push(btn(ctx.kind === 'games' ? t('games.table') : t('ui.menu'), () => back(), acts.length ? 'ghost' : 'go'));
  return h('div', { class: 'page res' }, h('div', { class: 'bd' }, h('div', { class: 'rl' }, h('div', { class: 'rh ' + (res.won || res.medal ? 'win' : 'lose') }, medal, h('div', null, h('h2', null, head), h('div', { class: 'rs' }, sportName(sport) + ' · ' + diffName(cfg.diff))), scoreLine), h('table', { class: 'tbl' }, rows), rw, notes.length ? h('div', { class: 'notes' }, notes.map((n) => h('div', null, n))) : null), h('div', { class: 'rr' }, board, h('div', { class: 'row c' }, acts))));
}

// ------------------------------------------------------------------------------------------ profile + upgrades
function profileScreen() {
  const p = Store.p, wrap = h('div', { class: 'prof' }), pv = h('canvas', { width: 240, height: 320, class: 'pv' });
  const paint = () => { const c = pv.getContext('2d'); vgrad(c, 0, 0, 240, 320, '#24305e', '#111a38'); c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(120, 292, 62, 11, 0, 0, Math.PI * 2); c.fill(); personSide(c, { x: 120, y: 290, s: 1.55, dir: 1, look: resolveLook(p.look), pose: { lean: 0.03, armL: [0.2, 0.3], armR: [-0.15, 0.3] } }); };
  const sw = (arr, key, cur) => h('div', { class: 'sws' }, arr.map((col, i) => h('button', { type: 'button', class: 'sw' + (cur === i ? ' on' : ''), style: { background: col }, 'aria-label': String(i + 1), onclick: () => { p.look[key] = i; Store.save(); paint(); redraw(); } })));
  let up = S.upSport || 'basketball'; const form = h('div', { class: 'pf' }), redraw = () => {
    clearEl(form); const L = p.look;
    form.appendChild(sec(t('prof.name'), h('input', { type: 'text', class: 'inp', maxlength: 18, value: p.name, placeholder: t('player.default'), oninput: (e) => { p.name = e.target.value.slice(0, 18); Store.save(); } })));
    form.appendChild(sec(t('prof.country'), h('select', { class: 'inp', onchange: (e) => { p.country = e.target.value; Store.save(); } }, COUNTRIES.map((c) => h('option', { value: c.c, selected: c.c === p.country }, countryName(c.c))))));
    form.appendChild(sec(t('prof.skin'), sw(LOOKS.skin, 'skin', L.skin))); form.appendChild(sec(t('prof.hair'), h('div', { class: 'chips w' }, [0, 1, 2, 3, 4, 5].map((i) => chip(num(i + 1), L.hair === i, () => { L.hair = i; Store.save(); paint(); redraw(); }))), sw(LOOKS.hair, 'hairColor', L.hairColor)));
    form.appendChild(sec(t('prof.shirt'), sw(LOOKS.shirt, 'shirt', L.shirt))); form.appendChild(sec(t('prof.shorts'), sw(LOOKS.shorts, 'shorts', L.shorts)));
    form.appendChild(sec(t('prof.number'), h('input', { type: 'number', class: 'inp s', min: 0, max: 99, value: L.number == null ? 7 : L.number, oninput: (e) => { L.number = clamp(parseInt(e.target.value, 10) || 0, 0, 99); Store.save(); paint(); } })));
    const u = Store.upg(up); form.appendChild(sec(t('prof.upgrades'), h('div', { class: 'chips w' }, SPORTS.map((s) => chip(sportName(s.id), up === s.id, () => { up = s.id; S.upSport = up; redraw(); }))),
      ['power', 'speed', 'accuracy', 'stamina'].map((a) => { const lv = Store.upg(up)[a], cost = Store.upgradeCost(lv); return h('div', { class: 'urow' }, h('b', null, t('attr.' + a)), h('span', { class: 'bar10' }, [...Array(10).keys()].map((i) => h('i', { class: i < lv ? 'on' : '' }))), lv >= 10 ? h('em', null, t('ui.max')) : btn(num(cost), () => { if (Store.p.coins < cost) { toast(t('ui.noCoins')); return; } Store.addCoins(-cost); Store.upg(up)[a]++; Store.p.upgradeCount = (Store.p.upgradeCount || 0) + 1; checkAch(); Store.save(); redraw(); }, 'buy')); }))); void u;
  };
  paint(); redraw(); wrap.appendChild(h('div', { class: 'pl' }, pv)); wrap.appendChild(form); return page(t('home.profile'), wrap);
}

// ------------------------------------------------------------------------------------------ stats / records / achievements
function statsScreen() {
  const p = Store.p; let tab = S.statTab || 'over'; const wrap = h('div', null), body = h('div', { class: 'sb' }), tabs = h('div', { class: 'chips w' });
  const draw = () => {
    clearEl(tabs); ['over', 'sports', 'rec', 'ach'].forEach((k) => tabs.appendChild(chip(t('stats.' + k), tab === k, () => { tab = k; S.statTab = k; draw(); }))); clearEl(body);
    if (tab === 'over') { const rate = p.totals.matches ? Math.round(100 * p.totals.wins / p.totals.matches) : 0; body.appendChild(h('div', { class: 'kv' }, [[t('stats.matches'), num(p.totals.matches)], [t('stats.wins'), num(p.totals.wins)], [t('stats.rate'), num(rate) + '%'], [t('stat.gold'), num(p.medals.gold)], [t('stat.silver'), num(p.medals.silver)], [t('stat.bronze'), num(p.medals.bronze)], [t('stats.trophies'), num(p.trophies.length)], [t('ui.lv'), num(p.level)], [t('stats.ach'), num(Object.keys(p.ach).length) + '/' + num(ACH.length)]].map((x) => h('div', { class: 'kvi' }, h('span', null, x[0]), h('b', null, x[1]))))); }
    if (tab === 'sports') body.appendChild(h('table', { class: 'tbl' }, h('tr', { class: 'th2' }, h('td', null, ''), h('td', null, t('stat.played')), h('td', null, t('stat.won'))), SPORTS.map((s) => { const x = Store.stat(s.id); return h('tr', null, h('td', null, sportName(s.id)), h('td', null, num(x.played)), h('td', null, num(x.won))); })));
    if (tab === 'rec') { const ks = Object.keys(p.records); body.appendChild(ks.length ? h('table', { class: 'tbl' }, ks.sort().map((k) => h('tr', null, h('td', null, recordLabel(k)), h('td', null, fmtRecord(p.records[k]))))) : h('div', { class: 'mini' }, t('stats.noRec'))); }
    if (tab === 'ach') body.appendChild(h('div', { class: 'achs' }, ACH.map((a) => h('div', { class: 'ach' + (p.ach[a.id] ? ' on' : '') }, h('b', null, t('ach.' + a.id)), h('span', null, t('ach.' + a.id + '.d'))))));
  }; draw(); wrap.appendChild(tabs); wrap.appendChild(body); return page(t('home.stats'), wrap);
}

// ------------------------------------------------------------------------------------------ settings
function settingsScreen() {
  const s = Store.p.settings, wrap = h('div', { class: 'sett' }); const set = (k, v) => { s[k] = v; Store.save(); applySettings(); replace('settings'); };
  const tog = (k, label) => h('div', { class: 'srow' }, h('span', null, label), h('button', { type: 'button', class: 'sw2' + (s[k] ? ' on' : ''), role: 'switch', 'aria-checked': s[k] ? 'true' : 'false', onclick: () => set(k, !s[k]) }, h('i')));
  wrap.appendChild(h('div', { class: 'srow' }, h('span', null, t('set.lang')), h('div', { class: 'chips' }, chip('فارسی', s.lang === 'fa', () => set('lang', 'fa')), chip('English', s.lang === 'en', () => set('lang', 'en')))));
  if (s.lang === 'fa') wrap.appendChild(tog('digitsFa', t('set.digits'))); wrap.appendChild(tog('sound', t('set.sound'))); wrap.appendChild(tog('music', t('set.music'))); wrap.appendChild(tog('mirror', t('set.mirror')));
  wrap.appendChild(h('div', { class: 'srow' }, h('span', null, t('set.quality')), h('div', { class: 'chips' }, [0, 1, 2].map((q) => chip(t('set.q' + q), s.quality === q, () => set('quality', q))))));
  wrap.appendChild(h('div', { class: 'srow' }, h('span', null, t('set.sens')), h('div', { class: 'chips' }, [[0.75, 'set.low'], [1, 'set.mid'], [1.3, 'set.high']].map((x) => chip(t(x[1]), Math.abs(s.sens - x[0]) < 0.01, () => set('sens', x[0]))))));
  wrap.appendChild(h('div', { class: 'srow' }, h('span', null, t('set.tut')), btn(t('set.reset'), () => { s.tutorial = {}; Store.save(); toast(t('ui.done')); }, 'ghost')));
  wrap.appendChild(h('div', { class: 'srow' }, h('span', null, t('set.backup')), h('div', { class: 'chips' }, btn(t('set.export'), () => { const code = Store.exportCode(); const ta = h('textarea', { class: 'inp ta', readonly: true }, code); openModal([h('h3', null, t('set.export')), h('p', { class: 'mini' }, t('set.exportHelp')), ta, h('div', { class: 'row c' }, btn(t('ui.copy'), () => { try { ta.select(); document.execCommand('copy'); toast(t('ui.copied')); } catch (e) { /* ignore */ } }, 'go'), btn(t('ui.ok'), closeModal, 'ghost'))]); }, 'ghost'), btn(t('set.import'), () => { const ta = h('textarea', { class: 'inp ta', placeholder: 'WSC1:...' }); openModal([h('h3', null, t('set.import')), ta, h('div', { class: 'row c' }, btn(t('ui.cancel'), closeModal, 'ghost'), btn(t('set.import'), () => { if (Store.importCode(ta.value)) { closeModal(); applySettings(); toast(t('set.importOk')); S.stack = [{ name: 'home' }]; render(); } else toast(t('set.importBad')); }, 'go'))]); }, 'ghost'))));
  wrap.appendChild(h('div', { class: 'srow' }, h('span', null, t('set.wipe')), btn(t('set.wipeBtn'), () => confirmBox(t('set.wipeQ'), t('set.wipeBtn'), () => { Store.reset(); Store.p.settings.lang = s.lang; applySettings(); toast(t('ui.done')); S.stack = [{ name: 'home' }]; render(); }), 'warn')));
  wrap.appendChild(h('div', { class: 'srow' }, h('span', null, t('home.about')), btn(t('ui.open'), () => go('about'), 'ghost'))); return page(t('home.settings'), wrap);
}

// ------------------------------------------------------------------------------------------ first run + boot
function welcome() {
  const inp = h('input', { type: 'text', class: 'inp', maxlength: 18, placeholder: t('player.default') }); const lg = h('div', { class: 'chips' });
  const draw = () => { clearEl(lg); lg.appendChild(chip('فارسی', Store.p.settings.lang === 'fa', () => { Store.p.settings.lang = 'fa'; applySettings(); welcome(); })); lg.appendChild(chip('English', Store.p.settings.lang === 'en', () => { Store.p.settings.lang = 'en'; applySettings(); welcome(); })); }; draw();
  openModal([h('h2', null, t('app.title')), h('p', { class: 'mini' }, t('app.by') + ' Hamid & Hamed Yarali'), lg, h('div', { class: 'mtxt' }, t('welcome.name')), inp, h('div', { class: 'row c' }, btn(t('ui.start'), () => { Store.p.name = (inp.value || '').trim().slice(0, 18); Store.p.settings.tutorial = Store.p.settings.tutorial || {}; Store.save(true); closeModal(); render(); Sound.init(); }, 'go'))], false);
}
export function boot() {
  Store.load(); applySettings(); S.eng = new Engine($('cv'), $('game')); applySettings(); S.stack = [{ name: 'home' }]; render();
  if (!Store.p.name && !Store.p.welcomed) { Store.p.welcomed = 1; Store.save(); welcome(); }
  const flush = () => { Store.save(true); }; window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); if (S.play && S.eng && !S.eng.paused) S.eng.togglePause(true); Sound.suspend(); } else Sound.resume(); });
  window.__ic = { back: androidBack, save: () => { Store.save(true); if (S.play && S.eng && !S.eng.paused) S.eng.togglePause(true); }, version: '1.0.0' }; window.__booted = true; const ld = $('loader'); if (ld) ld.parentNode.removeChild(ld);
  window.__wsc = { S, go, render, startMatch, Store, SPORTS }; window.__missing = missing;
}
void H; void isRTL; void getLang;
