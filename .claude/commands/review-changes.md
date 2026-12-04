---
description: Ревью незакоммиченных изменений (или диапазона коммитов) субагентами PrimakovApp с отчётом по severity.
argument-hint: "[git-диапазон, например main..HEAD — по умолчанию незакоммиченные изменения]"
---

# Review Changes (PrimakovApp)

Цель: `$ARGUMENTS` (пусто — `git diff HEAD` плюс неотслеживаемые файлы в `backend/`, `flutter/`, `admin-web/`).

1. Собери список изменённых файлов. Если их нет — «Нечего ревьюить».
2. Запусти ревьюеров **параллельно**, передав каждому список файлов и цель изменения:
   - всегда `code-reviewer`;
   - `backend/**/*.ts` → `typescript-reviewer`; `migrations/*.sql` или SQL в `infrastructure/database/postgres` → `database-reviewer`;
   - `flutter/**` → `flutter-reviewer`; `admin-web/**` → `react-reviewer`;
   - auth, middleware, роуты, валидация, SQL, персональные данные → `security-reviewer`;
   - DTO/ответы с ПДн (профили, справочник, отзывы, экспорт), логи, сиды → `privacy-reviewer`;
   - `package.json`, `package-lock.json`, `pubspec.yaml`, `pubspec.lock` → `dependency-auditor`;
   - новые `catch`/fallback-ветки → `silent-failure-hunter`; новые тесты → `pr-test-analyzer`.
3. Сведи результаты в один отчёт без дублей: CRITICAL → HIGH → MEDIUM → LOW, у каждого пункта `файл:строка`, суть, предлагаемое исправление. Отметь ложные срабатывания, проверив код самостоятельно.
4. Вердикт: **Approve** (нет CRITICAL/HIGH) / **Warning** (только HIGH) / **Block** (есть CRITICAL). Ничего не исправляй без просьбы, если команда вызвана отдельно; внутри `/feature-dev` и `/fix-defect` исправь CRITICAL/HIGH сразу.
