// Static checks on the finished APK. Usage: node scripts/verify-apk.mjs <apk> [expectedCertSha256]
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apk = path.resolve(process.argv[2] || path.join(root, 'dist/apk/WorldSportsChampionship-1.0.0.apk'));
const wantCert = (process.argv[3] || '').replace(/:/g, '').toLowerCase();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const toolDir = [process.env.WSC_TOOLS, path.join(root, 'tools'), '/home/claude/tools'].filter(Boolean).find((d) => fs.existsSync(path.join(d, 'apktool.jar')));
const sh = (c, a) => { const r = spawnSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 28 }); return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') }; };
let bad = 0; const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) bad++; };

const dec = fs.mkdtempSync(path.join(os.tmpdir(), 'apkdec-'));
const d = sh('java', ['-jar', path.join(toolDir, 'apktool.jar'), 'd', apk, '-o', path.join(dec, 'o'), '-f']); check('apktool can decode the APK', d.ok);
const man = fs.readFileSync(path.join(dec, 'o/AndroidManifest.xml'), 'utf8'); const yml = fs.readFileSync(path.join(dec, 'o/apktool.yml'), 'utf8');
check('package name', /package="com\.hamidyarali\.worldsportschampionship"/.test(man));
check('no <uses-permission> at all', !/uses-permission/.test(man));
check('debuggable=false', /android:debuggable="false"/.test(man));
check('allowBackup=false', /android:allowBackup="false"/.test(man));
check('usesCleartextTraffic=false', /android:usesCleartextTraffic="false"/.test(man));
check('landscape orientation', /sensorLandscape/.test(man));
const [a, b, c] = pkg.version.split('.').map(Number); const vc = a * 10000 + b * 100 + c;
check('versionCode/versionName match package.json', new RegExp(`versionCode: '?${vc}'?`).test(yml) && new RegExp(`versionName: ${pkg.version.replace(/\./g, '\\.')}`).test(yml), `${vc} / ${pkg.version}`);
check('minSdk 24 / targetSdk 34', /minSdkVersion: '?24/.test(yml) && /targetSdkVersion: '?34/.test(yml));

const list = sh('unzip', ['-Z1', apk]).out.split('\n').filter(Boolean);
check('classes.dex present', list.includes('classes.dex')); check('no native libs', !list.some((f) => f.startsWith('lib/')));
const want = []; (function walk(x) { for (const f of fs.readdirSync(x)) { const p = path.join(x, f); fs.statSync(p).isDirectory() ? walk(p) : want.push(p); } })(path.join(root, 'dist/www'));
let same = true; for (const f of want) { const rel = 'assets/www/' + path.relative(path.join(root, 'dist/www'), f).split(path.sep).join('/'); const r = spawnSync('unzip', ['-p', apk, rel], { maxBuffer: 1 << 28 }); if (r.status !== 0 || crypto.createHash('sha256').update(r.stdout).digest('hex') !== crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')) { same = false; console.log('  differs: ' + rel); } }
check('assets/www identical to dist/www (' + want.length + ' files)', same);

const cert = sh('keytool', ['-printcert', '-jarfile', apk]).out; const owner = (/Owner:\s*(.*)/.exec(cert) || [])[1] || ''; const fp = ((/SHA256:\s*([0-9A-F:]+)/i.exec(cert) || [])[1] || '').replace(/:/g, '').toLowerCase();
check('certificate is not a debug certificate', !!owner && !/android debug/i.test(owner), owner);
if (wantCert) check('certificate fingerprint equals the release key', fp === wantCert);
const jar = sh('jarsigner', ['-verify', apk]); check('v1 (JAR) signature verifies', /jar verified/i.test(jar.out));
const v = sh('java', ['-jar', path.join(toolDir, 'uber-apk-signer.jar'), '--onlyVerify', '-a', apk]); check('zipalign verified', /zipalign verified/.test(v.out)); check('v2 and v3 signature verified', /signature verified \[[^\]]*v2[^\]]*v3[^\]]*\]/.test(v.out));
console.log('size ' + (fs.statSync(apk).size / 1048576).toFixed(2) + ' MB   sha256 ' + crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex'));
fs.rmSync(dec, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
