// Fictional athletes: names, countries and looks. All names are invented combinations (no real athletes).
import { makeRng } from './util.js';
import { getLang } from './i18n.js';

const FIRST = {
  fa: ['آرمان', 'بهراد', 'کیان', 'سامان', 'نیما', 'رامین', 'پویا', 'آریا', 'دانیال', 'شایان', 'مهرداد', 'کامران', 'سینا', 'فرهاد', 'یاسین', 'نوید', 'بردیا', 'هومن', 'آرش', 'پیمان'],
  en: ['Arman', 'Behrad', 'Kian', 'Saman', 'Nima', 'Ramin', 'Pouya', 'Arya', 'Daniel', 'Shayan', 'Mehrdad', 'Kamran', 'Sina', 'Farhad', 'Yasin', 'Navid', 'Bardia', 'Hooman', 'Arash', 'Peyman', 'Lucas', 'Mateo', 'Oliver', 'Kenji', 'Tomas', 'Viktor', 'Andre', 'Marek', 'Felix', 'Jonas'],
};
const LAST = {
  fa: ['کاویانی', 'رادمنش', 'شفیعی', 'نوری', 'سلطانی', 'پارسا', 'مرادی', 'آذری', 'خسروی', 'فرهمند', 'بهرامی', 'صالحی', 'تابان', 'زرین‌کمر', 'ایزدی', 'مهری', 'دلاور', 'کیانپور', 'سپهری', 'جهانگیر'],
  en: ['Kaviani', 'Radmanesh', 'Shafiei', 'Nouri', 'Soltani', 'Parsa', 'Moradi', 'Azari', 'Khosravi', 'Farhmand', 'Bahrami', 'Salehi', 'Taban', 'Zarrin', 'Izadi', 'Mehri', 'Delavar', 'Kianpour', 'Sepehri', 'Jahangir', 'Novak', 'Varga', 'Moreau', 'Lindqvist', 'Sato', 'Costa', 'Weber', 'Ortega', 'Petrov', 'Hale'],
};
export const COUNTRIES = [
  { c: 'IR', fa: 'ایران', en: 'Iran' }, { c: 'DE', fa: 'آلمان', en: 'Germany' }, { c: 'FR', fa: 'فرانسه', en: 'France' }, { c: 'ES', fa: 'اسپانیا', en: 'Spain' }, { c: 'IT', fa: 'ایتالیا', en: 'Italy' },
  { c: 'BR', fa: 'برزیل', en: 'Brazil' }, { c: 'AR', fa: 'آرژانتین', en: 'Argentina' }, { c: 'JP', fa: 'ژاپن', en: 'Japan' }, { c: 'KR', fa: 'کره جنوبی', en: 'South Korea' }, { c: 'CN', fa: 'چین', en: 'China' },
  { c: 'IN', fa: 'هند', en: 'India' }, { c: 'TR', fa: 'ترکیه', en: 'Turkey' }, { c: 'EG', fa: 'مصر', en: 'Egypt' }, { c: 'KE', fa: 'کنیا', en: 'Kenya' }, { c: 'NG', fa: 'نیجریه', en: 'Nigeria' },
  { c: 'GB', fa: 'بریتانیا', en: 'Great Britain' }, { c: 'SE', fa: 'سوئد', en: 'Sweden' }, { c: 'CA', fa: 'کانادا', en: 'Canada' }, { c: 'AU', fa: 'استرالیا', en: 'Australia' }, { c: 'MX', fa: 'مکزیک', en: 'Mexico' },
];
export function countryName(code) { const c = COUNTRIES.find((x) => x.c === code) || COUNTRIES[0]; return getLang() === 'fa' ? c.fa : c.en; }

export function randName(rng) { const l = getLang(); return rng.pick(FIRST[l]) + ' ' + rng.pick(LAST[l]); }
export function randLook(rng, num) { return { skin: rng.int(0, 5), hair: rng.int(0, 5), hairColor: rng.int(0, 6), shirt: rng.int(0, 9), shorts: rng.int(0, 5), number: num == null ? rng.int(2, 99) : num }; }
export function randCountry(rng) { return rng.pick(COUNTRIES).c; }

// n distinct rival names. cfg.field (optional): [{name,...}] supplied by a tournament.
export function fieldNames(cfg, n) {
  if (cfg.field && cfg.field.length >= n) return cfg.field.slice(0, n).map((f) => (typeof f === 'string' ? f : f.name));
  const rng = makeRng((cfg.seed || 1) * 7919 + 13), out = [], seen = {};
  while (out.length < n) { const nm = randName(rng); if (!seen[nm]) { seen[nm] = 1; out.push(nm); } }
  return out;
}
