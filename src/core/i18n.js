// Localization: Persian (RTL, default) + English (LTR). Extendable: add('de', {...}).
const dict = { fa: {}, en: {} };
let lang = 'fa';
let digitsFa = true;
export const missing = {}; // keys requested but not defined (checked by the test-suite)

export function add(l, obj) { dict[l] = Object.assign(dict[l] || {}, obj); }
export function addBoth(fa, en) { add('fa', fa); add('en', en); }
export function getLang() { return lang; }
export function isRTL() { return lang === 'fa'; }
export function setDigitsFa(v) { digitsFa = !!v; }

export function setLang(l) {
  lang = dict[l] ? l : 'fa';
  const d = document.documentElement;
  d.setAttribute('lang', lang);
  d.setAttribute('dir', lang === 'fa' ? 'rtl' : 'ltr');
  d.className = 'lang-' + lang;
}
export function t(key, vars) {
  let s = dict[lang][key];
  if (s == null) s = dict.en[key];
  if (s == null) { s = key; missing[key] = 1; }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  return s;
}
// pick from {fa,en} object
export function pick(o) { return o ? (o[lang] != null ? o[lang] : o.en) : ''; }

const FA = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
export function num(v) {
  const s = typeof v === 'string' ? v : String(v);
  if (lang !== 'fa' || !digitsFa) return s;
  return s.replace(/[0-9]/g, (d) => FA[+d]).replace(/\./g, '٫');
}
export function fmt(v, dec) { return num(typeof v === 'number' ? v.toFixed(dec == null ? 0 : dec) : v); }
// seconds -> m:ss.cc or ss.cc
export function fmtTime(sec, dec) {
  if (sec == null || !isFinite(sec)) return num('--');
  dec = dec == null ? 2 : dec;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const ss = (m > 0 && s < 10 ? '0' : '') + s.toFixed(dec);
  return num(m > 0 ? m + ':' + ss : ss);
}
