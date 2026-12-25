---
description: Прогнать проверки качества PrimakovApp по затронутым частям (backend / flutter / admin-web) и выдать отчёт PASS/FAIL.
argument-hint: "[backend|flutter|admin-web|all] — по умолчанию части, затронутые в git diff"
---

# Quality Gate (PrimakovApp)

Аргумент: `$ARGUMENTS`

1. **Определи области.** Если аргумент пуст — `git status --porcelain` и `git diff --name-only HEAD`: файлы в `backend/` → backend, `flutter/` → flutter, `admin-web/` → admin-web. `all` — все три.
2. **Запусти проверки параллельно** (независимые фоновые команды), из каталога соответствующей части:

   | Часть | Команды |
   | --- | --- |
   | backend | `npx tsc --noEmit -p tsconfig.test.json`; `npm run lint`; `npm test -- --coverage` (порог `coverageThreshold` в `jest.config.js`); `npm run build` — только если менялись миграции или конфиг сборки |
   | flutter | `flutter analyze`; `flutter test` |
   | admin-web | `npm run lint`; `npm run build` |
   | ассеты, зависимости, отрисовка | `node scripts/perf/check.mjs` (бюджет — `docs/engineering/performance.md`) |

3. **Сравни с базовой линией.** Сам по себе warning/info не провал. Провал — это: ошибка `tsc`, упавший тест, ошибка сборки, новый `error`/`warning` анализатора или линтера в изменённых файлах. Чтобы отличить новые замечания от старых, сопоставь их с изменёнными файлами.
4. **Быстрый security grep по диффу:** секреты (`password\s*=\s*['"]`, `api[_-]?key`, `BEGIN .*PRIVATE KEY`), SQL через шаблонные строки с пользовательским вводом, `console.log` с токенами/паролями.
5. **Отчёт:**

```
QUALITY GATE: PASS | FAIL
backend   — tsc: ✓/✗  tests: N/N  build: ✓/✗/—
flutter   — analyze: errors E, warnings W  tests: N/N
admin-web — lint: warnings W  build: ✓/✗
Новые проблемы в изменённых файлах: …
Предсуществующие (не блокируют): …
```

При FAIL из-за сборки предложи (или запусти, если идёт работа над задачей) `build-error-resolver` / `dart-build-resolver` / `react-build-resolver`.
