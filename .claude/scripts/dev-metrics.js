#!/usr/bin/env node
// Метрики качества разработки по git-истории (Conventional Commits).
// Запуск: node .claude/scripts/dev-metrics.js [дней=28]
// Считает то, что можно честно получить из git без внешних сервисов:
//  - пропускная способность: коммиты по типам и в неделю;
//  - rework rate (DORA, прокси): доля fix-коммитов, чинящих файлы, изменённые в последние 21 день;
//  - откаты (revert) и доля коммитов, где код изменён вместе с тестами и docs.
const { execFileSync } = require('child_process');
const days = Number(process.argv[2] || 28);
const SEP = '\u0001';
const log = execFileSync('git', ['log', `--since=${days}.days`, '--no-merges', '--name-only',
  `--pretty=format:${SEP}%H|%ct|%s`], { encoding: 'utf8', maxBuffer: 64 << 20 });

const commits = log.split(SEP).filter(Boolean).map((block) => {
  const [head, ...files] = block.trim().split('\n');
  const [hash, ts, ...subj] = head.split('|');
  const subject = subj.join('|');
  const type = (subject.match(/^(\w+)(\(.+?\))?!?:/) || [])[1] || 'other';
  return { hash, t: Number(ts) * 1000, subject, type, files: files.filter(Boolean) };
}).sort((a, b) => a.t - b.t);

if (!commits.length) { console.log(`Нет коммитов за ${days} дн.`); process.exit(0); }

const isCode = (f) => /^(backend\/src|flutter\/lib|admin-web\/src)\//.test(f);
const isTest = (f) => /^(backend\/tests|flutter\/test)\//.test(f) || /\.test\.tsx?$/.test(f);
const isDoc = (f) => /^docs\/|README\.md$/.test(f);

const byType = {};
for (const c of commits) byType[c.type] = (byType[c.type] || 0) + 1;

const WINDOW = 21 * 864e5;
const fixes = commits.filter((c) => c.type === 'fix');
let rework = 0;
for (const f of fixes) {
  const recent = new Set(commits.filter((c) => c.t < f.t && f.t - c.t <= WINDOW && c !== f)
    .flatMap((c) => c.files.filter(isCode)));
  if (f.files.some((x) => isCode(x) && recent.has(x))) rework++;
}
const codeCommits = commits.filter((c) => c.files.some(isCode));
const withTests = codeCommits.filter((c) => c.files.some(isTest)).length;
const featFix = codeCommits.filter((c) => ['feat', 'fix'].includes(c.type));
const withDocs = featFix.filter((c) => c.files.some(isDoc)).length;
const reverts = commits.filter((c) => /^revert/i.test(c.subject)).length;
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');

console.log(`Период: ${days} дн., коммитов: ${commits.length} (${(commits.length / (days / 7)).toFixed(1)} в неделю)`);
console.log('По типам:', Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
console.log(`Rework rate (fix по свежему коду / все коммиты с кодом): ${rework}/${codeCommits.length} = ${pct(rework, codeCommits.length)}`);
console.log(`Доля fix среди коммитов с кодом: ${pct(fixes.filter((c) => c.files.some(isCode)).length, codeCommits.length)}`);
console.log(`Код вместе с тестами: ${pct(withTests, codeCommits.length)}`);
console.log(`feat/fix вместе с docs (в том же коммите): ${pct(withDocs, featFix.length)}`);
console.log(`Откаты (revert): ${reverts}`);
