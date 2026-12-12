// Fails if the stylesheet uses features that old Android WebViews (Chrome < 70) do not understand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'assets/www/css');
const rules = [
  [/(^|[;{\s])(margin|padding|border)-(inline|block)\b/, 'logical property'], [/(^|[;{\s])inset(-inline|-block)?\s*:/, 'inset'], [/(^|[;{\s])aspect-ratio\s*:/, 'aspect-ratio'],
  [/(^|[;{\s])gap\s*:/, 'gap (use grid-gap or margins)'], [/\b(row|column)-gap\s*:/, 'row/column-gap (use grid-gap)'], [/\bclamp\(/, 'clamp()'], [/\b(min|max)\(/, 'min()/max()'], [/:(is|where|has|focus-visible)\(/, 'modern pseudo-class'], [/@(layer|container|supports)/, 'at-rule'],
  [/\b\d+(\.\d+)?(dvh|svh|lvh|dvw|svw)\b/, 'dynamic viewport unit'], [/backdrop-filter/, 'backdrop-filter'], [/\bplace-(items|content|self)\s*:/, 'place-*'], [/&\s*\{/, 'CSS nesting'],
];
let bad = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.css'))) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  src.split('\n').forEach((line, i) => rules.forEach(([re, why]) => { if (re.test(line)) { console.error(`${f}:${i + 1}: ${why}: ${line.trim().slice(0, 100)}`); bad++; } }));
}
if (bad) { console.error('CSS lint FAILED (' + bad + ')'); process.exit(1); }
console.log('CSS lint OK');
