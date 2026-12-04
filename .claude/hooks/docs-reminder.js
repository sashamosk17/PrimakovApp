#!/usr/bin/env node
// Stop-хук: если в рабочем дереве изменены файлы, влияющие на документацию
// (роуты, контроллеры, валидация, миграции, экраны, деплой), а docs/ не тронуты —
// один раз просит агента обновить документацию или объяснить, почему не нужно.
// Повторно для того же набора файлов не срабатывает (состояние во временном каталоге).
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOC_RELEVANT = [
  /^backend\/src\/presentation\/(routes|controllers|middleware)\//,
  /^backend\/src\/domain\/validation\//,
  /^backend\/src\/infrastructure\/database\/migrations\/.+\.sql$/,
  /^flutter\/lib\/screens\//,
  /^admin-web\/src\/pages\//,
  /(^|\/)docker-compose[^/]*\.ya?ml$/,
  /(^|\/)nginx\//,
];
const DOCS = /^(docs\/|README\.md$|backend\/README\.md$)/;

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let input = {};
  try { input = JSON.parse(raw); } catch { /* пустой ввод */ }
  if (input.stop_hook_active) process.exit(0);

  const cwd = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  let status;
  try {
    status = execFileSync('git', ['status', '--porcelain', '-uall'], { cwd, encoding: 'utf8' });
  } catch {
    process.exit(0);
  }

  const files = status.split('\n').filter(Boolean)
    .map((l) => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
  const relevant = files.filter((f) => DOC_RELEVANT.some((re) => re.test(f))).sort();
  if (relevant.length === 0 || files.some((f) => DOCS.test(f))) process.exit(0);

  const key = crypto.createHash('sha1').update(cwd + '\n' + relevant.join('\n')).digest('hex');
  const stateFile = path.join(os.tmpdir(), 'primakov-docs-reminder.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* нет состояния */ }
  if (state.last === key) process.exit(0);
  try { fs.writeFileSync(stateFile, JSON.stringify({ last: key })); } catch { /* не критично */ }

  const list = relevant.slice(0, 8).join(', ') + (relevant.length > 8 ? ` и ещё ${relevant.length - 8}` : '');
  process.stdout.write(JSON.stringify({
    decision: 'block',
    reason:
      `Фаза «Документация»: изменены ${list}, но docs/ не обновлены. ` +
      'Если задача завершена — обнови соответствующие документы (таблица в .claude/rules/common.md). ' +
      'Если задача ещё в работе или документация не затронута — одной фразой скажи это пользователю и остановись.',
  }));
});
