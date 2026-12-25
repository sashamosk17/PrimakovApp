// node scripts/sizes.mjs [папка] — размер сборки: исходный, gzip, Brotli. Предел из бюджета — 500 КБ (Brotli), превышение останавливает сборку.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const root = process.argv[2] ?? fileURLToPath(new URL('../dist', import.meta.url)), limitKb = 500;
const files = readdirSync(root, { recursive: true }).map(f => `${root}/${f}`).filter(f => statSync(f).isFile() && !/symbols$|build_id$/.test(f));
const kb = n => +(n / 1024).toFixed(1), rows = files.map(f => {
  const data = readFileSync(f), isPacked = f.endsWith('.woff2');
  return { file: f.slice(root.length + 1).replaceAll('\\', '/'), raw: kb(data.length), gzip: kb(isPacked ? data.length : gzipSync(data, { level: 9 }).length), brotli: kb(isPacked ? data.length : brotliCompressSync(data).length) };
}).sort((a, b) => b.raw - a.raw);
const total = key => +rows.reduce((sum, r) => sum + r[key], 0).toFixed(1);
console.table([...rows, { file: 'Всего', raw: total('raw'), gzip: total('gzip'), brotli: total('brotli') }]);
if (!process.argv[2] && total('brotli') > limitKb) { console.error(`Сборка больше ${limitKb} КБ`); process.exit(1); }
