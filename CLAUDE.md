# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Правила агента (стек, архитектура, безопасность, TDD, запрет пуша без подтверждения):

@AGENTS.md

## Регламент Claude Code (`.claude/`)

**Цикл любой задачи: Декомпозиция и план → TDD → Проверка → Ревью → Документация → Git.** Задача не готова, пока документация не синхронизирована с кодом. Единая точка входа — `/dev <задача>`. Детали цикла, контроль контекста и правила качества — в `.claude/rules/common.md` (грузится всегда); стековые правила подгружаются по путям `backend/`, `flutter/`, `admin-web/`. Источник `.agents/` (ECC для Antigravity) Claude Code не читает — правь `.claude/`.

| Когда | Что вызывать |
| --- | --- |
| Любая задача | `/dev` (алиасы: `/feature-dev`, `/fix-defect`) |
| Планирование | `code-explorer`, `planner`/`code-architect`; auth/роли/эндпоинты/ПДн → `threat-modeler`; критерии приёмки → `qa-engineer` |
| Тесты | `tdd-guide`; тесты на злоупотребления (IDOR, эскалация, mass assignment) → `abuse-case-tester` |
| Перед «готово» | `/quality-gate`, `qa-engineer` (приёмка), затем `/review-changes` |
| Ревью по зонам | `security-reviewer` (auth, RBAC, SQL), `privacy-reviewer` (ПДн), `database-reviewer` (миграции, запросы), `dependency-auditor` (зависимости) |
| Ошибки сборки | `build-error-resolver` (backend), `dart-build-resolver`, `react-build-resolver` |
| Изменились API, схема, экраны | `doc-updater` или `/update-docs` |
| Перед деплоем или релизом APK | `release-manager` |
| Изменились отрисовка, кэши, тяжёлые зависимости или ассеты; перед релизом | `performance-engineer`, скилл `performance-audit` |
| Периодический аудит | `/security-scan`, скиллы `production-audit`, `click-path-audit` |

**Автономный режим** (GitHub Action, `claude -p`, нет человека в сессии): G1 заменяет текст задачи, но только для `trivial`/`small` без риск-флагов; иначе — опубликуй план и остановись. Работай в своей ветке, итог — PR. Подробно — `docs/ai_development.md`.

**Экономия:** число субагентов — по таблице бюджета в `.claude/commands/dev.md`; не читай `.agents/`, сборки и бинарники.

Хуки: `guard-migrations.js` блокирует правку закоммиченных SQL-миграций; `trim-test-output.js` обрезает вывод полных прогонов тестов до хвоста; `docs-reminder.js` при остановке напоминает обновить docs, если изменены роуты, миграции или экраны. `git push` всегда спрашивает подтверждение, force-push запрещён.

## Документация

Подробности не дублируются здесь — читай нужный файл. Цифры в доках (миграции, таблицы, тесты) могут отставать от кода.

| Файл | Что внутри |
| --- | --- |
| [README.md](README.md) | Обзор продукта, модули, запуск, прод-сервер |
| [docs/README.md](docs/README.md) | Стек, сборка, переменные окружения, карта документации |
| [docs/architecture.md](docs/architecture.md) | Clean Architecture / DDD, диаграммы, ERD, алгоритмы |
| [docs/api_and_interfaces.md](docs/api_and_interfaces.md) | Контракты REST API, DTO, Zod, коды ошибок |
| [docs/database.md](docs/database.md) | Таблицы, индексы, миграции |
| [docs/frontend.md](docs/frontend.md) | Flutter и admin-web: экраны, провайдеры, дизайн-система |
| [docs/features.md](docs/features.md) | Реестр фич и roadmap |
| [docs/file_catalog.md](docs/file_catalog.md) | Пофайловый реестр |
| [docs/engineering/performance.md](docs/engineering/performance.md) | Правила и бюджет производительности, команды замеров; рядом аудит и ADR веб-карты |
| [docs/ai_development.md](docs/ai_development.md) | Автономный режим (CI, фон), бюджет токенов, метрики качества |
| [docs/development_plan.md](docs/development_plan.md) | План развития, P0-блокеры, порядок работ (следующие задачи) |
| [docs/verification_c1_c2.md](docs/verification_c1_c2.md) | Как проверить C1/C2 (ACC-01) и карта файлов по фичам |
| [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md), [docs/SERVER_UPDATE_GUIDE.md](docs/SERVER_UPDATE_GUIDE.md) | VPS, Docker, обновление, бэкапы |
| [docs/mobile_admin_architecture_and_design.md](docs/mobile_admin_architecture_and_design.md) | Концепция мобильной админки |
| [.docs/](.docs/README.md) | Внутренние аудиты экранов |

## Команды

### Backend (`backend/`)

```bash
npm run dev                                  # ts-node-dev с --transpile-only: типы НЕ проверяются
npm run build                                # tsc + копирование .sql миграций в dist
npm test                                     # все Jest-тесты, БД не нужна
npm test -- --coverage                       # с порогом покрытия из jest.config.js (как в CI)
npx jest --runTestsByPath tests/unit/Boarding.test.ts  # один файл по точному пути (Git Bash и PowerShell); без флага аргумент — регулярное выражение по путям
npx jest tests/api/grades.test.ts -t "имя"   # один тест
npx tsc --noEmit -p tsconfig.test.json       # проверка типов src + tests
npm run lint                                 # ESLint (typescript-eslint + no-floating-promises) по src и tests
npx ts-node scripts/migrate.ts               # миграции вручную
docker compose -f docker-compose.dev.yml up -d db   # Postgres на localhost:5433 (DB_HOST_PORT)
MIGRATION_TEST_DATABASE_URL=postgres://primakov:primakov@localhost:5433/postgres npx jest tests/integration/MigrationsCleanDatabase.test.ts  # все миграции на чистой БД и поверх старой схемы (fixtures/legacy-init.sql)
MIGRATION_TEST_DATABASE_URL=postgres://primakov:primakov@localhost:5433/postgres npm run test:pg  # все тесты на Postgres (tests/integration), как job backend-db в CI
```

- Отдельного npm-скрипта для миграций нет. Миграции накатываются при старте сервера.
- Креды БД в `docker-compose.dev.yml` (`primakov` / `primakov`, база `primakovapp`, порт `5433`) не совпадают с `.env.example` — поправь `.env`.
- Jest ищет тесты только в `backend/tests/{unit,integration,api}`. ESLint (`backend/eslint.config.js`) проверяет только `src/` и `tests/`; `any`, `require`, неиспользуемые переменные (кроме имён с `_`) и необработанные промисы — error, warnings нет.

### Flutter (`flutter/`)

```bash
flutter pub get
flutter analyze
flutter test
flutter test test/offline_cache_test.dart --plain-name "имя"
flutter run --dart-define=API_BASE_URL=http://localhost:3000/api
```

Без `--dart-define` приложение ходит на удалённый сервер (`lib/config/api_config.dart`), а не на localhost.

### Admin Web (`admin-web/`)

```bash
npm run dev     # http://localhost:5173
npm run build   # tsc -b + vite build
npm run lint    # oxlint
```

## Архитектура

Три клиента/сервиса: `backend` (REST API), `flutter` (мобильное приложение), `admin-web` (React-панель).

### Backend

- **DI вручную, без контейнера.** `src/main.ts` создаёт пул, прогоняет миграции, создаёт все Postgres-репозитории и передаёт их в фабрики роутов (`gradeRoutes(gradeRepository, userRepository)`). Новый репозиторий или модуль нужно подключить там.
- Путь фичи: интерфейс в `domain/repositories` → use case в `application/<модуль>` (возвращает `Result` из `shared/Result.ts`) → контроллер и роут в `presentation` → реализация в `infrastructure/database/postgres` и in-memory мок.
- RBAC: `authMiddleware` плюс проверки ролей в роутах; ошибки передаются через `next(...)` в `errorHandlerMiddleware`.
- Фоновые воркеры (дедлайны, SLA заявок, комендантский час пансиона) запускаются из `main.ts` и останавливаются там же в `shutdown`.
- Отправка уведомлений пока на моке (`MockPushNotificationService`); настройки уведомлений — в БД (`PostgresNotificationPreferencesRepository`).
- Если есть `admin-web/dist`, бэкенд сам раздаёт панель на том же порту.

### Миграции

SQL-файлы в `src/infrastructure/database/migrations/`, выполняются в лексикографическом порядке, каждый в своей транзакции; применённые записываются в таблицу `migrations` по имени файла. Поэтому изменения схемы — только новым файлом со следующим номером.
Многочисленные `check-*.js`, `seed-*.js` и т.п. в корне `backend/` — разовые служебные скрипты, не часть приложения.

### Тесты

API-тесты не поднимают `main.ts`: они собирают собственный Express из фабрики роутов, мок-репозиториев и `errorHandlerMiddleware` (пример — `tests/api/grades.test.ts`). Моки лежат в двух каталогах — `infrastructure/database/memory` и `infrastructure/database/mock`; оба используются, поэтому при изменении интерфейса репозитория проверяй оба. SQL Postgres-репозиториев покрыт частично: тесты на настоящей БД пишутся через харнесс `tests/integration/helpers/pg.ts` (`createTestDatabase` — временная БД с миграциями, `truncateAll` между тестами, `drop`; тесты репозиториев — `tests/integration/postgres/<Repo>.test.ts`, пример — `PostgresUserRepository.test.ts`); без `MIGRATION_TEST_DATABASE_URL` они пропускаются.

### Клиенты

- Flutter: `screens` → Riverpod `providers` → `services/api` (общий singleton Dio из `ApiConfig`, 401 вызывает logout) плюс `services/cache` для офлайна. Модели — в `models/api_models.dart`, строки RU/EN — в `config/app_localizations.dart`.
- Admin Web: единый axios-клиент `src/api/client.ts`; URL API берётся из `localStorage` (`primakov_api_url`), затем `VITE_API_URL`, затем `/api` на порту 3000 или `localhost:3000/api`.
