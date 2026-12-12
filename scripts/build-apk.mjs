// Offline APK build (no Gradle / no Maven): javac + D8 -> classes.dex, apktool -> resources + assets, uber-apk-signer -> aligned, v1+v2+v3 signed release APK.
// Usage: node scripts/build-apk.mjs [--props Keystore/keystore.properties]
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const argv = process.argv.slice(2); const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const propsPath = path.resolve(arg('--props', process.env.WSC_KEYSTORE_PROPERTIES || path.join(root, 'Keystore/keystore.properties')));
const PINNED = { 'apktool.jar': '56d59c524fc764263ba8d345754d8daf55b1887818b15cd3b594f555d249e2db', 'uber-apk-signer.jar': 'e1299fd6fcf4da527dd53735b56127e8ea922a321128123b9c32d619bba1d835',
  'android34.jar': 'd6b3248f33ca93606a4581fa7c678231dd6e3e69f3b7062c8da5ed2c49bdf396', 'bundletool.jar': '675786493983787ffa11550bdb7c0715679a44e1643f3ff980a529e9c822595c' };
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const run = (cmd, args, opt) => { const r = spawnSync(cmd, args, Object.assign({ encoding: 'utf8', maxBuffer: 1 << 28 }, opt)); if (r.status !== 0) { console.error((r.stdout || '') + (r.stderr || '')); throw new Error(cmd + ' failed'); } return (r.stdout || '') + (r.stderr || ''); };

// ---- tools
const toolDirs = [process.env.WSC_TOOLS, path.join(root, 'tools'), path.join(root, '..', 'tools'), '/home/claude/tools'].filter(Boolean);
const toolDir = toolDirs.find((d) => fs.existsSync(path.join(d, 'apktool.jar')));
if (!toolDir) throw new Error('tools not found. Put apktool.jar, uber-apk-signer.jar, android34.jar (android.jar of API 34) and bundletool.jar into ./tools or set WSC_TOOLS. See docs.');
for (const [f, h] of Object.entries(PINNED)) { if (!fs.existsSync(path.join(toolDir, f))) throw new Error('missing tool ' + f); if (sha256(path.join(toolDir, f)) !== h) throw new Error('SHA-256 mismatch for ' + f + ' (pinned build tools were replaced)'); }
const T = (f) => path.join(toolDir, f);

// ---- keystore
if (!fs.existsSync(propsPath)) throw new Error('keystore.properties not found: ' + propsPath + '\nCreate one with: node scripts/make-keystore.mjs (never build a release with a debug key)');
const props = Object.fromEntries(fs.readFileSync(propsPath, 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const ks = path.resolve(path.dirname(propsPath), props.storeFile);
const kl = run('keytool', ['-list', '-v', '-keystore', ks, '-storepass', props.storePassword, '-alias', props.keyAlias]);
const owner = (/Owner:\s*(.*)/.exec(kl) || [])[1] || ''; const certSha = ((/SHA256:\s*([0-9A-F:]+)/i.exec(kl) || [])[1] || '').replace(/:/g, '').toLowerCase();
if (/android debug/i.test(owner)) throw new Error('refusing to sign with a debug certificate: ' + owner);
console.log('signing certificate:', owner);

// ---- web assets
if (process.argv.includes('--rebuild-web') || !fs.existsSync(path.join(root, 'dist/www/index.html'))) run('node', [path.join(root, 'scripts/build-web.mjs')], { cwd: root });

// ---- version
const [maj, min, pat] = pkg.version.split('.').map((x) => parseInt(x, 10)); const versionCode = maj * 10000 + min * 100 + pat; const versionName = pkg.version;
const build = path.join(root, 'build'); fs.rmSync(build, { recursive: true, force: true }); fs.mkdirSync(build, { recursive: true });

// ---- 1) Java -> dex
const src = path.join(root, 'android/app/src/main'); const classes = path.join(build, 'classes'); fs.mkdirSync(classes, { recursive: true });
const javaFiles = []; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.java')) javaFiles.push(p); } })(path.join(src, 'java'));
run('javac', ['--release', '8', '-Xlint:-options', '-parameters', '-classpath', T('android34.jar'), '-d', classes, ...javaFiles]);
const classFiles = []; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.class')) classFiles.push(p); } })(classes);
const dexDir = path.join(build, 'dex'); fs.mkdirSync(dexDir, { recursive: true });
run('java', ['-cp', T('bundletool.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '24', '--lib', T('android34.jar'), '--output', dexDir, ...classFiles]);

// ---- 2) apktool project (manifest + res + assets)
const proj = path.join(build, 'apktool'); fs.mkdirSync(proj, { recursive: true });
fs.copyFileSync(path.join(src, 'AndroidManifest.xml'), path.join(proj, 'AndroidManifest.xml')); fs.cpSync(path.join(src, 'res'), path.join(proj, 'res'), { recursive: true });
fs.mkdirSync(path.join(proj, 'assets'), { recursive: true }); fs.cpSync(path.join(root, 'dist/www'), path.join(proj, 'assets/www'), { recursive: true });
fs.writeFileSync(path.join(proj, 'apktool.yml'), `version: 2.11.1\napkFileName: unsigned.apk\nisFrameworkApk: false\nusesFramework:\n  ids:\n  - 1\nsdkInfo:\n  minSdkVersion: '24'\n  targetSdkVersion: '34'\npackageInfo:\n  forcedPackageId: '127'\nversionInfo:\n  versionCode: '${versionCode}'\n  versionName: ${versionName}\nresourcesAreCompressed: false\nsharedLibrary: false\nsparseResources: false\ndoNotCompress:\n- resources.arsc\n- woff2\n- png\n- jpg\n`);
const unsigned = path.join(build, 'unsigned.apk'); run('java', ['-jar', T('apktool.jar'), 'b', proj, '-o', unsigned, '-f']);
run('zip', ['-q', '-j', unsigned, path.join(dexDir, 'classes.dex')]);

// ---- 3) sign (v1+v2+v3) + zipalign
const signedDir = path.join(build, 'signed'); fs.mkdirSync(signedDir, { recursive: true });
run('java', ['-jar', T('uber-apk-signer.jar'), '-a', unsigned, '--ks', ks, '--ksAlias', props.keyAlias, '--ksPass', props.storePassword, '--ksKeyPass', props.keyPassword, '--out', signedDir, '--allowResign', '--verifySha256', certSha]);
const produced = fs.readdirSync(signedDir).find((f) => f.endsWith('.apk')); if (!produced) throw new Error('no signed apk produced');
const outDir = path.join(root, 'dist/apk'); fs.mkdirSync(outDir, { recursive: true });
const final = path.join(outDir, `WorldSportsChampionship-${versionName}.apk`); fs.copyFileSync(path.join(signedDir, produced), final);
const apkSha = sha256(final); fs.writeFileSync(final + '.sha256', `${apkSha}  ${path.basename(final)}\n`);
console.log('APK built:', path.relative(root, final), (fs.statSync(final).size / 1048576).toFixed(2) + ' MB', '\nSHA-256:', apkSha);
console.log('versionCode', versionCode, 'versionName', versionName);
