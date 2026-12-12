// Builds dist/www: copies static assets, bundles the game (esbuild, IIFE, Chrome 61 target) and boot.js (ES5).
import { build, transform } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'www');
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'js'), { recursive: true });
const cp = (a, b) => fs.cpSync(path.join(root, a), path.join(out, b), { recursive: true });
cp('assets/www/index.html', 'index.html'); cp('assets/www/css', 'css'); cp('assets/www/fonts', 'fonts'); if (fs.existsSync(path.join(root, 'assets/www/img'))) cp('assets/www/img', 'img');
await build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, format: 'iife', minify: true, target: ['chrome61'], outfile: path.join(out, 'js/game.js'), legalComments: 'none', logLevel: 'warning' });
const boot = await transform(fs.readFileSync(path.join(root, 'src/boot.js'), 'utf8'), { minify: true, target: 'es5', legalComments: 'none' });
fs.writeFileSync(path.join(out, 'js/boot.js'), boot.code);
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(out, 'version.txt'), pkg.version + '\n');
let total = 0; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.statSync(p); if (s.isDirectory()) walk(p); else total += s.size; } })(out);
console.log('web build OK ->', path.relative(root, out), (total / 1024).toFixed(0) + ' KB total; game.js', (fs.statSync(path.join(out, 'js/game.js')).size / 1024).toFixed(0) + ' KB');
