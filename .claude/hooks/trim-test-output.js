#!/usr/bin/env node
// PreToolUse(Bash): обрезает длинный вывод тестов и анализаторов до хвоста,
// чтобы в контекст попадала сводка, а не тысячи строк. Код выхода сохраняется (pipefail).
// Для подробностей по одному тесту агент запускает его отдельно с фильтром — фильтр не трогаем.
let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let input;
  try { input = JSON.parse(raw); } catch { return console.log('{}'); }
  const cmd = String(input?.tool_input?.command || '').trim();
  const re = /^(cd [^;&|<>`$]+ && )?(npm test|npx jest|flutter test|flutter analyze)([^|;&<>`$]*)$/;
  const m = cmd.match(re);
  // Запуск одного файла/теста (-t, --plain-name, путь к файлу) оставляем полным.
  const narrowed = m && /(\s-t\s|--plain-name|\.test\.ts|_test\.dart)/.test(m[3] || '');
  if (!m || narrowed) return console.log('{}');
  const updated = `set -o pipefail; ${cmd} 2>&1 | tail -n 120`;
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      updatedInput: { ...input.tool_input, command: updated },
    },
  }));
});
