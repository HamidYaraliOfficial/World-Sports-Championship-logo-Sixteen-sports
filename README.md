<p align="center"><img src="assets/art/logo-1024.png" alt="World Sports Championship logo" width="160"></p>

<h1 align="center">World Sports Championship<br>قهرمانی ورزش‌های جهان</h1>

<p align="center"><b>Sixteen sports, one game. Offline, no ads, no permissions.</b><br>
<b>شانزده ورزش، یک بازی؛ آفلاین، بدون تبلیغ، بدون هیچ مجوز</b></p>

<p align="center">By / سازنده: <b>Hamid &amp; Hamed Yarali</b> (حمید و حامد یارعلی)<br>
Version / نسخه 1.0.0 · Android 7.0+ · MIT License</p>

<p align="center"><a href="#english">English</a> · <a href="#persian">فارسی</a></p>

<p align="center">
<img src="docs/screenshots/en/04_tennis.jpg" width="32%" alt="Tennis">
<img src="docs/screenshots/en/08_diving.jpg" width="32%" alt="Diving">
<img src="docs/screenshots/en/05_athletics.jpg" width="32%" alt="Athletics">
</p>

---

<a id="english"></a>

# English

## What is it?

**World Sports Championship** is an original, fully offline multi-sport game for Android. You create an athlete, play sixteen different sports, climb a five-tier career from local events to the world level, enter knockout cups, take part in a five-event "World games" table and try a new daily challenge every day. The game has Persian (right-to-left, with Persian digits) and English interfaces.

> **Honest scope note.** The graphics are **2D / pseudo-3D drawn on an HTML canvas** (layered sprites, perspective courts, parallax); this is *not* a photo-realistic Unity-style 3D game. There is **no online mode and no team management**. All athletes, names and rivals are fictional and no real brands or leagues are used.

## Screenshots

> The gameplay frames below are produced by the project's own screenshot script (`scripts/make-screenshots.py`) from the real game running in desktop Chromium with automatic (AI-played) matches. They are simulations of the phone screen, not photographs of a phone.

| | | |
|---|---|---|
| <img src="docs/screenshots/en/01_home.jpg"> **Home** | <img src="docs/screenshots/en/02_sports.jpg"> **Sixteen sports** | <img src="docs/screenshots/en/03_setup.jpg"> **Match setup** |
| <img src="docs/screenshots/en/04_tennis.jpg"> **Tennis** | <img src="docs/screenshots/en/05_athletics.jpg"> **Athletics** | <img src="docs/screenshots/en/06_boxing.jpg"> **Boxing** |
| <img src="docs/screenshots/en/07_swimming.jpg"> **Swimming** | <img src="docs/screenshots/en/08_diving.jpg"> **Diving** | <img src="docs/screenshots/en/09_golf.jpg"> **Golf** |
| <img src="docs/screenshots/en/10_skateboarding.jpg"> **Skateboarding** | <img src="docs/screenshots/en/11_stats.jpg"> **Stats & records** | <img src="docs/screenshots/en/12_profile.jpg"> **Athlete** |

## Features

**Sixteen sports**

| Sport | What you play |
|---|---|
| Basketball | Fast 1-on-1 on a full court: dribble, shoot, dunk, defend |
| Tennis | Four surfaces (hard, clay, grass, indoor); drive, topspin, slice, lob |
| Boxing | Multi-round bouts: punches, blocks, dodges, knockdowns, KOs |
| Golf | Short round; club choice, power, accuracy, wind, water and sand |
| Badminton | Clear, smash, drop and drive |
| Table tennis | Fast rallies, spin and serves |
| Athletics | Eleven events: 100/200/400/800/1500 m, 110 m hurdles, long jump, high jump, shot put, discus, javelin |
| Swimming | Freestyle, backstroke, butterfly, breaststroke |
| Gymnastics | Floor, vault, high bar, rings; three levels |
| Archery & shooting | Archery at three distances or air-rifle shooting; breath and wind |
| Fencing | Lunge, parry, riposte |
| Cycling | Gears, slopes, drafting, energy |
| Weightlifting | Snatch, clean & jerk or total; three attempts |
| Rowing | Single, double and quad sculls |
| Diving | 3 m springboard or 10 m platform; judged |
| Skateboarding | Street run with rails, boxes and gaps; combos |

**Modes:** quick match (six difficulty levels, beginner → legend) · career (5 tiers × 3 matches, pass at least two to unlock the next tier) · cups (3 knockout/heat stages) · World games (5 random events, country table) · daily challenge (double rewards) · training for every sport.

**Progress:** athlete editor (name, country, skin, hair, shirt), XP / coins / skill upgrades, 22 achievements, personal records, medals, automatic saving, text **backup codes** to move progress to another phone.

**Comfort:** Persian / English, RTL layout, Persian digits, left-handed control swap, three graphics levels, first-time tips for every sport, pause on back button / when the app goes to the background.

**Privacy:** no permissions at all (no `INTERNET`), `allowBackup=false`, no analytics, no ads, no in-app purchases. See [docs/PRIVACY_POLICY.md](docs/PRIVACY_POLICY.md).

## How it is built

* `src/` – the game: ES modules bundled with esbuild into one IIFE (`game.js`, ~300 KB) plus an ES5 `boot.js` that polyfills and shows an on-screen error page if an old WebView cannot run the game.
  * `src/core` – engine loop (fixed 1/60 s step), drawing helpers, audio (all sounds are synthesised with WebAudio), storage, i18n.
  * `src/sports` – the sport engines. Every match implements `{ update(dt, input), draw(ctx, input, t), done, result }`.
  * `src/data` – sport definitions, career/cups/achievements, all strings (Persian + English).
  * `src/app` – screens and navigation.
* `android/` – a tiny `WebView` shell (`MainActivity.java`). The page is served from `assets/www` under the virtual origin `https://appassets.androidplatform.net/` through `shouldInterceptRequest`; every other request is blocked. Landscape, immersive, keeps the screen on, notch aware.
* `scripts/` – build, signing, verification, art and screenshot tools. `tests/` – Playwright test suite.

The old-WebView targets are enforced by the build: the bundle must pass `es-check es2017` and the CSS is linted for features that old Chromium WebViews lack.

## Build

### Requirements

Node 20+, Python 3 with Playwright (tests and screenshots only), JDK 17+, `zip`.

### Route A – offline script (this is the route that produced the shipped APK)

It needs no Gradle and no Maven. It compiles `MainActivity` with `javac`, converts it with D8, builds resources with apktool, and signs with uber-apk-signer (v1 + v2 + v3, zipaligned).

```bash
npm ci
npm run build:web          # dist/www  (esbuild + asset copy)
npm run check:es           # bundle must be ES2017
npm run lint:css
python3 tests/run_all.py   # optional: screens, matches, manual play, back button, storage, boot-error page

# four pinned tools go into ./tools (or set WSC_TOOLS); their SHA-256 values are checked by build-apk.mjs
#   apktool.jar          2.11.1   56d59c524fc764263ba8d345754d8daf55b1887818b15cd3b594f555d249e2db
#   uber-apk-signer.jar  1.3.0    e1299fd6fcf4da527dd53735b56127e8ea922a321128123b9c32d619bba1d835
#   android34.jar        API 34 android.jar from the Android SDK platform
#                                 d6b3248f33ca93606a4581fa7c678231dd6e3e69f3b7062c8da5ed2c49bdf396
#   bundletool.jar       (used only for the D8 inside it)
#                                 675786493983787ffa11550bdb7c0715679a44e1643f3ff980a529e9c822595c
# If you use other versions, update the hashes in scripts/build-apk.mjs on purpose.

node scripts/make-keystore.mjs Keystore                 # ONE time; never overwrites; random password
node scripts/build-apk.mjs --props Keystore/keystore.properties
node scripts/verify-apk.mjs dist/apk/WorldSportsChampionship-1.0.0.apk
```

`build-apk.mjs` refuses to sign with a debug certificate, and `verify-apk.mjs` checks the finished file: no `uses-permission`, `debuggable=false`, version numbers, v1/v2/v3 signatures and zip alignment, and that `assets/www` is byte-identical to `dist/www`.

### Route B – Gradle / Android Studio / GitHub Actions (written, **not run**)

`android/` is also a normal Gradle project (AGP 8.7.3, compile/target SDK 34, min SDK 24) and `.github/workflows/android.yml` builds a signed APK + AAB. **These files were written to the same specification but could not be executed in the environment where the project was created** (Gradle and Maven hosts were unreachable), so treat the first run as a test. Add these repository secrets before running the workflow: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. The workflow fails if a secret is missing or if the signature is a debug one.

### Version numbers

`versionName` comes from `package.json`; `versionCode = major*10000 + minor*100 + patch` (1.0.0 → 10000). Raise it for every store update.

## Signing key – read this

* The **release key is not part of this repository** (`.gitignore` blocks `*.jks`, `keystore.properties`, `Keystore/`). Never commit it.
* The key that signs the shipped APK was generated by a script **inside a cloud environment**, not on your own computer. It is a normal RSA-4096 key valid for 30+ years, but if you want a key that never touched anyone else's machine, run `node scripts/make-keystore.mjs` yourself **before your first store upload** and rebuild. Once an app is published under a key, the same key is needed for every update – keep two offline backups.

## Tests

`python3 tests/run_all.py` (Playwright + Chromium, phone user-agent, the app served from the virtual https host, external requests aborted and counted). It covers every screen in fa/en at two phone sizes, an automatic and a manual match of all sixteen sports, the back-button contract, saving, backup codes, an old-WebView simulation (modern APIs removed) and the boot-error page.

**Limits of the testing:** this is desktop Chromium, **not a real phone** and not a real device WebView. Touch feel, performance on low-end phones and the Android shell (`MainActivity`) at run time were not tested here. Please install the APK on a real phone before publishing.

## Project layout

```
android/            WebView shell + Gradle project (Route B)
assets/art/         logo (HTML source and PNGs)
assets/www/         index.html, CSS, fonts (copied to dist/www by the build)
docs/               guides, privacy policy, screenshots
scripts/            build-web, build-apk, make-keystore, verify-apk, make-art, make-screenshots
src/                game source
store/text/         Cafe Bazaar / Myket listing texts (Persian + English)
tests/              Playwright suite
.github/workflows/  CI (Route B)
```

## Credits and licence

* Game design, code and art: **Hamid & Hamed Yarali**.
* Vazirmatn font by Saber Rastikerdar, SIL Open Font License 1.1 (`assets/www/fonts/OFL.txt`).
* Released under the **MIT License** (see [LICENSE](LICENSE)).

---

<a id="persian"></a>

<div dir="rtl" align="right">

# فارسی

## این بازی چیست؟

**قهرمانی ورزش‌های جهان** یک بازی اصیل، چندورزشی و کاملاً آفلاین برای اندروید است. ورزشکار خودتان را می‌سازید، شانزده ورزش را بازی می‌کنید، در حالت حرفه‌ای از مسابقات محلی تا سطح جهانی بالا می‌روید، در جام‌های حذفی شرکت می‌کنید، در «بازی‌های جهانی» با پنج کشور رقابت می‌کنید و هر روز یک چالش تازه دارید. رابط بازی فارسی (راست‌به‌چپ، با ارقام فارسی) و انگلیسی است.

> **توضیح صادقانه دربارهٔ دامنه.** گرافیک بازی **دوبعدی / شبه‌سه‌بعدی و روی بوم HTML** کشیده می‌شود (لایه‌های اسپرایت، زمین‌های پرسپکتیو، پارالکس)؛ این یک بازی سه‌بعدی واقع‌گرایانه به سبک Unity **نیست**. **بازی آنلاین و مدیریت تیم ندارد.** همهٔ ورزشکاران، نام‌ها و حریفان خیالی‌اند و برند یا لیگ واقعی استفاده نشده است.

## تصاویر

> تصاویر مسابقه‌ها را اسکریپت خود پروژه (`scripts/make-screenshots.py`) از بازی واقعی گرفته است؛ بازی در Chromium دسکتاپ و با مسابقه‌های خودکار (بازی‌شده توسط هوش مصنوعی) اجرا شده است. یعنی شبیه‌سازی صفحهٔ گوشی‌اند، نه عکس از خود گوشی.

| | | |
|---|---|---|
| <img src="docs/screenshots/fa/01_home.jpg"> **خانه** | <img src="docs/screenshots/fa/02_sports.jpg"> **شانزده ورزش** | <img src="docs/screenshots/fa/03_setup.jpg"> **تنظیم مسابقه** |
| <img src="docs/screenshots/fa/04_tennis.jpg"> **تنیس** | <img src="docs/screenshots/fa/05_athletics.jpg"> **دو و میدانی** | <img src="docs/screenshots/fa/06_boxing.jpg"> **بوکس** |
| <img src="docs/screenshots/fa/07_swimming.jpg"> **شنا** | <img src="docs/screenshots/fa/08_diving.jpg"> **شیرجه** | <img src="docs/screenshots/fa/09_golf.jpg"> **گلف** |
| <img src="docs/screenshots/fa/10_skateboarding.jpg"> **اسکیت‌بورد** | <img src="docs/screenshots/fa/11_stats.jpg"> **آمار و رکوردها** | <img src="docs/screenshots/fa/12_profile.jpg"> **ورزشکار** |

## امکانات

**شانزده ورزش**

| ورزش | چه بازی می‌کنید |
|---|---|
| بسکتبال | بازی یک‌به‌یک و سریع در زمین کامل: دریبل، پرتاب، دانک و دفاع |
| تنیس | چهار نوع زمین (سخت، خاکی، چمن، سالن)؛ درایو، تاپ‌اسپین، اسلایس و لاب |
| بوکس | مسابقهٔ چندراندی با مشت، دفاع، جاخالی، ناک‌دان و ناک‌اوت |
| گلف | دور کوتاه؛ انتخاب چوب، قدرت، دقت، باد، آب و شن |
| بدمینتون | کلیر، اسمش، دراپ و درایو |
| تنیس روی میز | رالی‌های سریع، چرخش و سرویس |
| دو و میدانی | یازده ماده: ۱۰۰، ۲۰۰، ۴۰۰، ۸۰۰ و ۱۵۰۰ متر، ۱۱۰ متر با مانع، پرش طول، پرش ارتفاع، وزنه، دیسک و نیزه |
| شنا | کرال سینه، کرال پشت، پروانه و قورباغه |
| ژیمناستیک | کف، خرک، میله‌ی بارفیکس و حلقه؛ سه سطح |
| تیراندازی | کمان در سه فاصله یا تفنگ بادی؛ نفس و باد |
| شمشیربازی | حمله، دفاع و ریپوست |
| دوچرخه‌سواری | دنده، شیب، پشت‌سر‌گیری و مدیریت انرژی |
| وزنه‌برداری | یک‌ضرب، دوضرب یا مجموع؛ سه نوبت |
| قایقرانی | قایق تک، دونفره و چهارنفره |
| شیرجه | تختهٔ ۳ متر یا سکوی ۱۰ متر؛ داوری |
| اسکیت‌بورد | مسیر خیابانی با ریل، جعبه و پرش؛ کمبو |

**حالت‌ها:** مسابقهٔ سریع (شش سطح سختی از مبتدی تا افسانه‌ای) · حرفه‌ای (۵ مرحله × ۳ مسابقه؛ برای باز شدن مرحلهٔ بعد حداقل دو مورد را بگذرانید) · جام‌ها (۳ مرحله) · بازی‌های جهانی (۵ رویداد تصادفی و جدول کشورها) · چالش روزانه (پاداش دوبرابر) · تمرین برای هر ورزش.

**پیشرفت:** ویرایشگر ورزشکار (نام، کشور، پوست، مو، پیراهن)، تجربه / سکه / ارتقای مهارت، ۲۲ دستاورد، رکوردهای شخصی، مدال‌ها، ذخیرهٔ خودکار و **کد پشتیبان** متنی برای انتقال پیشرفت به گوشی دیگر.

**راحتی:** فارسی / انگلیسی، چیدمان راست‌به‌چپ، ارقام فارسی، حالت چپ‌دست، سه سطح گرافیک، راهنمای اولین بازی برای هر ورزش، مکث خودکار با دکمهٔ برگشت و وقتی برنامه به پس‌زمینه می‌رود.

**حریم خصوصی:** هیچ مجوزی ندارد (حتی `INTERNET`)، `allowBackup=false`، بدون آنالیتیکس، بدون تبلیغ، بدون خرید درون‌برنامه‌ای. [docs/PRIVACY_POLICY.md](docs/PRIVACY_POLICY.md) را ببینید.

## ساختار فنی

* `src/` – خود بازی: ماژول‌های ES که با esbuild در یک فایل `game.js` (حدود ۳۰۰ کیلوبایت) جمع می‌شوند، به‌علاوهٔ `boot.js` با سینتکس ES5 که پلی‌فیل می‌گذارد و اگر WebView قدیمی نتواند بازی را اجرا کند، صفحهٔ خطا نشان می‌دهد.
  * `src/core` – حلقهٔ موتور (گام ثابت ۱/۶۰ ثانیه)، ابزار رسم، صدا (همهٔ صداها با WebAudio ساخته می‌شوند)، ذخیره‌سازی و ترجمه.
  * `src/sports` – موتور هر ورزش؛ هر مسابقه `{ update(dt, input), draw(ctx, input, t), done, result }` را پیاده می‌کند.
  * `src/data` – تعریف ورزش‌ها، حرفه‌ای، جام‌ها، دستاوردها و همهٔ متن‌ها (فارسی و انگلیسی).
  * `src/app` – صفحه‌ها و ناوبری.
* `android/` – پوستهٔ بسیار کوچک `WebView` (`MainActivity.java`). صفحه از `assets/www` و تحت دامنهٔ مجازی `https://appassets.androidplatform.net/` با `shouldInterceptRequest` سرو می‌شود و هر درخواست دیگری مسدود است. افقی، تمام‌صفحه، روشن ماندن صفحه، سازگار با ناچ.
* `scripts/` – ابزارهای ساخت، امضا، بررسی، هنر و اسکرین‌شات. `tests/` – مجموعهٔ تست Playwright.

سازگاری با WebViewهای قدیمی در ساخت اجبار می‌شود: بسته باید `es-check es2017` را بگذراند و CSS برای قابلیت‌هایی که Chromium قدیمی ندارد لینت می‌شود.

## ساخت

### پیش‌نیازها

Node 20 به بالا، Python 3 همراه Playwright (فقط برای تست و اسکرین‌شات)، JDK 17 به بالا و `zip`.

### مسیر الف – اسکریپت آفلاین (مسیری که APK تحویلی با آن ساخته شد)

Gradle و Maven لازم ندارد. `MainActivity` را با `javac` کامپایل می‌کند، با D8 به dex تبدیل می‌کند، منابع را با apktool می‌سازد و با uber-apk-signer امضا می‌کند (v1 + v2 + v3 و zipalign).

```bash
npm ci
npm run build:web          # dist/www
npm run check:es           # بسته باید ES2017 باشد
npm run lint:css
python3 tests/run_all.py   # اختیاری: صفحه‌ها، مسابقه‌ها، بازی دستی، دکمهٔ برگشت، ذخیره‌سازی، صفحهٔ خطای بوت

# چهار ابزار با نسخه و هش مشخص در پوشهٔ ./tools (یا مسیر WSC_TOOLS) قرار می‌گیرند؛ build-apk.mjs هش SHA-256 آن‌ها را می‌سنجد
#   apktool.jar          2.11.1   56d59c524fc764263ba8d345754d8daf55b1887818b15cd3b594f555d249e2db
#   uber-apk-signer.jar  1.3.0    e1299fd6fcf4da527dd53735b56127e8ea922a321128123b9c32d619bba1d835
#   android34.jar        فایل android.jar سطح API 34 از SDK اندروید
#                                 d6b3248f33ca93606a4581fa7c678231dd6e3e69f3b7062c8da5ed2c49bdf396
#   bundletool.jar       (فقط برای D8 داخل آن)
#                                 675786493983787ffa11550bdb7c0715679a44e1643f3ff980a529e9c822595c
# اگر نسخهٔ دیگری به کار می‌برید، هش‌ها را آگاهانه در scripts/build-apk.mjs عوض کنید.

node scripts/make-keystore.mjs Keystore                 # فقط یک بار؛ روی کلید موجود نمی‌نویسد؛ رمز تصادفی
node scripts/build-apk.mjs --props Keystore/keystore.properties
node scripts/verify-apk.mjs dist/apk/WorldSportsChampionship-1.0.0.apk
```

`build-apk.mjs` با گواهی دیباگ امضا نمی‌کند و `verify-apk.mjs` فایل نهایی را می‌سنجد: نبود `uses-permission`، `debuggable=false`، شمارهٔ نسخه‌ها، امضاهای v1/v2/v3، هم‌ترازی zip و یکسان بودن `assets/www` با `dist/www`.

### مسیر ب – Gradle / Android Studio / GitHub Actions (نوشته شده، **اجرا نشده**)

پوشهٔ `android/` یک پروژهٔ Gradle معمولی هم هست (AGP 8.7.3، compile/target SDK 34، min SDK 24) و `.github/workflows/android.yml` یک APK و AAB امضاشده می‌سازد. **این فایل‌ها طبق همان مشخصات نوشته شده‌اند، اما در محیطی که پروژه ساخته شد قابل اجرا نبودند** (دسترسی به Gradle و Maven وجود نداشت)؛ پس اجرای اول را یک آزمایش بدانید. پیش از اجرای workflow این secretها را در مخزن بسازید: `ANDROID_KEYSTORE_BASE64`، `ANDROID_KEYSTORE_PASSWORD`، `ANDROID_KEY_ALIAS`، `ANDROID_KEY_PASSWORD`. اگر secret ناقص باشد یا امضا دیباگ باشد، workflow شکست می‌خورد.

### شمارهٔ نسخه

`versionName` از `package.json` می‌آید و `versionCode = major*10000 + minor*100 + patch` است (۱٫۰٫۰ ← ۱۰۰۰۰). برای هر به‌روزرسانی در بازار آن را بالا ببرید.

## کلید امضا – حتماً بخوانید

* **کلید ریلیز جزو این مخزن نیست** (`.gitignore` فایل‌های `*.jks`، `keystore.properties` و پوشهٔ `Keystore/` را مسدود می‌کند). هرگز آن را commit نکنید.
* کلیدی که APK تحویلی را امضا کرده با اسکریپت و **درون یک محیط ابری** ساخته شده، نه روی رایانهٔ خودتان. کلید معمولی RSA-4096 با اعتبار بیش از ۳۰ سال است؛ ولی اگر کلیدی می‌خواهید که هرگز روی دستگاه دیگری نبوده، **پیش از نخستین انتشار در بازار** خودتان `node scripts/make-keystore.mjs` را اجرا کنید و دوباره بسازید. وقتی برنامه با یک کلید منتشر شد، برای همهٔ به‌روزرسانی‌ها به همان کلید نیاز دارید؛ دو نسخهٔ پشتیبان آفلاین نگه دارید.

## تست

`python3 tests/run_all.py` (Playwright + Chromium با user-agent گوشی، برنامه از دامنهٔ مجازی https سرو می‌شود، درخواست‌های بیرونی قطع و شمرده می‌شوند). این مجموعه همهٔ صفحه‌ها را در فارسی و انگلیسی با دو اندازهٔ گوشی، یک مسابقهٔ خودکار و یک مسابقهٔ دستی از هر شانزده ورزش، قرارداد دکمهٔ برگشت، ذخیره‌سازی، کد پشتیبان، شبیه‌سازی WebView قدیمی (حذف APIهای جدید) و صفحهٔ خطای بوت را بررسی می‌کند.

**محدودیت تست‌ها:** این تست‌ها روی Chromium دسکتاپ بوده‌اند، **نه روی گوشی واقعی** و نه روی WebView دستگاه. حس لمس، کارایی روی گوشی‌های ضعیف و اجرای پوستهٔ اندروید (`MainActivity`) در زمان اجرا اینجا آزموده نشده است. پیش از انتشار حتماً APK را روی یک گوشی واقعی نصب کنید.

## ساختار پوشه‌ها

```
android/            پوستهٔ WebView و پروژهٔ Gradle (مسیر ب)
assets/art/         لوگو (منبع HTML و PNG)
assets/www/         index.html و CSS و فونت‌ها (ساخت آن‌ها را به dist/www می‌برد)
docs/               راهنماها، سیاست حریم خصوصی، اسکرین‌شات‌ها
scripts/            build-web، build-apk، make-keystore، verify-apk، make-art، make-screenshots
src/                کد بازی
store/text/         متن‌های کافه‌بازار و مایکت (فارسی و انگلیسی)
tests/              مجموعهٔ تست Playwright
.github/workflows/  CI (مسیر ب)
```

## سازندگان و مجوز

* طراحی، کد و گرافیک بازی: **حمید یارعلی و حامد یارعلی**.
* فونت وزیرمتن اثر صابر راستی‌کردار، مجوز SIL Open Font License 1.1 (`assets/www/fonts/OFL.txt`).
* منتشر شده با **مجوز MIT** (فایل [LICENSE](LICENSE)).

</div>
