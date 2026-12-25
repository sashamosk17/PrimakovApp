// Проверка бюджета производительности. Правила и цели — docs/engineering/performance.md.
// node scripts/perf/check.mjs [--apk app.apk] [--web build/web] [--device a.json,b.json] [--out report.json]
// Без параметров проверяются только ассеты: секунда, без сборки, одинаково на любой машине.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archiveReport, assetReport, compare, deviceMetrics, missingMetrics, webReport } from './lib.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); if (i < 0) return undefined; if (!args[i + 1] || args[i + 1].startsWith('--')) throw Error(`${name}: нужен путь`); return args[i + 1]; };
const budget = JSON.parse(readFileSync(new URL('./budget.json', import.meta.url), 'utf8'));

const report = { assets: assetReport(join(root, 'flutter')) };
if (option('--apk')) report.apk = archiveReport(option('--apk'));
if (option('--web')) report.web = webReport(option('--web'));
if (option('--device')) {
  const runs = option('--device').split(',').map(f => JSON.parse(readFileSync(f, 'utf8'))), metrics = deviceMetrics(runs), missing = missingMetrics(metrics, budget, runs);
  if (missing.length) throw Error(`В прогонах нет показателей: ${missing.join(', ')}`);
  report.device = { metrics };
}

const checks = compare(Object.assign({}, ...Object.values(report).map(r => r.metrics)), budget);
const out = option('--out') ?? join(root, '.local-check/perf/report.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ date: new Date().toISOString(), checks, ...report }, null, 1) + '\n');
for (const c of checks) {
  console.log(`${c.status.padEnd(11)} ${c.name}: ${c.value} (baseline ${c.baseline}, limit ${c.limit}, target ${c.target ?? '—'})${c.canTighten ? ' — baseline можно ужесточить' : ''}`);
}
if (report.assets.unused.length) console.log('Не упомянуты в коде:', report.assets.unused.join(', '));
if (report.assets.duplicates.length) console.log('Одинаковые файлы:', JSON.stringify(report.assets.duplicates));
if (checks.some(c => c.status === 'FAIL')) {
  console.error('Бюджет превышен. Уменьшите размер или обоснуйте новый baseline в scripts/perf/budget.json.');
  process.exitCode = 1;
}
