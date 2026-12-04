#!/usr/bin/env node
// PreToolUse (Edit|Write): запрещает менять уже закоммиченные SQL-миграции.
// Миграции применяются по имени файла и повторно не выполняются, поэтому правка
// применённого файла молча не дойдёт до прод-БД. Схему меняют только новым файлом.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let filePath;
  try {
    filePath = JSON.parse(raw).tool_input?.file_path;
  } catch {
    process.exit(0);
  }
  if (!filePath) process.exit(0);

  const norm = filePath.replace(/\\/g, '/');
  if (!/backend\/src\/infrastructure\/database\/migrations\/[^/]+\.sql$/i.test(norm)) process.exit(0);
  if (!fs.existsSync(filePath)) process.exit(0); // новая миграция — можно

  try {
    execFileSync('git', ['ls-files', '--error-unmatch', path.basename(filePath)], {
      cwd: path.dirname(filePath),
      stdio: 'ignore',
    });
  } catch {
    process.exit(0); // ещё не закоммичена — черновик, править можно
  }

  process.stderr.write(
    `Блокировано: ${path.basename(filePath)} уже закоммичена и, вероятно, применена на сервере. ` +
      'Изменение схемы оформи новой миграцией со следующим номером (см. CLAUDE.md, раздел «Миграции»).\n'
  );
  process.exit(2);
});
