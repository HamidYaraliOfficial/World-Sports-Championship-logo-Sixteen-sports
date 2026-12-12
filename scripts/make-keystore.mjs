// Creates a fresh release keystore (JKS, RSA 4096, 30+ years) with a random password.
// Usage: node scripts/make-keystore.mjs [outDir]   (default: ./Keystore). Never overwrites an existing keystore.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2] || 'Keystore');
const jks = path.join(out, 'wsc-release.jks');
if (fs.existsSync(jks)) { console.error('Refusing to overwrite existing keystore: ' + jks); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const pass = Array.from(crypto.randomBytes(28), (b) => alphabet[b % alphabet.length]).join('');
const alias = 'wsc-release';
execFileSync('keytool', ['-genkeypair', '-keystore', jks, '-storetype', 'JKS', '-alias', alias, '-keyalg', 'RSA', '-keysize', '4096', '-validity', '12000', '-storepass', pass, '-keypass', pass,
  '-dname', 'CN=Hamid Yarali, OU=World Sports Championship, O=Hamid Yarali'], { stdio: ['ignore', 'ignore', 'inherit'] });
fs.writeFileSync(path.join(out, 'keystore.properties'), `storeFile=wsc-release.jks\nstorePassword=${pass}\nkeyAlias=${alias}\nkeyPassword=${pass}\n`, { mode: 0o600 });
const info = execFileSync('keytool', ['-list', '-v', '-keystore', jks, '-storepass', pass, '-alias', alias], { encoding: 'utf8' });
const sha = (/SHA256:\s*([0-9A-F:]+)/i.exec(info) || [])[1] || '?';
fs.writeFileSync(path.join(out, 'KEYSTORE_INFO.txt'), `CONFIDENTIAL - DO NOT PUBLISH, DO NOT COMMIT, DO NOT SHARE\n\nKeystore file : wsc-release.jks (JKS, RSA 4096, valid ~33 years)\nKey alias     : ${alias}\nStore password: ${pass}\nKey password  : ${pass}\nOwner         : CN=Hamid Yarali, OU=World Sports Championship, O=Hamid Yarali\nCertificate SHA-256: ${sha}\n\nIf you lose this keystore you can never publish an update under the same signature.\nKeep at least two offline backups.\n`, { mode: 0o600 });
console.log('Keystore created in ' + out + '\nSHA-256: ' + sha);
