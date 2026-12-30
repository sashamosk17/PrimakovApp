# Backlog: backend до production-качества

Источник: `docs/development_plan.md` (разделы 2, 3, 6 — этапы C и E, только backend), сверка с кодом на 2026-12-07.
Новых фич нет, улучшаем существующее. Роли: STUDENT, TEACHER, STAFF, ADMIN, SUPERADMIN (родительских функций нет).
Команда `/next` сначала берёт верхнюю задачу из списка владельца внизу `NEXT_STEPS.md`, затем отсюда по порядку. Отметка `[x]` ставится, когда выполнено «Готово, когда».

## Решения владельца (2026-12-07)

1. **Демо-учётки** нужны на демо-сервере. Режим — переменная `DEMO_MODE` (в `validateEnv` и `.env.example`, BE-03):
   - `DEMO_MODE=true` (демо): BE-07 создаёт учётки с известными паролями;
   - `DEMO_MODE` не задан (production): BE-06 блокирует демо-учётки, BE-08 не даёт серверу стартовать, если демо-хеш есть в БД.
2. **Роли.**
   - SUPERADMIN остаётся отдельной ролью. Только SUPERADMIN управляет учётками ADMIN/SUPERADMIN (создание, изменение, блокировка, сброс пароля) — `userManagementPolicy.ts`. ADMIN может всё остальное.
   - STAFF — сотрудники, которые не преподают (воспитатели, хаус-мастеры, столовая):

     | Модуль | STAFF | Задача |
     | --- | --- | --- |
     | Пансион (выезды, комендантский час) | читает и обрабатывает | BE-24a |
     | Заявки | обрабатывает | BE-24b |
     | Столовая (меню) | редактирует | BE-24c |
     | Дома (баллы) | начисляет | BE-24d |
     | Расписание, объявления | только читает | BE-24e |
     | Оценки, ДЗ | нет доступа | abuse-тест в каждой BE-24x |
     | Управление пользователями | нет доступа | abuse-тест в каждой BE-24x |
3. **Сроки хранения** — записи удаляются, не обезличиваются. Сроки в env, значения по умолчанию:
   - журнал аудита (вместе с IP) — 1 год, `AUDIT_RETENTION_DAYS=365` (BE-12);
   - отзывы — 2 года, `REVIEW_RETENTION_DAYS=730` (BE-14);
   - удалённые пользователи стираются окончательно через 30 дней после удаления, `DELETED_USER_RETENTION_DAYS=30` (BE-13).
4. **Публичные маршруты** `/canteen`, `/rooms`, `GET /stories` закрываются авторизацией, как `/announcements` и `/users/teachers` (BE-32…BE-34). Flutter и admin-web на этих экранах должны отправлять токен и продолжать работать.
5. **Разовые скрипты в корне backend/** — решение после сверки миграций на сервере (вывод пришлёт владелец). BE-44 заблокирована до сверки. Полезные сиды (меню, расписание, сторис) переходят в демо-скрипт BE-07.
6. **Решения 2026-12-23** (ответы на вопросы бэклога):
   - BE-57: автора отзыва видит только SUPERADMIN. BE-116: CSI — только по одобренным отзывам.
   - BE-83: пансион ведут STAFF, ADMIN и SUPERADMIN, все видят всех воспитанников; TEACHER доступа не имеет.
   - BE-96: STAFF не видит ДЗ в расписании. BE-97: в сторис каждый видит только свой просмотр, персонал — число просмотров.
   - BE-122: тела запросов удалить из старого аудита. BE-131: хранить историю комментариев заявок.
   - BE-137: ночью засчитываются отметки с 20:00; отметка вне кампуса помечается, но не запрещается.
   - BE-184: фото профиля — только загруженная картинка, без внешних ссылок. BE-204: импорт МЭШ заменяет оценки.
   - BE-68: при окончательном стирании учётки связанные записи обезличиваются (уточняет пункт 3).
   - BE-153: ДЗ урока создаёт дедлайны ученикам. BE-164: настоящие сессии с отзывом.
   - BE-176: список уведомлений на сервере сейчас, push — позже, сервис не выбран (BE-251). BE-175: маршруты оставить.

## Сверка плана с кодом

| Пункт плана | Статус | Где |
| --- | --- | --- |
| P0-1 сиды с `password123`, в т.ч. ADMIN | актуален (007, 023; 029 пользователей не создаёт) | `migrations/007_SeedUsers.sql:4-9`, `023_SeedLargeScaleUsersAndClasses.sql:2-11` |
| P0-2 порт 3000 наружу | актуален | `docker-compose.prod.yml:40` (`"3000:3000"`) |
| P0-2 уязвимый `proxy-addr` | исправлен `npm audit fix` (BE-16, express 4.22.3) | `backend/package-lock.json` |
| P0-5 retention аудита, отзывов, удалённых | актуален, очистки нет | — |
| P0-6 `BoardingCurfewWorker` | актуален: время и МСК не учитываются, дублей за ночь нет защиты, ФИО/комната в аудите | `application/boarding/BoardingCurfewWorker.ts:40,70-88` |
| P0-9 `init.sql` в прод | исправлен (BE-46): схему задают только миграции, старая схема — фикстура теста | `tests/integration/fixtures/legacy-init.sql` |
| P1 Zod на мутациях | актуален для всех 9 перечисленных роутов; у части схем админки нет `.max()` | `ratingRoutes.ts:19`, `boardingRoutes.ts:15,21,50`, `houseRoutes.ts:18`, `userRoutes.ts:56,61`, `gradeRoutes.ts:23`, `adminRoutes.ts:37-41,55-143,189,196`, `deadlineRoutes.ts:32` |
| P1 публичные GET | актуален | `announcementRoutes.ts:17,19`, `canteenRoutes.ts:9-11`, `roomRoutes.ts:9-12`, `storyRoutes.ts:42`, `userRoutes.ts:52` |
| P1 CORS `*` + credentials | актуален | `config/cors.ts:46,64` |
| P1 CSP | helmet есть, CSP выключен | `main.ts:113-116` |
| P1 размер запроса | исправлен (BE-35): nginx `1m`, express `1mb` | `nginx/conf.d/app.conf:46`, `nginx/ssl/app-ssl.conf:54`, `presentation/middleware/jsonBodyParser.ts` |
| P1 единый `requireRoles` | частично: middleware есть, ручные копии в `boardingRoutes` и `houseRoutes` (`gradeRoutes`, `storyRoutes`, `adminRoutes` переведены, BE-20…BE-22) | `rbacMiddleware.ts:18`; копии `boardingRoutes.ts:25-55` (BE-72), `houseRoutes.ts:22` |
| P1 STAFF | нет ни в домене, ни в CHECK БД; в БД и домене есть SUPERADMIN | `shared/types.ts:1`, `001_CreateUsersTable.sql:7` |
| P1 `unhandledRejection` | исправлен (BE-36) | `infrastructure/config/processErrorHandlers.ts`, `main.ts` |
| P1 контейнер не от root | актуален, нет `USER` | `backend/Dockerfile` |
| P1 `/api/version`, `minAppVersion` | актуален; версия `0.2.0` захардкожена | `main.ts:144` |
| P1 SQL-тесты на Postgres | частично: миграции и демо-сиды гоняются в CI на Postgres (BE-18); SQL репозиториев не покрыт | `.github/workflows/ci.yml` |
| P1 гигиена скриптов | актуален: 21 скрипт в корне, ~11 с паролями/строкой подключения, 4 файла в `scripts/migrations/`; `backend.log` уже нет | `backend/*.js` |
| Rate limit на логин | исправлен | `authRoutes.ts:16` |
| JWT 7d, секрет без фолбэка, bcrypt 10 | исправлен; мёртвый `infrastructure/config/jwt.ts` с `dev_secret` удалён (BE-03) | `shared/utils/jwt.ts:9-16`, `Password.ts:3` |

Добавлено сверх плана: ESLint для backend (линтера нет), порог покрытия в Jest (нет), Postgres-сервис в CI, защита от перекрытия тиков `DeadlineNotificationWorker`, подозрения на IDOR в `deadlineRoutes.ts:32` и `ratingRoutes.ts:18`.

---

## Этап 1. Безопасность (P0)

## BE-01 Закрыть порт 3000 снаружи [ ] — ОТЛОЖЕНА
- Отложена 2026-12-07: установленные APK ходят на `http://primakov.ddns.net:3000/api` (`flutter/lib/config/api_config.dart:10`), закрытие порта их сломает. Идёт отладка, порт пока открыт.
- Зачем: API доступен в обход nginx.
- Где: `backend/docker-compose.prod.yml:40`; `deploy.sh` проверяет `127.0.0.1:3000` с хоста — менять не нужно; подсказка в `scripts/server/init-ssl.sh:66`
- Готово, когда: порт публикуется как `127.0.0.1:3000:3000`; `docker compose -f docker-compose.prod.yml config | grep 3000` показывает `host_ip: 127.0.0.1`; `docs/DEPLOYMENT_GUIDE.md` обновлён (строки про `:3000` как внешний адрес).
- Размер: trivial; Риск-флаги: deploy; Зависит от: BE-49 (новый APK раздан)

## BE-02 CORS: запрет `*` при `credentials: true` [x]
- Зачем: любой сайт может делать запросы с куками/токеном пользователя.
- Где: `backend/src/config/cors.ts`
- Готово, когда: при `ALLOWED_ORIGINS` с `*` в production сервер не стартует (или `*` игнорируется); unit-тест `tests/unit/cors.test.ts` на три случая (явный origin, чужой origin, `*`).
- Размер: trivial; Риск-флаги: security, deploy (проверить `ALLOWED_ORIGINS` на проде); Зависит от: —
- 2026-12-07, тесты 534/534 (9 skipped), cors.test.ts 8/8: `*` в `ALLOWED_ORIGINS` вне development — ошибка; `assertCorsConfig()` в `main.ts` при старте; wildcard-ветка удалена из `infrastructure/config/cors.ts`; `.env.example`, `DEPLOYMENT_GUIDE.md`.

## BE-03 Удалить мёртвый JWT-конфиг, `validateEnv` при старте, `DEMO_MODE` [x]
- Зачем: `infrastructure/config/jwt.ts` содержит `dev_secret` и `1h` — ловушка для будущего импорта; режим демо должен задаваться явно и проверяться при старте.
- Где: `infrastructure/config/jwt.ts`, `main.ts`, `validateEnv.ts`, `backend/.env.example`
- Готово, когда: файл удалён, `grep -r dev_secret backend/src` пусто; `validateEnv` вызывается до создания пула; `DEMO_MODE` принимает только `true`/`false`/не задан (иное — ошибка), по умолчанию выключен, описан в `.env.example`; unit-тесты: без `JWT_SECRET` или с секретом < 32 символов — ошибка; `DEMO_MODE=yes` — ошибка; не задан — `false`.
- Размер: trivial; Риск-флаги: auth; Зависит от: —
- 2026-12-07, тесты 549/549 (9 skipped): удалён `infrastructure/config/jwt.ts`; `DEMO_MODE` и `isDemoMode()` в `validateEnv.ts`; `tests/unit/validateEnv.test.ts`; вызов `validateEnvironment()` до пула уже был в `main.ts`; `.env.example`, `docs/README.md`, `docs/file_catalog.md`.

## BE-04 IDOR: `PATCH /deadlines/:id/complete` [x]
- Зачем: отметка дедлайна без проверки владельца/роли.
- Где: `presentation/routes/deadlineRoutes.ts`, use case дедлайнов
- Готово, когда: API-тест: чужой дедлайн → 403/404, несуществующий/невалидный `:id` → 400/404, свой → 200; `npx jest tests/api/deadline.test.ts`.
- Размер: small; Риск-флаги: security, RBAC; Зависит от: —
- 2026-12-07, тесты 553/553 (9 skipped): проверка владельца уже была в `DeadlineService.toggleComplete` (чужой → 404), код не менялся; в `tests/api/deadline.test.ts` добавлены чужие TEACHER/ADMIN/SUPERADMIN, несуществующий UUID, проверка вызова `update`; в `docs/features.md` исправлен код ответа 403 → 404.

## BE-05 Проверка доступа `GET /ratings` [x]
- Зачем: роут без проверки роли — возможно раскрытие оценок/отзывов не тем ролям.
- Где: `presentation/routes/ratingRoutes.ts`, контроллер рейтингов
- Готово, когда: матрица ролей зафиксирована тестом в `tests/api/ratings.test.ts` (STUDENT/TEACHER/ADMIN, без токена → 401); если доступ был шире нужного — сужен.
- Размер: small; Риск-флаги: security, ПДн; Зависит от: —
- 2026-12-07, тесты 554/554 (9 skipped): доступ был шире нужного (любая роль), `GET /api/ratings` сужен до ADMIN/SUPERADMIN, как список на экране Flutter; матрица ролей в `tests/api/rating.test.ts` (файла `ratings.test.ts` нет); `docs/api_and_interfaces.md`, `docs/llm_context.xml`.

## BE-06 Блокировка входа для демо-учёток с известным паролем [x]
- 2026-12-07: `MigrationsCleanDatabase.test.ts` на Postgres 15 и unit-тест миграции — 16/16. Перед выкладкой см. «Не выкладывать `033`» ниже.
- Зачем: на любой новой прод-БД миграции 007/023 создают ADMIN с `password123`.
- Где: новая миграция `033_*.sql` (закоммиченные 007/023 не трогаем)
- Готово, когда: миграция (без условия на env — миграции его не читают) переводит пользователей с известным хешем из 007/023 в заблокированный статус (или ставит невалидный хеш), только если хеш не менялся; на демо учётки восстанавливает BE-07; `MigrationsCleanDatabase.test.ts` проверяет, что после всех миграций вход `admin@primakov.school / password123` невозможен.
- Размер: small; Риск-флаги: migration, auth, deploy; Зависит от: BE-03

## BE-07a Демо-данные: учётки [x]
- 2026-12-07 · тесты 561/561 (18 skipped без БД; на Postgres `SeedDemo` + `MigrationsCleanDatabase` 22/22) · `src/infrastructure/database/demo/seedDemo.ts`, CLI `src/cli/seedDemo.ts` (не `scripts/`: прод-образ содержит только `dist`), `npm run seed:demo`; upsert только по совпадению id и email (чужая учётка не перезаписывается), восстановление отключённых 033; `DEPLOYMENT_GUIDE.md`, `file_catalog.md`. Меню, расписание и сторис — BE-07b (diff > 300 строк).
- Зачем: DEMO-01 — демо-стенд должен получать учётки и данные явно, а не через прод-миграции и разовые скрипты.
- Где: `backend/scripts/seed-demo.ts`, `package.json` (`npm run seed:demo`)
- Готово, когда:
  - скрипт работает только при `DEMO_MODE=true`, иначе завершается с ошибкой и ничего не пишет;
  - создаёт (или разблокирует и сбрасывает пароль после BE-06) демо-учётки с известными паролями;
  - переносит полезные сиды из разовых скриптов корня `backend/`: меню столовой, расписание, сторис;
  - идемпотентен: интеграционный тест на чистой БД — два запуска подряд не дают дублей, а без `DEMO_MODE` — ошибка и пустая БД.
  - Если diff > 300 строк — дробится на BE-07a (учётки) и BE-07b (меню, расписание, сторис).
- Размер: small; Риск-флаги: ПДн (демо-данные), auth, deploy; Зависит от: BE-03, BE-06

## BE-07b Демо-данные: меню, расписание, сторис [x]
- 2026-12-18 · тесты 1255/1255 (257 skip без Postgres; `tests/integration/SeedDemo.test.ts` гоняется в CI-джобе `backend-db` с BE-18, локально Docker не запущен) · ревью code-reviewer + database-reviewer: CRITICAL/HIGH нет; по MEDIUM в `seedDemo` после `BEGIN` берётся `pg_advisory_xact_lock` — два одновременных `seed:demo` не создают дублей меню и расписания (в схеме нет UNIQUE на дату); unit-тест порядка запросов; LOW — в BE-178.
- 2026-12-07 · нужно разрешение: `MIGRATION_TEST_DATABASE_URL=postgres://primakov:primakov@localhost:5433/postgres npx jest tests/integration/SeedDemo.test.ts` (и `docker compose -f backend/docker-compose.dev.yml up -d db`).
- 2026-12-09 (BE-18) · `SeedDemo.test.ts` прошёл на Postgres и теперь гоняется в CI; осталось ревью.
- Состояние: код и docs готовы, `tsc` чистый, тесты 563 passed, 23 skipped; интеграционные тесты с БД не запускались, ревью не проводилось; закоммичено по просьбе владельца 2026-12-09 (`[!]` снимается после прогона тестов на Postgres и ревью). Заодно исправлены классы демо-учеников из BE-07a (`10A` → `10-А`: расписания под `10A` не было).
- Зачем: вторая часть BE-07 — сиды из разовых скриптов корня `backend/` (`seed-canteen-week.js`, `seed-canteen-simple.js`, `apply-canteen-seed.js`, `seed-schedule.js`, `seed-stories-manual.js`, `scripts/seed-schedules.js`) переходят в `seedDemo`.
- Где: `src/infrastructure/database/demo/`, вызов из `seedDemo()`
- Готово, когда: те же условия, что в BE-07 (только при `DEMO_MODE=true`, идемпотентно, интеграционный тест на чистой БД без дублей); данные не дублируют сиды миграций 010/011/017/029.
- Размер: small; Риск-флаги: deploy; Зависит от: BE-07a

## BE-08 Startup-guard: отказ старта с демо-хешем в production [x]
- 2026-12-07 · тесты 567/567 (18 skipped без БД; на Postgres `MigrationsCleanDatabase` + guard 19/19) · `application/auth/DemoPasswordGuard.ts`, `IUserRepository.countWithPasswordHash` (Postgres + memory), вызов в `main.ts` после миграций; считаются и заблокированные учётки (их можно разблокировать), ошибка БД — отказ старта; `DEPLOYMENT_GUIDE.md`, `file_catalog.md`. Другая соль `password123` — BE-59.
- Зачем: страховка, если сид-учётки вернутся вручную или из бэкапа.
- Где: `main.ts`, репозиторий пользователей (метод подсчёта по хешу/флагу)
- Готово, когда: при `DEMO_MODE` не заданном и наличии активного пользователя с известным демо-хешем сервер пишет ошибку и не стартует; при `DEMO_MODE=true` стартует; unit-тесты на оба случая с in-memory репозиторием.
- Размер: small; Риск-флаги: auth, deploy; Зависит от: BE-03, BE-06

## BE-09 CurfewWorker: проверка только в окне комендантского часа по МСК [x]
- 2026-12-08 · тесты 585/585 (23 skipped без БД; новый `BoardingCurfewWindow.test.ts` 16/16, в т.ч. `TZ=UTC`) · `isWithinCurfewWindow` через `Intl` (`Europe/Moscow`), окно 21:30–07:00 (опции `now`, `curfewTime`, `wakeUpTime` в конструкторе), вне окна реестр не запрашивается; `tick()` больше не принимает `curfewTime`; старый тест получил фиксированные часы; `SERVER_UPDATE_GUIDE.md`, `features.md`. Устаревший статус в реестре — BE-61.
- Зачем: сейчас воркер круглосуточно считает отсутствие нарушением.
- Где: `application/boarding/BoardingCurfewWorker.ts`
- Готово, когда: нарушение фиксируется только после `curfewTime` и до утра по `Europe/Moscow`; unit-тесты с зафиксированным временем (до/после curfew, переход через полночь, сервер в UTC).
- Размер: small; Риск-флаги: ПДн, background job; Зависит от: —

## BE-10 CurfewWorker: одно нарушение на ученика за ночь [x]
- 2026-12-08 · тесты 591/591 (23 skipped без БД; новый `BoardingCurfewDedup.test.ts` 6/6, в т.ч. `TZ=UTC`) · `curfewNightKey` (дата начала ночи по МСК) и набор уже записанных учеников в памяти воркера, сбрасывается с новой ночью; ученик помечается только после успешной записи аудита (иначе повтор на следующем тике); отчёт тика по-прежнему перечисляет всех отсутствующих; `SERVER_UPDATE_GUIDE.md`, `features.md`. Дубль после перезапуска ночью — BE-62.
- Зачем: каждые 5 минут создаётся новая запись аудита на того же ребёнка.
- Где: `BoardingCurfewWorker.ts`, репозиторий аудита/пансиона
- Готово, когда: повторные тики за ту же ночь не создают новых записей; unit-тест: 12 тиков → 1 запись; следующая ночь → новая.
- Размер: small; Риск-флаги: background job; Зависит от: BE-09

## BE-11 CurfewWorker: без ФИО и комнаты в аудите [x]
- 2026-12-08 · тесты 594/594 (23 skipped без БД; новый `BoardingCurfewAuditPrivacy.test.ts` 3/3) · `details` = `studentId`, `detectedAt`, `source: "SYSTEM"` (без ФИО, класса, комнаты, статуса и `curfewTime`); `ipAddress` не передаётся (в БД NULL, admin-web показывает «local»); старый тест в `BoardingCurfewAndAllergenGuard.test.ts` проверял `details.status` — обновлён; `SERVER_UPDATE_GUIDE.md`. Тот же `127.0.0.1` в `ServiceDeskSLAWorker` — BE-63.
- Зачем: минимизация ПДн несовершеннолетних в журнале.
- Где: `BoardingCurfewWorker.ts:78-86`
- Готово, когда: в `details` только `studentId` и время; захардкоженный `ipAddress: "127.0.0.1"` заменён на явный признак системного события; тест проверяет отсутствие имени/комнаты в записи.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: BE-10

## BE-12 Retention: очистка `audit_log` [x]
- 2026-12-09 · тесты 614/614 (23 skipped без БД; новый `AuditRetention.test.ts` 13/13, `validateEnv` +8) · таблица фактически `audit_logs`; `application/audit/PurgeExpiredAuditLogsUseCase.ts` (граница `now − AUDIT_RETENTION_DAYS`, удаляется строго старше), `DataRetentionWorker.ts` (при старте и раз в сутки, защита от наложения тиков, ошибка одной задачи не останавливает другие — для BE-13/14), `IAuditRepository.deleteOlderThan` (Postgres + memory), `AUDIT_RETENTION_DAYS` в `validateEnv` и обоих `.env*.example`, start/stop в `main.ts`; `SERVER_UPDATE_GUIDE.md`, `docs/README.md`, `features.md`, `file_catalog.md`. Удаление одним `DELETE` без батчей — достаточно для объёма школы (ревью БД).
- Зачем: аудит с IP хранится бессрочно.
- Где: новый воркер/use case в `application/audit`, репозиторий аудита, `main.ts` (старт/стоп)
- Готово, когда: записи старше `AUDIT_RETENTION_DAYS` (по умолчанию 365, в `validateEnv` и `.env.example`) удаляются целиком вместе с IP; unit-тест с фиксированным временем (364 дня — остаётся, 366 — удалена); воркер останавливается в `shutdown`.
- Размер: small; Риск-флаги: ПДн, background job, data loss; Зависит от: BE-03

## BE-13 Retention: окончательное удаление удалённых пользователей [x]
- 2026-12-09 · тесты 648/648 (31 skipped без БД; новый `DeletedUserRetention.test.ts` 8/8, `validateEnv` +8), на Postgres 59/59 (новый `DeletedUserPurge.test.ts` 3/3), покрытие 84,18/60,69/89,79/84,85, tsc чистый, lint 0 errors · `application/user/PurgeDeletedUsersUseCase.ts` — задача `deleted_users` в `DataRetentionWorker`; `IUserRepository.purgeDeletedBefore` (Postgres: `deleted_at < $1::timestamptz`, т.к. столбец без зоны; memory-мок); `DELETED_USER_RETENTION_DAYS` в `validateEnv` и обоих `.env*.example`; миграция `034`: FK `house_point_transactions.awarded_by/student_id` и `stories.author_id` → `ON DELETE SET NULL NOT VALID` (ищутся по столбцу — имена на сервере могли быть из `init.sql`), `awarded_by` без `NOT NULL`, `HousePointTransaction.awardedBy: string | null`; остальные FK на `users` уже были явными (CASCADE: оценки, дедлайны, чекины, выезды, отзывы, просмотры, объявления, заявки автора, предметы учителя; SET NULL: аудит, исполнитель заявки, настройки). Тест на Postgres проверяет, что нет FK на `users` с NO ACTION/RESTRICT. Тело запроса с ПДн в `audit_logs.details` — BE-64; решения по остаткам ПДн — BE-68…BE-71. `database.md`, `SERVER_UPDATE_GUIDE.md`, `docs/README.md`, `features.md`, `file_catalog.md`.
- Зачем: soft-deleted пользователи (`users.deleted_at`) хранятся с ПДн бессрочно.
- Где: use case в `application/users`, репозиторий пользователей, воркер из BE-12; при необходимости новая миграция с `ON DELETE` для внешних ключей
- Готово, когда: пользователи с `deleted_at` старше `DELETED_USER_RETENTION_DAYS` (по умолчанию 30) удаляются из `users` физически; поведение зависимых записей (оценки, заявки, отзывы, аудит) задано явно через `ON DELETE`; unit-тест с фиксированным временем (29 дней — остаётся, 31 — удалён) и интеграционный тест на Postgres: удаление не падает на FK.
- Размер: small; Риск-флаги: ПДн, data loss, migration; Зависит от: BE-12, BE-19

## BE-14 Retention: отзывы [x]
- 2026-12-09 · тесты 631/631 (23 skipped без БД; новый `RatingRetention.test.ts` 9/9, `validateEnv` +8) · `application/rating/PurgeExpiredRatingsUseCase.ts` — задача `ratings` в `DataRetentionWorker` из BE-12; `IRatingRepository.deleteOlderThan` (Postgres + memory, у мока опциональные начальные данные); возраст от `created_at` — модерация и повторная оценка (меняют `updated_at`) срок не продлевают; `REVIEW_RETENTION_DAYS` в `validateEnv` и обоих `.env*.example`; `SERVER_UPDATE_GUIDE.md`, `docs/README.md`, `features.md`, `file_catalog.md`. Копия текста отзыва в `audit_logs` — BE-64.
- Зачем: отзывы хранятся бессрочно.
- Где: репозиторий рейтингов/отзывов, воркер из BE-12
- Готово, когда: отзывы старше `REVIEW_RETENTION_DAYS` (по умолчанию 730) удаляются; unit-тест с фиксированным временем (729 дней — остаётся, 731 — удалён).
- Размер: small; Риск-флаги: ПДн, data loss; Зависит от: BE-12

## Этап 2. Фундамент

## BE-15 ESLint для backend [x]
- 2026-12-09 · тесты 631/631 (23 skipped без БД), lint 0 errors / 127 warnings, tsc чистый · `backend/eslint.config.js` (ESLint 9 flat, typescript-eslint recommended, type-aware `no-floating-promises` через `tsconfig.test.json`; только `src/` и `tests/`), `npm run lint`; исправлены 6 floating promises (`void startServer()`, `void this.tick()`, `await` в `beforeEach` тестов); `no-explicit-any`, `no-unused-vars`, `no-require-imports`, `no-empty-object-type` — warn с TODO (BE-65); `CLAUDE.md`, `quality-gate.md`, `file_catalog.md`. Чистка warnings — BE-65.
- Зачем: линтера на бэкенде нет, массовые правки впереди.
- Где: `backend/eslint.config.js`, `backend/package.json` (`npm run lint`)
- Готово, когда: `typescript-eslint` recommended + `no-floating-promises`; существующие нарушения либо исправлены автофиксом, либо понижены до warn с TODO; `npm run lint` завершается с кодом 0.
- Размер: small; Риск-флаги: deps; Зависит от: —

## BE-16 CI: lint и `npm audit` для backend [x]
- 2026-12-09 · тесты 631/631 (23 skipped без БД), tsc чистый, lint 0 errors, `npm audit --omit=dev --audit-level=high` — 0 уязвимостей · `npm audit fix` без `--force`: только `package-lock.json`, major-обновлений нет (express 4.22.3, zod 4.6.7, proxy-addr исправлен); в job backend `ci.yml` шаги `npm run lint` (после tsc) и audit (последним); остались 21 moderate в dev-цепочке jest/glob — нужны major, в гейт не входят; `development_plan.md`, сверка в бэклоге. Зелёный CI на GitHub проверяется после push.
- Зачем: закрепить линтер и C4 (`npm audit fix`).
- Где: `.github/workflows/ci.yml`, `backend/package-lock.json`
- Готово, когда: `npm audit fix` применён без major-обновлений; в job backend шаги `npm run lint` и `npm audit --omit=dev --audit-level=high`; CI зелёный.
- Размер: small; Риск-флаги: deps, ci; Зависит от: BE-15

## BE-17 Порог покрытия в Jest и в CI [x]
- 2026-12-09 · тесты 631/631 (23 skipped без БД), покрытие statements 84,15% / branches 60,58% / functions 89,86% / lines 84,81% · `coverageThreshold.global` в `jest.config.js` = 84/60/89/84 (ratchet, округлено вниз); CI: `npm test -- --ci --coverage`; проверено, что завышенный порог (branches 99) даёт exit 1; `CLAUDE.md`, `quality-gate.md`, `development_plan.md`. Зелёный CI на GitHub проверяется после push.
- Зачем: покрытие веток ~60% и не контролируется.
- Где: `backend/jest.config.js`, `.github/workflows/ci.yml`
- Готово, когда: `coverageThreshold.global` = текущие значения (ratchet, без снижения); CI запускает `npm test -- --ci --coverage`; падение покрытия ломает CI.
- Размер: trivial; Риск-флаги: ci; Зависит от: BE-16

## BE-18 CI: Postgres-сервис и тест миграций [x]
- 2026-12-09 · тесты на Postgres 27/27 (локально, 0 пропущено) · job `backend-db` в `ci.yml`: `postgres:14`, `MIGRATION_TEST_DATABASE_URL`, `jest tests/integration --json` + проверка, что нет пропущенных; `db-tests.json` в `.gitignore`. Заодно `SeedDemo.test.ts` (BE-07b) прошёл на Postgres. Зелёный CI на GitHub не проверен — нужен push.
- Зачем: SQL и миграции не проверяются автоматически.
- Где: `.github/workflows/ci.yml`
- Готово, когда: job с `services: postgres:14`, `MIGRATION_TEST_DATABASE_URL` задан, `MigrationsCleanDatabase.test.ts` выполняется (а не пропускается) в CI.
- Размер: small; Риск-флаги: ci; Зависит от: BE-16

## BE-19 Харнесс интеграционных тестов Postgres-репозиториев [x]
- 2026-12-09 · тесты 631/631 (28 skipped без БД), на Postgres 56/56 (локально), tsc и lint чистые · `tests/integration/helpers/pg.ts`: `createTestDatabase` (временная БД из `MIGRATION_TEST_DATABASE_URL` + все миграции, проверка, что миграции не пропущены), `truncateAll` (все таблицы, кроме `migrations`, вместе с сидами), `drop` (идемпотентный, сбой очистки только логируется), `describeWithDb`; пример `PostgresUserRepository.test.ts` 5/5; `npm run test:pg`, job `backend-db` в CI запускает его; `CLAUDE.md`, `file_catalog.md`. Отдельный jest project не нужен: `tests/integration` уже в `testMatch`, без БД наборы пропускаются. `MigrationsCleanDatabase`/`SeedDemo` на харнесс не переведены (свои сценарии БД). Зелёный CI на GitHub не проверен — нужен push.
- Зачем: база для покрытия SQL в 17 репозиториях.
- Где: `backend/tests/integration/helpers/pg.ts`, `jest` project/скрипт `test:pg`
- Готово, когда: хелпер создаёт временную БД, гоняет миграции, чистит таблицы между тестами; один пример-тест (`PostgresUserRepository`) проходит локально и в CI.
- Размер: small; Риск-флаги: ci; Зависит от: BE-18

## BE-20 Единый `requireRoles` в `gradeRoutes` [x]
- 2026-12-09 · тесты 652/652 (31 skipped без БД), grades 8/8, tsc и lint чистые · `POST /grades/admin/import` через `requireRoles("ADMIN", "SUPERADMIN")`; в `grades.test.ts` добавлены 401, 403 для STUDENT/TEACHER (оценки не записываются), 200 для SUPERADMIN. Текст 403 сменился на общий `Permission denied` (клиенты на него не опираются). Docs не меняются: API и роли те же.
- Зачем: ручная копия проверки `ADMIN && SUPERADMIN`.
- Где: `presentation/routes/gradeRoutes.ts:26`
- Готово, когда: используется `requireRoles`; `tests/api/grades.test.ts` покрывает 401/403/200 по ролям и проходит.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: —

## BE-21 Единый `requireRoles` в `storyRoutes` [x]
- 2026-12-09 · тесты 661/661 (31 skipped без БД), story 15/15, tsc и lint чистые, security-review без замечаний выше LOW · `staffOnly` заменён на `requireRoles("ADMIN", "SUPERADMIN", "TEACHER")` для POST/PUT/DELETE; в `story.test.ts` матрица: 401 без токена и 403 STUDENT (сторис не меняются), 201/200 для TEACHER/ADMIN/SUPERADMIN. Текст 403 сменился на `Permission denied` (клиенты на него не опираются). Те же ручные копии в `boardingRoutes` → BE-72. Docs не меняются: API и роли те же.
- Зачем: локальный `staffOnly` с массивом ролей.
- Где: `presentation/routes/storyRoutes.ts:33-39`
- Готово, когда: `staffOnly` удалён, используется `requireRoles`; API-тест матрицы ролей проходит.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: —

## BE-22 Единый `requireRoles` в `adminRoutes` [x]
- 2026-12-09 · тесты 664/664 (31 skipped без БД), admin RBAC 7/7, tsc и lint чистые · ручной guard заменён на `router.use(requireRoles("ADMIN", "SUPERADMIN"))`; в `admin.test.ts` добавлены 403 STUDENT/TEACHER на `POST /admin/users` (пользователь не создаётся) и 200 SUPERADMIN. Текст 403 сменился с `Admin access required` на `Permission denied` (клиенты на него не опираются). Расхождение: `grep "role !=="` не пуст — остаётся `sessionGuardMiddleware.ts:52` (сверка роли токена с ролью в БД, это не проверка доступа). Docs не меняются: API и роли те же.
- Зачем: ручная проверка ролей в админ-роутере.
- Где: `presentation/routes/adminRoutes.ts:166`
- Готово, когда: используется `requireRoles`; `grep -rn "role !==" backend/src/presentation` пусто; API-тест 403 для STUDENT/TEACHER.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: —

## BE-23 Роль STAFF: домен и БД [x]
- Зачем: ROLE-01 (C3), отдельная роль сотрудника.
- Где: `shared/types.ts`, новая миграция с изменением CHECK в `users`, in-memory и mock-репозитории
- Готово, когда: STAFF принимается в домене и БД; `MigrationsCleanDatabase.test.ts` вставляет пользователя STAFF; ADMIN создаёт STAFF через админку (API-тест); `userManagementPolicy.ts` не меняется по смыслу: только SUPERADMIN управляет ADMIN/SUPERADMIN (регрессионный тест: ADMIN не может создать, изменить, заблокировать ADMIN и сбросить ему пароль → 403); STAFF пока не добавлен ни в один `requireRoles` (доступ — в BE-24a…e).
- Размер: small; Риск-флаги: migration, RBAC, auth; Зависит от: BE-20, BE-21, BE-22
- 2026-12-09 · тесты 672/672 (+33 skipped без БД), на Postgres 61/61 · `Role` и Zod-схемы ролей с `STAFF`, `ROLE_PERMISSIONS.STAFF = []`, `countByRole`, миграция `035_AddStaffRole.sql` (CHECK на чистой БД, enum `user_role` на томе из `init.sql`); API-тесты: ADMIN создаёт STAFF и переводит в STAFF, STAFF на `/api/admin/users*` → 403; docs: database, api_and_interfaces, architecture.

Общее для BE-24a…e: каждая задача добавляет свою строку в матрицу «роль × эндпоинт» в `docs/api_and_interfaces.md` и содержит abuse-тест (агент `abuse-case-tester`): токен STAFF на эндпоинтах оценок (`/grades/*`), ДЗ/дедлайнов (`/deadlines/*`, мутации) и управления пользователями (`/admin/users/*`) → 403.

## BE-24a STAFF: пансион [x]
- Зачем: воспитатели и хаус-мастеры ведут выезды и комендантский час.
- Где: `boardingRoutes.ts` (включая `PATCH /admin/leave-requests/:id/status`), политики пансиона
- Готово, когда: STAFF читает отметки, нарушения комендантского часа и заявки на выезд, меняет статус заявки на выезд → 200; STUDENT на тех же эндпоинтах → 403; общий abuse-тест проходит.
- Размер: small; Риск-флаги: RBAC, ПДн; Зависит от: BE-23, BE-26
- 2026-12-09 · тесты 756/756 (+33 skipped без БД) · `requireRoles("STAFF", "TEACHER", "ADMIN", "SUPERADMIN")` на `/boarding/admin/roster`, `/admin/leave-requests`, `PATCH .../:id/status` (RBAC до валидации) вместо трёх ручных копий — заодно сделана BE-72; `tests/api/boardingStaffAccess.test.ts` (19 тестов: 200 для четырёх ролей, STUDENT 403 и статус не меняется, без токена 401); общий abuse-тест `staffAccess.test.ts` зелёный. Расхождение: отдельного эндпоинта нарушений комендантского часа нет — отсутствующие видны в реестре, сами нарушения воркер пишет в аудит (`/admin/*`, STAFF закрыт). Текст 403 сменился на `Permission denied` (никто на него не завязан). Ревью: code, security, privacy — CRITICAL/HIGH нет, LOW → BE-78…BE-82. docs: `api_and_interfaces.md` (таблицы пансиона, матрица 2.15), `file_catalog.md`.

## BE-24b STAFF: заявки [x]
- Зачем: сотрудники обрабатывают заявки service desk.
- Где: `requestRoutes.ts`, `UpdateRequestStatusUseCase.ts:16`
- Готово, когда: STAFF видит очередь заявок и меняет их статус → 200; удаление заявок и изменение чужих настроек не открыто; общий abuse-тест проходит.
- Размер: small; Риск-флаги: RBAC, ПДн; Зависит от: BE-23
- 2026-12-09 · тесты 690/690 (+33 skipped без БД) · STAFF в `requireRoles` для `GET /requests/active`, `/requests/type/:type` и в `UpdateRequestStatusUseCase` (статус любой заявки, только `status`/`notes`); маршрута удаления нет (тест); общий abuse-тест `tests/api/staffAccess.test.ts` (оценки, дедлайны, `/admin/users*` → 403); docs: `api_and_interfaces.md` — таблица заявок и матрица «роль × эндпоинт» (раздел 2.15). Расхождение: в бэклоге матрица упомянута как существующая — создана в этой задаче; личные дедлайны (`POST /deadlines`, свой `PATCH .../complete`) доступны любой роли, abuse-тест проверяет только служебные и чужие.

## BE-24c STAFF: меню столовой [x]
- Зачем: работники столовой редактируют меню.
- Где: `adminRoutes.ts:162` (`/admin/canteen/*`) — STAFF допускается только на поддерево столовой, не на весь админ-роутер
- Готово, когда: STAFF создаёт, меняет, удаляет пункты меню → 200; STAFF на остальных `/admin/*` (кроме разрешённых в BE-24a/b) → 403; общий abuse-тест проходит.
- Размер: small; Риск-флаги: RBAC; Зависит от: BE-23, BE-31
- 2026-12-10 · тесты 985/985 (+33 skipped без БД) · шесть маршрутов `/admin/canteen/*` перенесены в `adminRoutes.ts` до общей `requireRoles("ADMIN", "SUPERADMIN")`, у каждого своя цепочка `requireRoles("STAFF", "ADMIN", "SUPERADMIN")` + аудит (RBAC до валидации); несовпавшие `/canteen/*` и другие методы падают в общую проверку → 403. `tests/api/adminCanteenStaffAccess.test.ts` (26 тестов: STAFF CRUD меню/блюд и copy-week → 200, мутация STAFF в аудите как `CREATE_CANTEEN`, ADMIN — одна запись аудита, STUDENT/TEACHER 403, без токена 401, STAFF на 17 других `/admin/*` → 403 без записи в аудит); `staffAccess.test.ts` зелёный. Расхождение: BE-24a/b не открывали STAFF ничего под `/admin/*` (их маршруты в `/boarding/admin/*` и `/requests/*`). Ревью: code, security — CRITICAL/HIGH нет, LOW → BE-94, BE-95 (формат `:id` — уже BE-90). docs: `api_and_interfaces.md` (2.11, матрица 2.15).

## BE-24d STAFF: баллы Домов [x]
- Зачем: хаус-мастеры начисляют баллы.
- Где: `houseRoutes.ts:18` (`POST /houses/award`)
- Готово, когда: STAFF начисляет баллы → 200; STUDENT → 403; общий abuse-тест проходит.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: BE-23, BE-27
- 2026-12-09 · тесты 785/785 (+33 skipped без БД) · ручная проверка роли в `houseRoutes.ts` заменена на `requireRoles("STAFF", "TEACHER", "ADMIN", "SUPERADMIN")` (до валидации) — заодно убрана копия из сверки P1 «единый `requireRoles`»; `tests/api/houseStaffAccess.test.ts` (8 тестов: 200 и `awardedBy` из токена для четырёх ролей, STUDENT 403 и ничего не сохранено, без токена 401, STAFF с невалидным телом 400, STAFF читает таблицу); общий abuse-тест `staffAccess.test.ts` зелёный. Текст 403 сменился на `Permission denied` (никто на него не завязан). Ревью: security — CRITICAL/HIGH нет, LOW → BE-84. docs: `api_and_interfaces.md` (2.13, матрица 2.15).

## BE-24e STAFF: расписание и объявления только на чтение [x]
- Зачем: сотрудникам нужно видеть расписание и объявления, но не менять их.
- Где: `scheduleRoutes.ts`, `scheduleAccessPolicy.ts:12`, `announcementRoutes.ts`
- Готово, когда: STAFF на GET расписания и объявлений → 200; на POST/PUT/PATCH/DELETE → 403; общий abuse-тест проходит.
- Размер: small; Риск-флаги: RBAC; Зависит от: BE-23, BE-32
- 2026-12-10 · тесты 1018/1018 (+33 skipped без БД) · STAFF добавлен в `UNRESTRICTED_ROLES` (`scheduleAccessPolicy.ts`) и в `requireRoles` групповых маршрутов (`scheduleRoutes.ts`, `staffOnly` → `scheduleReaders`): STAFF читает персональное (любого) и групповое расписание; через тот же список — уроки ученика в `GET /users/:id/profile`. Объявления STAFF читал уже после BE-32 (любой авторизованный). Мутации — только `/api/admin/schedules*`, `/api/admin/announcements*` → STAFF 403. `tests/api/scheduleAnnouncementStaffAccess.test.ts` (23: 200 на 4 GET расписания и 2 GET объявлений, 403 на 8 мутаций в админке, нет мутаций вне админки, регрессия STUDENT 403), +1 в `UserProfileAndDirectory.test.ts` (профиль). Расхождение: в `scheduleRoutes`/`announcementRoutes` мутаций нет, изменения расписания и объявлений живут в `adminRoutes`. Ревью: code, security — CRITICAL/HIGH нет; текст ДЗ в ответе расписания → BE-96. docs: `api_and_interfaces.md` (2.3, матрица 2.15).

## Этап 3. P1: валидация, доступ, эксплуатация

## BE-25 Zod: `POST /ratings` [x]
- Зачем: тело без валидации.
- Где: `ratingRoutes.ts:19`, `presentation/validation/ratingSchemas.ts`
- Готово, когда: `validate(schema)` со `.max()` на строки; API-тест: лишние поля/длинная строка/невалидная оценка → 400.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-15
- 2026-12-09 · тесты 710/710 (+33 skipped без БД) · `rateTeacherSchema` (`.strict()`, `rate` — целое 1–5 как CHECK в БД, `teacherId` ≤ 100, `comment` ≤ 2000) в `validate(...)` на `POST /ratings`, ручная проверка из контроллера убрана; 20 API-тестов на 400 (диапазон, тип, длина, лишние поля, невалидное не сохраняется). Расхождения: схемы лежат в `src/domain/validation/`, не в `presentation/validation/`; старые тесты слали оценки 6–10, которые на Postgres упали бы на CHECK, — переведены в 1–5. docs: `api_and_interfaces.md`, `file_catalog.md`.

## BE-26 Zod: мутации пансиона [x]
- Зачем: `/boarding/check-in`, `/leave-request`, `PATCH /admin/leave-requests/:id/status` без валидации.
- Где: `boardingRoutes.ts:15,21,50`, `boardingSchemas.ts`
- Готово, когда: схемы с `.max()`, `:id` — uuid; API-тесты 400 на невалидный ввод.
- Размер: small; Риск-флаги: validation, ПДн; Зависит от: BE-15
- 2026-12-09 · тесты 737/737 (+33 skipped без БД) · `boardingSchemas.ts` (`.strict()`: заметка ≤ 500 и координаты в диапазоне, `null` допустим — так шлёт Flutter; даты ≤ 50 символов как `VARCHAR(50)`, разбираемые, возврат не раньше выезда; статус `APPROVED`/`REJECTED`; `:id` — `z.guid`), `validateParams` в `validationMiddleware.ts`, RBAC до валидации; 27 API-тестов в `tests/api/boardingValidation.test.ts`. Расхождение: схемы в `src/domain/validation/`; даты без `.trim()`, т.к. `validate` не подменяет `req.body` (BE-77, найдено security-ревью). docs: `api_and_interfaces.md` (2.14), `file_catalog.md`.

## BE-27 Zod: `POST /houses/award` [x]
- Зачем: начисление баллов без валидации.
- Где: `houseRoutes.ts:18`, `houseSchemas.ts`
- Готово, когда: баллы — целое в допустимом диапазоне, причина с `.max()`; API-тест 400.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-15
- 2026-12-09 · тесты 777/777 (+33 skipped без БД) · `awardHousePointsSchema` (`.strict()`: Дом и категория — enum как CHECK в БД, баллы — целое 1–500 как `max` в admin-web, причина непустая ≤ 500, `studentId` — UUID или `null`, как шлёт Flutter) в `validate(...)` после проверки роли; 21 API-тест в `tests/api/houseValidation.test.ts` (400 и ничего не сохраняется, границы 1/500, STUDENT с невалидным телом → 403). Расхождение: схема в `src/domain/validation/`, не в `presentation/validation/`. Проверки в `AwardHousePointsUseCase` оставлены как защита домена. docs: `api_and_interfaces.md` (2.13), `file_catalog.md`.

## BE-28 Zod: `PUT /users/me` и `PUT /users/me/notifications` [x]
- Зачем: mass assignment профиля (роль, email).
- Где: `userRoutes.ts:56,61`, `userSchemas.ts`
- Готово, когда: `.strict()`-схемы со списком разрешённых полей; API-тест: попытка передать `role` → 400 и роль не меняется.
- Размер: small; Риск-флаги: validation, RBAC, ПДн; Зависит от: BE-15
- 2026-12-09 · тесты 818/818 (+33 skipped без БД) · `updateProfileSchema` и `updateNotificationSettingsSchema` (`.strict()`) в `validate(...)` на `PUT /users/me` и `/me/notifications`: имя непустое ≤ 50, `birthDate` — существующая `YYYY-MM-DD` с 1900 года (год `0000` давал 500 из Postgres), телефон ≤ 50 и telegram ≤ 100 как VARCHAR, фото ≤ 200 000 или `null`/`""` (удаление во Flutter), настройки — четыре boolean; `role`, `email`, `id`, `status`, `house`, `isBoarding`, `roomNumber`, `userId` → 400 и ничего не меняется; не-строка в имени раньше давала 500. 33 API-теста в `tests/api/userValidation.test.ts`, тела Flutter проходят. Расхождение: схема в `src/domain/validation/`; контроллер и раньше брал поля по белому списку, так что роль не менялась — теперь отказ явный. Ревью: code, security — CRITICAL/HIGH нет, LOW → BE-85…BE-87. docs: `api_and_interfaces.md` (2.2), `file_catalog.md`.

## BE-29 Zod: импорт оценок [x]
- Зачем: `POST /grades/admin/import` без валидации и лимита строк.
- Где: `gradeRoutes.ts:23`, `gradeSchemas.ts`
- Готово, когда: массив с `.max(IMPORT_MAX_ROWS)`, поля строк валидируются; API-тест 400 на превышение.
- Размер: small; Риск-флаги: validation; Зависит от: BE-15
- 2026-12-09 · тесты 865/865 (+33 skipped без БД) · `importMeshGradesSchema` (`.strict()`) в `validate(...)` на обоих маршрутах импорта — `/grades/admin/import` и `/admin/grades/import` (его вызывает admin-web): `csvData` непустая ≤ 100 000 символов и ≤ `IMPORT_MAX_ROWS` = 1000 строк (+ заголовок), `defaultPeriod` непустой ≤ 100, `classFilter` ≤ 50. Поля строк проверяет use case (строка → `errors`): предмет 1–255, период ≤ 100, ФИО ≥ 2 символов, ≤ 50 оценок, вес конечный в (0; 10] (`5(.)` писал NaN, `5(0)`/`5(100)` валили весь импорт ошибкой Postgres); > 10 000 оценок за импорт → 400; текст ошибки БД больше не уходит клиенту; эхо строки обрезано до 80 символов. 47 API-тестов в `tests/api/gradeImportValidation.test.ts` с лимитом тела как в `main.ts`. Расхождение: на входе не массив, а CSV-текст — лимит считается по строкам; маршрутов два. Ревью: code, security — CRITICAL/HIGH нет, MEDIUM исправлены, остаток → BE-88. docs: `api_and_interfaces.md` (2.12), `file_catalog.md`.

## BE-30 Zod: `PATCH /admin/users/:id/status` и `PATCH /admin/requests/:id` [x]
- Зачем: админские мутации без валидации.
- Где: `adminRoutes.ts:189,196`, `adminUserSchemas.ts`, `requestSchemas.ts`
- Готово, когда: enum статусов, uuid в `:id`; API-тесты 400.
- Размер: small; Риск-флаги: validation, RBAC; Зависит от: BE-15
- 2026-12-10 · тесты 885/885 (+33 skipped без БД) · `validateParams` с `z.guid` на `:id` обоих маршрутов; `updateUserStatusSchema` (`{ isActive: boolean }`, `.strict()`) — ручная проверка в `AdminController.updateUserStatus` убрана; `adminUpdateRequestSchema` (`.strict()`, хотя бы одно поле): `status`/`priority` — enum, `assigneeId` — UUID или `null`, `notes` ≤ 2000 или `null`. Раньше неизвестный статус (`DONE`) записывался в заявку. 21 API-тест в `tests/api/adminMutationValidation.test.ts`; в `admin.test.ts`, `adminUserEscalation.test.ts`, `accountLifecycle.test.ts` id моков `user-1`/`admin-2` заменены на UUID (в проде id — UUID). Расхождение: у статуса пользователя нет enum — это boolean `isActive`. Ревью: code, security — CRITICAL/HIGH нет, остаток → BE-89…BE-91. docs: `api_and_interfaces.md` (админ-таблица), `file_catalog.md`.

## BE-31 `.max()` во всех схемах админки [x]
- Зачем: `UpdateUserSchema`, `content`, `title`, `allergens` без лимитов.
- Где: `adminRoutes.ts:37-41,55-143` (вынести схемы в `presentation/validation/`)
- Готово, когда: у всех строк и массивов есть `.max()`; unit-тест на граничные длины.
- Размер: small; Риск-флаги: validation; Зависит от: BE-30
- 2026-12-10 · тесты 959/959 (+33 skipped без БД) · схемы вынесены из `adminRoutes.ts` в `src/domain/validation/adminContentSchemas.ts` (объявления, предметы, расписание/замены, меню, модерация отзывов) и `updateUserSchema` в `adminUserSchemas.ts`; у всех строк и массивов `.max()`: VARCHAR — по миграциям (категория объявления 100 по 029, имя/фамилия 100, класс 50, время урока 10, блюдо 255, предмет 150), TEXT — потолок (контент объявления 20 000, описание и ДЗ 5000, описание блюда/предмета 2000), URL ≤ 2048, id ≤ 100, аллергенов ≤ 30 по ≤ 100; две одинаковые схемы блюда слиты в `canteenMenuItemSchema`. 74 unit-теста граничных длин в `tests/unit/AdminSchemasLimits.test.ts`. Расхождение: схемы в `src/domain/validation/`, не в `presentation/validation/` (как в BE-25…BE-30). Ревью: code, typescript — CRITICAL/HIGH нет, MEDIUM (категория 50 при VARCHAR(100)) исправлен, остаток → BE-92, BE-93. docs: `api_and_interfaces.md` (2.11), `file_catalog.md`.

## BE-32 Закрыть `GET /announcements` авторизацией [x]
- Зачем: решено в плане — объявления не публичны.
- Где: `announcementRoutes.ts:17,19`
- Готово, когда: без токена → 401, с токеном → 200; API-тест.
- Размер: trivial; Риск-флаги: ПДн, breaking (старые APK); Зависит от: —
- 2026-12-10 · тесты 994/994 (+33 skipped без БД) · `router.use(authMiddleware)` в `announcementRoutes.ts` — оба GET без токена или с невалидным токеном → 401; `announcement.test.ts` (+9: 401 на обоих GET, 200 для пяти ролей, старые тесты с токеном); в `announcementCreate.test.ts` анонимный `POST /api/announcements` теперь 401 (с токеном по-прежнему 404). Клиенты сверены: Flutter — общий Dio из `ApiConfig` с `setToken`, объявления грузятся только после входа; admin-web — `apiClient` с токеном. Ревью: privacy — CRITICAL/HIGH нет, `authorId` не отдаётся; LOW (`print` в `announcement_service.dart`) → FL-03. docs: `api_and_interfaces.md` (2.7).

## BE-33 Закрыть `GET /users/teachers` авторизацией [x]
- Зачем: список учителей с контактами доступен анонимно.
- Где: `userRoutes.ts:52`
- Готово, когда: без токена → 401; API-тест.
- Размер: trivial; Риск-флаги: ПДн, breaking; Зависит от: —
- 2026-12-10 · тесты 1023/1023 (+33 skipped без БД) · `authMiddleware` на `GET /users/teachers` (`userRoutes.ts:53`); `user.test.ts` (+5: 401 без токена и с невалидным, 200 для STUDENT/TEACHER/ADMIN, состав полей ответа — только `id`, `firstName`, `lastName`, `fullName`). Расхождение: контактов эндпоинт и раньше не отдавал (белый список в `UserController.getTeachers`). Клиенты сверены: Flutter — `UserService` через общий Dio из `ApiConfig` с токеном, вызывается только с экрана рейтингов после входа; admin-web маршрут не использует (учителя — через `/admin/users?role=TEACHER`). Ревью: privacy — CRITICAL/HIGH/MEDIUM нет. docs: `api_and_interfaces.md` (2.2).

## BE-34 Закрыть `/canteen/*`, `/rooms/*`, `GET /stories` авторизацией [x]
- Зачем: решение владельца — публичных GET не остаётся.
- Где: `canteenRoutes.ts:9-11`, `roomRoutes.ts:9-12`, `storyRoutes.ts:42`; проверка клиентов — `flutter/lib/services/api`, `admin-web/src/api`
- Готово, когда:
  - без токена → 401, с токеном → 200 на каждом маршруте; API-тесты;
  - в `docs/api_and_interfaces.md` отмечено, что публичны только `/health`, `/api/health`, `/auth/login` (и `/api/version` после BE-40);
  - Flutter: запросы экранов столовой, комнат и сторис идут через общий Dio из `ApiConfig` с токеном (сверено по коду), экраны открываются под учёткой на локальном backend (`flutter run --dart-define=API_BASE_URL=http://localhost:3000/api`);
  - admin-web: те же запросы идут через `src/api/client.ts` с токеном, страницы столовой/комнат/сторис открываются без 401 (`npm run dev`);
  - если клиент не отправляет токен — исправление выносится в отдельную задачу в `flutter/` или `admin-web/` и выполняется до выкладки BE-34.
- Размер: small; Риск-флаги: ПДн, breaking (старые APK); Зависит от: BE-32, BE-33
- 2026-12-10 · тесты 1044/1044 (+33 skipped без БД) · `router.use(authMiddleware)` в `canteenRoutes.ts`, `roomRoutes.ts`, `storyRoutes.ts` (в сторис `authMiddleware` вынесен с отдельных маршрутов на роутер, `requireRoles` на POST/PUT/DELETE без изменений); новый `readRoutesAuth.test.ts` (+21: 401 без токена и с невалидным на 8 путях, 200 для пяти ролей); `canteen`/`room`/`story.test.ts` шлют токен. Клиенты сверены по коду: admin-web — `apiClient` с токеном (`App.tsx` сторис, `CanteenView.tsx`); Flutter — сторис через общий Dio из `ApiConfig`, а столовая и аудитории через собственные `Dio` в `canteen_provider.dart`/`room_provider.dart` с интерсептором токена из `tokenProvider` (расхождение с критерием «общий Dio»: токен уходит, но 401 не вызывает logout → FL-04); экраны открываются только после входа. Запуск UI не выполнялся (автономный режим) → «Перед выкладкой». Ревью: code-reviewer — APPROVE; privacy — HIGH до задачи: `GET /stories` отдаёт `viewedBy`/`author` любой роли (→ BE-97), MEDIUM фолбэк автора `"admin"` (→ BE-98). docs: `api_and_interfaces.md` (публичные маршруты, 2.6, 2.8, 2.10; роли управления сторис исправлены на Teacher/Admin/SuperAdmin).

## BE-35 Лимит размера запроса [x]
- Зачем: nginx принимает 20M.
- Где: `nginx/conf.d/app.conf:46`, `nginx/ssl/app-ssl.conf:54`, `main.ts:124`
- Готово, когда: `client_max_body_size 1m` в обоих конфигах, `express.json({ limit: '1mb' })` явно; `docker run nginx -t` с конфигами проходит; API-тест на 413.
- Размер: trivial; Риск-флаги: deploy; Зависит от: —
- 2026-12-10 · тесты 1049/1049 (+33 skipped без БД) · `client_max_body_size 1m` в `backend/nginx/conf.d/app.conf` и `backend/nginx/ssl/app-ssl.conf` (путь в бэклоге без `backend/`); `express.json({ limit: "1mb" })` вынесен в `presentation/middleware/jsonBodyParser.ts` (`JSON_BODY_LIMIT`), подключён в `main.ts`. Расхождение: ошибки body-parser уходили в `errorHandlerMiddleware` как 500 — теперь 413 `PAYLOAD_TOO_LARGE` и 400 `INVALID_JSON` без текста исключения парсера. Новый `requestBodyLimit.test.ts` (+5: 500 КБ и ровно 1 МБ → 200, 1 МБ + 1 байт → 413, битый JSON → 400). `nginx -t` в `nginx:alpine` проходит для обоих конфигов (SSL — с временным самоподписанным сертификатом). tsc чистый, ESLint без новых warnings. Ревью по чеклисту `/quality-gate` (trivial). Фото профиля (200 000 символов) теперь укладывается в лимит — BE-85 остаётся на граничный тест. docs: `api_and_interfaces.md` (раздел 4: 400 INVALID_JSON, 413), `development_plan.md`.

## BE-36 Обработчики `unhandledRejection` / `uncaughtException` [x]
- Зачем: необработанные ошибки роняют процесс без лога.
- Где: `main.ts`
- Готово, когда: ошибка логируется с контекстом, `uncaughtException` → корректный shutdown с ненулевым кодом; unit-тест вынесенного обработчика.
- Размер: trivial; Риск-флаги: —; Зависит от: —
- 2026-12-10 · тесты 1057/1057 (+33 skipped без БД) · новый `infrastructure/config/processErrorHandlers.ts`: оба события фатальны (как поведение Node по умолчанию) — лог `[FATAL] <событие>: <стек>`, `shutdown(1)` один раз (повторные ошибки только логируются), принудительный выход с кодом 1 через 10 с или при сбое shutdown. `main.ts`: `shutdown(exitCode)` вместо всегда `exit(0)`, ошибка `closeDatabasePool` логируется, SIGTERM/SIGINT → код 0. `processErrorHandlers.test.ts` (+8). tsc чистый, ESLint без новых warnings. Ревью по чеклисту `/quality-gate` (trivial). docs: `development_plan.md`, `file_catalog.md`.

## BE-37 Защита от перекрытия тиков `DeadlineNotificationWorker` [x]
- Зачем: в отличие от двух других воркеров, нет `isTicking`.
- Где: `DeadlineNotificationWorker.ts`
- Готово, когда: unit-тест: параллельный вызов `tick()` выполняется один раз.
- Размер: trivial; Риск-флаги: background job; Зависит от: —
- 2026-12-10 · тесты 1060/1060 (+33 skipped без БД) · код закоммичен ранее (266716b) без отметки в бэклоге — сверен и закрыт: флаг `isTicking` в `application/deadline/DeadlineNotificationWorker.ts`, параллельный `tick()` возвращает `{ sentCount: 0, checkedCount: 0 }` без вызова use case, флаг снимается в `finally`; `setInterval` вызывает `void this.tick()`. `DeadlineNotificationWorkerOverlap.test.ts` (+3: параллельный вызов — один запуск, следующий тик после завершения выполняется, исключение снимает блокировку). tsc чистый, ESLint без замечаний по файлам. Ревью по чеклисту `/quality-gate` (trivial). docs: воркер в документации не описан, менять нечего.

## BE-38 Контейнер backend не от root [x]
- Зачем: компрометация процесса = root в контейнере.
- Где: `backend/Dockerfile`
- Готово, когда: `USER node`, права на рабочие каталоги; `docker run --rm <image> id -u` ≠ 0; приложение стартует и отвечает на `/api/health`.
- Размер: trivial; Риск-флаги: deploy; Зависит от: —
- 2026-12-10 · тесты 1062/1062 (+33 skipped без БД) · `backend/Dockerfile`: `USER node` в production-стадии перед `CMD`; файлы приложения остаются за root (только чтение), backend на диск не пишет и томов не монтирует, поэтому `chown` не нужен. Новый `DockerfileNonRoot.test.ts` (+2). Проверено локально: образ собран, `docker run --rm <image> id -u` → `1000`, контейнер на чистой БД применил миграции 001–035, `/health` и `/api/health` → `ok` (`database: connected`), процесс `node dist/main.js` от `node`. tsc чистый, ESLint без замечаний. Ревью по чеклисту `/quality-gate` (trivial). docs: `DEPLOYMENT_GUIDE.md`, `development_plan.md`.

## BE-132 Сплошной проход по всем эндпоинтам: корнер-кейсы и безопасность [x]
- 2026-12-17 · код не менялся, тесты не прогонялись · аудит шестью агентами; список эндпоинтов и ролей — `docs/endpoint_audit.md`; новых задач 46: HIGH BE-133…BE-137 (выше остальных открытых), остальные BE-138…BE-176, AW-05, FL-08 в конце; недостающий эндпоинт — лента уведомлений (BE-176); BE-133…BE-136 и мок уведомлений сверены с кодом, BE-137 — с записью BE-61, остальное — по отчётам агентов.
- Зачем: находки до сих пор появлялись по ходу отдельных задач; backend целиком не проверялся.
- Где: все роуты `backend/src/presentation`, их контроллеры и use cases; вызовы API во Flutter и admin-web. Код не меняется — только бэклог.
- Готово, когда:
  - есть список всех эндпоинтов с ролями;
  - по каждому проверены: доступ по ролям и к чужим данным; неверный ввод и граничные значения; повторные и одновременные запросы; ответы при ошибках;
  - отдельно перечислены недостающие эндпоинты — только там, где клиенту нечем выполнить свой сценарий;
  - каждая находка, которой ещё нет в бэклоге, записана новой задачей с приоритетом (CRITICAL/HIGH — выше остальных открытых).
- Размер: large (аудит по модулям, несколькими субагентами); Риск-флаги: auth, ПДн; Зависит от: —

## BE-133 Rate limit обходится через X-Forwarded-For на порту 3000 [x]
- 2026-12-18 · тесты 1254/1254 (в т.ч. новые 13 в `trustProxy.test.ts`, 8 в `validateEnv.test.ts`; 257 skip без Postgres) · `trust proxy` — только точные IP из `TRUST_PROXY_IPS` (`infrastructure/config/trustProxy.ts`, проверка в `validateEnv`; подсеть, число и имя останавливают старт; не задан — XFF игнорируется); в `docker-compose.prod.yml` nginx получил адрес `172.30.0.10` в подсети `172.30.0.0/24` (динамические адреса — `.128/25`); docs: `.env.example`, `docs/README.md`, `SERVER_UPDATE_GUIDE.md`, `features.md`, «Перед выкладкой» (пересоздать сеть).
- Зачем: HIGH (аудит BE-132). `trust proxy 1` доверяет заголовку и при прямом заходе на открытый порт 3000: новый XFF в каждом запросе — новый `req.ip`, перебор паролей и общий лимит не ограничены.
- Где: `backend/src/main.ts:148`, `infrastructure/config/rateLimiter.ts`, `docker-compose.prod.yml`
- Готово, когда: доверяется только адрес nginx (не число прокси и не вся подсеть docker с шлюзом); запрос не от nginx с подменённым XFF получает `req.ip` сокета и 429 после лимита; тест настройки.
- Размер: small; Риск-флаги: security, auth, deploy; Зависит от: —

## BE-134 Дедлайн без описания не создаётся на Postgres [x]
- 2026-12-18 · тесты 1256/1256 (новый API-тест; тест на Postgres в `PostgresDeadlineRepository.test.ts` локально пропущен без БД — прогонит CI backend-db) · `description ?? ""` в `DeadlineController.createDeadline` и `PostgresDeadlineRepository.save` (Zod-дефолт не помог бы: `validate()` не подменяет `req.body`, BE-77); docs: `api_and_interfaces.md`.
- Зачем: HIGH (аудит BE-132). `description` в Zod необязателен и Flutter не шлёт пустой, а колонка `TEXT NOT NULL` — ответ 400 «Failed to save deadline».
- Где: `DeadlineController.createDeadline`, `domain/validation/deadlineSchemas.ts`, `003_CreateDeadlinesTable.sql`
- Готово, когда: `POST /deadlines` без `description` → 201, в БД пустая строка; API-тест и тест на Postgres.
- Размер: trivial; Риск-флаги: validation; Зависит от: —

## BE-135 Сторис: TEACHER меняет и удаляет чужие [x]
- 2026-12-18 · тесты 1268/1268 (+12: API 7, unit 5) · `storyPolicy.canManageStory`: ADMIN/SUPERADMIN — любую, остальные — только где `author` = `req.user.userId` (сторис без автора — только администрация); `UpdateStoryUseCase`/`DeleteStoryUseCase` принимают действующее лицо, чужая → 403, нет сторис → 404 (DELETE несуществующей раньше давал 200); update правит копию — ошибка валидации не оставляет мок изменённым; docs: `api_and_interfaces.md`.
- Зачем: HIGH (аудит BE-132). `PUT`/`DELETE /stories/:storyId` не проверяют автора: учитель может подменить сторис администрации, она останется от её имени.
- Где: `storyRoutes.ts`, `UpdateStoryUseCase.ts`, `DeleteStoryUseCase.ts`
- Готово, когда: TEACHER на чужую сторис → 403, она не изменилась; на свою → 200; ADMIN/SUPERADMIN — любую; API-тесты.
- Размер: small; Риск-флаги: RBAC; Зависит от: —

## BE-136 Админка: нельзя лишиться последнего SUPERADMIN и действовать над собой [x]
- 2026-12-18 · тесты 1281/1281 (+13: API 11 в `adminSelfAndLastSuperadmin.test.ts`, unit 2; 5 новых тестов на Postgres в `PostgresUserRepository.test.ts` локально пропущены без БД — прогонит CI backend-db) · своя учётка: удаление, блокировка (`/status` и `PUT`/`PATCH` с `isActive:false`) и смена роли → 403 `SELF_ACCOUNT_FORBIDDEN`; `delete`/`setActive(false)`/новый `setRole` в Postgres — транзакция с `pg_advisory_xact_lock` и проверкой, что активный SUPERADMIN остался, иначе откат и 409 `LAST_SUPERADMIN` (мок повторяет); `save()` больше не пишет роль; `delete` в `IUserRepository` обязателен (запасной `softDelete+save` стал бы молчаливым no-op); мок `setActive`/`delete` не видят удалённых, как Postgres. Ревью: code-reviewer и security-reviewer — APPROVE, без CRITICAL/HIGH; неатомарное обновление и устаревшая роль цели → BE-180. docs: `api_and_interfaces.md`.
- Зачем: HIGH (аудит BE-132). Единственный SUPERADMIN может удалить, заблокировать или понизить себя; два — удалить друг друга одновременно. ADMIN может заблокировать себя через `PUT` с `isActive:false`.
- Где: `userManagementPolicy.ts`, `AdminDeleteUserUseCase`, `AdminUpdateUserStatusUseCase`, `AdminUpdateUserUseCase`, репозиторий пользователей и моки
- Готово, когда: удаление, блокировка и смена роли своей учётки → 403; последнего активного SUPERADMIN нельзя убрать (409), в т.ч. двумя параллельными запросами; API-тесты и тест на Postgres.
- Размер: small; Риск-флаги: RBAC, auth; Зависит от: —

## BE-137 Пансион: утренняя отметка действует всю ночь, координаты не проверяются [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · с 21:30 до 07:00 МСК засчитываются отметки с 20:00 (`BOARDING_EVENING_CHECK_IN_FROM`) — в воркере, реестрах и дашборде. Отметка получает помету `ON_CAMPUS`/`OFF_CAMPUS`/`UNKNOWN` (миграция `049`, `CAMPUS_*`); координаты не хранятся, помету видит только персонал, статус она не меняет. Клиенты: AW-17, FL-20.
- Зачем: HIGH (аудит BE-132). Ученик отмечается в 08:00, уходит — в 23:00 он «присутствует», нарушения нет. `latitude`/`longitude` принимаются и отбрасываются. Граница 07:00 выбрана в BE-61 и ждёт подтверждения воспитателей (см. «Перед выкладкой»).
- Где: `application/boarding/curfewClock.ts` (`rosterCheckInCutoff`), `BoardingCheckInUseCase.ts`
- Готово, когда: владелец назвал начало вечернего окна и нужна ли геозона; unit-тесты с фиксированным временем (отметка в 08:00 → в 23:00 отсутствует).
- Размер: small; Риск-флаги: background job, ПДн; Зависит от: решение владельца

## BE-39 Ротация логов контейнеров [x]
- 2026-12-23 · тесты 3100/3100 с Postgres (общий прогон BE-39 и BE-47), tsc и ESLint чистые · общий блок `x-logging` в `docker-compose.prod.yml`: `json-file`, 10 МБ × 5 файлов у всех четырёх сервисов; `docker compose config` это показывает. Новый `ComposeLogRotation.test.ts` (+2); `DEPLOYMENT_GUIDE.md`. Ревью — сам (trivial). На сервере не проверялось — нужна выкладка.
- Зачем: логи растут бесконечно.
- Где: `docker-compose.prod.yml`
- Готово, когда: `logging: json-file` с `max-size`/`max-file` у всех сервисов; `docker compose config` это показывает.
- Размер: trivial; Риск-флаги: deploy; Зависит от: — (BE-01 снята владельцем 2026-12-23)

## BE-40 `/api/version` и `minAppVersion` [x]
- Зачем: старые APK должны узнавать о несовместимости, версия не захардкожена.
- Где: `main.ts:144`, новый роут `versionRoutes.ts`
- Готово, когда: `GET /api/version` → `{ version, minAppVersion }`; версия из `package.json`, `minAppVersion` из env; API-тест. (Клиентская часть — вне backend-бэклога.)
- Размер: small; Риск-флаги: —; Зависит от: —
- 2026-12-10 · тесты 1075/1075 (+33 skipped без БД) · новый `infrastructure/config/appVersion.ts` (версия из `backend/package.json`, путь работает из `src` и `dist`; `MIN_APP_VERSION` формата `X.Y.Z`, по умолчанию `0.0.0`, другой формат — отказ старта в `validateEnvironment`); публичный `presentation/routes/versionRoutes.ts`, смонтирован в `main.ts` до `sessionGuard`; `/health` тоже берёт версию из `package.json` вместо захардкоженной `0.2.0`. Тесты: `tests/unit/appVersion.test.ts`, `tests/api/version.test.ts` (+15). tsc чистый, ESLint без новых замечаний. Ревью: `code-reviewer`: APPROVE, только LOW. docs: `api_and_interfaces.md`, `file_catalog.md`, `docs/README.md`, `.env.example`, `.env.server.example`. BE-39 пропущена: зависит от отложенной BE-01.

## BE-41 CSP через helmet [x]
- Зачем: админка хранит токен в `localStorage`, CSP выключен.
- Где: `main.ts:113-116`
- Готово, когда: CSP включён с политикой под `admin-web/dist` (self, без `unsafe-inline` для скриптов); API-тест на заголовок; админка открывается без ошибок CSP в консоли.
- Размер: small; Риск-флаги: breaking (admin-web), security; Зависит от: —
- 2026-12-10 · тесты 1083/1083 (+33 skipped без БД) · новый `presentation/middleware/securityHeaders.ts`: helmet с CSP `default-src 'self'`, `script-src 'self'`, `script-src-attr 'none'`, `connect-src 'self'`, `object-src 'none'`, `base-uri`/`frame-ancestors`/`form-action 'self'`; стили `'self' 'unsafe-inline'` + Google Fonts, шрифты `fonts.gstatic.com`, картинки `'self' data: blob: https:` (сторис по внешним ссылкам); `upgrade-insecure-requests` выключен — сервер доступен по http. `main.ts` использует его вместо helmet с выключенным CSP. Тест `tests/api/securityHeaders.test.ts` (+8). Проверено: собранная админка (inline-скриптов и `eval` нет) под этой CSP открывается в headless Chrome, нарушений CSP в консоли нет. tsc чистый, ESLint без новых замечаний. Ревью: `code-reviewer` APPROVE; `security-reviewer` — CRITICAL/HIGH нет, MEDIUM (переключатель сервера в админке) вынесен в AW-01. docs: `development_plan.md`, `file_catalog.md`.

## BE-42 Покрытие веток: boarding [x]
- Зачем: boarding — 34% веток.
- Где: `tests/unit|api` для `application/boarding`
- Готово, когда: покрытие веток модуля ≥ 70% (`npx jest --coverage --collectCoverageFrom='src/application/boarding/**'`); порог в `jest.config.js` поднят.
- Размер: small; Риск-флаги: —; Зависит от: BE-17, BE-26
- 2026-12-10 · тесты 1118/1118 (+33 skipped без БД) · новый `tests/unit/BoardingBranches.test.ts` (+35): валидация, ошибки репозитория (с текстом и без), границы LATE/PRESENT, дефолты, воркер комендантского часа (вне окна, счётчики, повтор записи аудита после сбоя, пропуск перекрывающегося тика, `start`/`stop`, лог ошибки тика). Ветки `application/boarding` 54% → 96,6% (в бэклоге было 34% — замер устарел). `jest.config.js`: отдельный порог для `./src/application/boarding/` (statements 95, branches 90, functions 90, lines 95); такой ключ исключает модуль из `global`, поэтому global — по факту без boarding: 84/62/90/85 (было 84/60/89/84). tsc чистый, ESLint без замечаний. Ревью: `code-reviewer` APPROVE, LOW-замечание о порогах учтено. docs: `development_plan.md`.

## BE-43.. SQL-тесты Postgres-репозиториев по модулям [x]
- Зачем: SQL в 17 репозиториях не покрыт.
- Где: `tests/integration/postgres/<Repo>.test.ts` — одна задача на 2–3 репозитория одного модуля (users/auth, grades, schedule, boarding, requests, deadlines, houses/ratings, canteen/rooms/stories, audit), нумеруются BE-43a…BE-43i при взятии.
- Готово, когда: каждый публичный метод репозитория вызван на реальной БД; `npm run test:pg` зелёный в CI.
- Размер: small (на задачу); Риск-флаги: —; Зависит от: BE-19

## BE-43a SQL-тесты: users/auth (`PostgresUserRepository`) [x]
- Где: `tests/integration/postgres/PostgresUserRepository.test.ts`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-10 · тесты 1121/1121 (+57 skipped без БД), на Postgres 85/85 при TZ=UTC и TZ=Europe/Moscow · тест перенесён из `tests/integration/` в `tests/integration/postgres/` и расширен с 5 до 29: `save`/`findById`/`findByEmail` (все поля профиля и жизненного цикла пароля, регистр email, занятый email, не-UUID), `delete`, `findByRole`, `updatePassword`, `setActive`, `countWithPasswordHash`, `findAll` (фильтры, поиск, пагинация, границы), `countByRole`; `purgeDeletedBefore` уже покрыт `DeletedUserPurge.test.ts`. Найдено и исправлено: `birth_date` (DATE) читался на день раньше при зоне процесса восточнее UTC (`toISOString` → новый `formatDateColumn`, unit-тест `tests/unit/formatDateColumn.test.ts` +3); `%` и `_` в поиске `findAll` работали как подстановочные символы (`search=%` находил всех) — теперь экранируются. tsc чистый, ESLint без новых замечаний. Ревью: `code-reviewer` APPROVE, `database-reviewer` — CRITICAL/HIGH нет; оба MEDIUM в рамках задачи исправлены, остальное — BE-101, BE-102. docs: `CLAUDE.md`, `file_catalog.md`.

## BE-43b SQL-тесты: grades (`PostgresGradeRepository`, `PostgresSubjectRepository`) [x]
- Где: `tests/integration/postgres/PostgresGradeRepository.test.ts`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-10 · тесты 1121/1121 (+95 skipped без БД), на Postgres 67/67 при TZ=UTC и TZ=Europe/Moscow · новый `PostgresGradeRepository.test.ts` (+38): `saveBatch` (все поля, дробные значения, `ON CONFLICT` обновляет только значение/вес/тему, откат всего пакета при сбое, возврат соединения в пул), `findByStudentAndPeriod` (сортировка, чужие оценки, фильтр периода: триместры, «2», «Итог»/годовые, регистр, пустой период), `getStudentSummary` (взвешенное среднее, фильтр); предметы — `create`/`findById`/`findByName`/`findAll`/`delete` (дубликат имени, занятый id, не-UUID, каскад назначений), назначения учителей (`assign`/`remove`/`getTeacherSubjects`/`getAllAssignments`, каскад при удалении учителя). Код репозиториев не менялся. Найдено: фильтр периода совпадает по цифре года и по `%` → BE-103. tsc чистый, ESLint без замечаний. Ревью: `code-reviewer` APPROVE, LOW/MEDIUM учтены. docs: `file_catalog.md`.

## BE-43c SQL-тесты: schedule (`PostgresScheduleRepository`) [x]
- Где: `tests/integration/postgres/PostgresScheduleRepository.test.ts`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-10 · тесты 1121/1121 (+120 skipped без БД), на Postgres 148/148 при TZ=Europe/Moscow; новый набор 25/25 при TZ=UTC, Europe/Moscow, America/New_York · новый `PostgresScheduleRepository.test.ts` (+25): `save`/`update` (все поля уроков, замена уроков, откат нового и обновляемого расписания при сбое, возврат соединения в пул), `findById` (не-UUID), `getScheduleByGroup` (последняя дата, ничья по `updated_at`, точное имя класса, испорченный урок → fail), `getScheduleByDate`, `getScheduleByUserId` (удалённый, без класса, не-UUID), `getAll`. Найдено и исправлено: DATE читался как локальная полночь — при зоне восточнее UTC API отдавал дату на день раньше, а повторный `save` прочитанного расписания сдвигал дату в БД на день назад (новый `toUtcDay`, часть BE-102 по schedule); урок без учителя в `users` получал имя `" "` вместо пустого. Чтение строки расписания сведено в `loadSchedule`. tsc чистый, ESLint без новых замечаний. Ревью: `code-reviewer` APPROVE; MEDIUM про `setHours` в автосинхронизации ДЗ → BE-104. docs: `file_catalog.md`.

## BE-43d SQL-тесты: boarding (`PostgresBoardingRepository`) [x]
- Где: `tests/integration/postgres/PostgresBoardingRepository.test.ts`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-11 · тесты 1121/1121 (+146 skipped без БД), на Postgres 174/174 при TZ=Europe/Moscow; новый набор 26/26 при TZ=UTC, Europe/Moscow, America/New_York · новый `PostgresBoardingRepository.test.ts` (+26): `checkIn` (все поля, пустые заметки → NULL, FK, CHECK статуса, повторный id), `getStudentStatus` (10 последних по времени чекина, чужие не попадают, `activeLeave` — последняя APPROVED, пустой статус, не-UUID), `createLeaveRequest`/`getLeaveRequests` (все поля, FK, CHECK транспорта, сортировка, фильтр, CASCADE при удалении ученика), `updateLeaveRequestStatus`, `getBoardingRoster` (только STUDENT с `is_boarding`, сортировка, статус и время последнего чекина, ABSENT по умолчанию, пустой класс, `hasActiveLeave`). Найдено и исправлено: удалённые (`deleted_at`) ученики оставались в реестре, и `BoardingCurfewWorker` фиксировал бы на них нарушения — `getBoardingRoster` их исключает. Поведение из BE-61, BE-79, BE-82 тестами не закреплено. tsc чистый, ESLint без новых замечаний. Ревью: агент `code-reviewer` прервался на лимите API — ревью по чеклисту `/quality-gate` вручную. docs: `file_catalog.md`.

## BE-43e SQL-тесты: requests (`PostgresRequestRepository`) [x]
- Где: `tests/integration/postgres/PostgresRequestRepository.test.ts`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-16 · тесты 1121/1121 (+162 skipped без БД), на Postgres 190/190 при TZ=Europe/Moscow; новый набор 16/16 при TZ=UTC, Europe/Moscow, America/New_York · новый `PostgresRequestRepository.test.ts` (+16): `save`/`getById` (все поля, необязательные, повторный id, FK автора), `update` (изменяемые поля, `updated_at`, автор и дата создания не меняются, снятие исполнителя), все списки (фильтры и сортировка), ошибка `Result` при сбое БД. Найдено и исправлено: `priority` — VARCHAR, `ORDER BY priority DESC` давал URGENT, MEDIUM, LOW, HIGH, и HIGH-заявки оказывались в конце очереди; пять списков сортируют по рангу. tsc чистый. Ревью: `code-reviewer` APPROVE, LOW про view `active_requests` → BE-106. docs: `database.md`, `file_catalog.md`.

## BE-43f SQL-тесты: deadlines (`PostgresDeadlineRepository`, `PostgresDeadlineNotificationLogRepository`) [x]
- Где: `tests/integration/postgres/PostgresDeadlineRepository.test.ts`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-16 · тесты 1121/1121 (+177 skipped без БД), на Postgres 205/205 при TZ=Europe/Moscow; новый набор 15/15 при TZ=UTC, Europe/Moscow, America/New_York · новый `PostgresDeadlineRepository.test.ts` (+15): `save`/`findById`/`update`/`getByUser`/`getPendingDeadlines`, журнал уведомлений (пороги, повторная отметка, CASCADE), поведение при сбое БД. Найдено и исправлено: `getPendingDeadlines` отдавал дедлайны удалённых (`deleted_at`) пользователей, и воркер слал бы им уведомления. tsc чистый. docs: `file_catalog.md`.

## BE-43g SQL-тесты: houses/ratings (`PostgresHouseRepository`, `PostgresRatingRepository`) [x]
- Где: `tests/integration/postgres/PostgresHouseRepository.test.ts`, `PostgresRatingRepository.test.ts`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-16 · тесты 1121/1121 (+198 skipped без БД), на Postgres 226/226 при TZ=Europe/Moscow; новые наборы 21/21 при TZ=UTC, Europe/Moscow, America/New_York · два новых набора (+21): начисления (все поля, без ученика, стёртый автор, лимит), рейтинг Домов, отзывы (`save` с повторной оценкой, CHECK/FK, `update` с версией, `deleteOlderThan`, сбой БД). `getHouseStandings` при равенстве баллов не задавал порядок — добавлен вторичный ключ `h.house` (тест порядка проходил и до правки). tsc чистый. docs: `file_catalog.md`.

## BE-43h SQL-тесты: canteen/rooms/stories (`PostgresCanteenMenuRepository`, `PostgresRoomRepository`, `PostgresStoryRepository`) [x]
- Где: `tests/integration/postgres/`
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19
- 2026-12-16 · тесты 1121/1121 (+228 skipped без БД), на Postgres 253/253 при TZ=Europe/Moscow; новые наборы зелёные при TZ=UTC, Europe/Moscow, America/New_York · три новых набора; исправлено: дата меню читалась как локальная полночь и при `update` уезжала на день назад (это и BE-102); нулевые калории, БЖУ, вес, цена, координаты и вместимость сохранялись как NULL; меню дня шли по алфавиту (ужин раньше обеда). В job `backend-db` добавлен `TZ: Europe/Moscow`. tsc чистый, ESLint 0 errors. Ревью: `code-reviewer` APPROVE. docs: `file_catalog.md`.

## BE-43i SQL-тесты: audit и announcements (`PostgresAuditRepository`, `PostgresAnnouncementRepository`) [x]
- 2026-12-16 · тесты 1121/1121 (+239 skipped без БД), на Postgres 267/267 при TZ=Europe/Moscow · два новых набора; исправлено: `count` аудита не учитывал `fromDate`/`toDate` (total расходился с выборкой), `getAll` объявлений при недоступной БД бросал исключение вместо `Result.fail`. tsc чистый, ESLint 0 errors. Ревью: `code-reviewer` APPROVE, LOW → BE-111. Удаление объявлений на Postgres → BE-110. docs: `file_catalog.md`.
- Где: `tests/integration/postgres/`; announcements не входили в список модулей BE-43.
- Готово, когда: каждый публичный метод вызван на реальной БД; `npm run test:pg` зелёный.
- Размер: small; Риск-флаги: —; Зависит от: BE-19

## Этап 4. Чистка

## BE-44 Удалить разовые скрипты из корня backend [ ] — ЗАБЛОКИРОВАНА
- Зачем: 21 скрипт, ~11 с паролями/строками подключения.
- Где: `backend/*.js` (check-*, seed-*, apply-*, quick-seed, kill-locks и др.), `backend/scripts/*.js` с паролями
- Готово, когда: по итогам сверки скрипты удалены (сиды меню, расписания и сторис уже в BE-07, прочие нужные перенесены в `scripts/` и читают только env); `git grep -nE "postgres://[^$]+:[^@]+@|password\s*[:=]\s*['\"]" backend -- ':!*.test.ts'` пусто.
- Размер: small (diff — удаления); Риск-флаги: secrets; Зависит от: BE-07, сверка миграций на сервере (вывод от владельца)

## BE-45 Удалить `backend/scripts/migrations/` [x]
- Зачем: старый набор миграций, сервер его не читает, вводит в заблуждение.
- Где: `backend/scripts/migrations/` (4 файла)
- Готово, когда: каталог удалён; `grep -r "scripts/migrations" backend docs` пусто; `npm run build` и `npm test` зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: —
- 2026-12-16 · тесты 1121/1121 (+239 skipped без БД) · удалены 4 файла `backend/scripts/migrations/` и запускавший только их `backend/scripts/run-migration-003.js`; упоминания убраны из `CLAUDE.md` и `development_plan.md` (строка остаётся только в этом бэклоге). Расхождение: `npm run build` падал ещё до задачи (с BE-19 `tests/integration/helpers/pg.ts` попадал в сборку вне `rootDir`) — в `tsconfig.json` добавлен `exclude: tests`, сборка, `tsc` и тесты зелёные.

## BE-46 Отказ от `init.sql` в пользу миграций [x]
- 2026-12-16 · тесты 1126/1126 (+239 skipped без БД), на Postgres 267/267 при TZ=Europe/Moscow · `backend/init.sql` перенесён в `tests/integration/fixtures/legacy-init.sql` (фикстура теста обновления прод-тома); новый `tests/unit/SingleSchemaSource.test.ts` (+5); `CLAUDE.md`, `ci.yml`, `database.md`, `development_plan.md`, `file_catalog.md`. Расхождение: dev-compose уже не монтировал `init.sql`. Ревью: `code-reviewer` APPROVE; комментарий в `schedule.test.ts` → BE-112. Зелёный CI на GitHub не проверен — нужен push.
- Зачем: две параллельные схемы расходятся.
- Где: `backend/init.sql`, `docker-compose.dev.yml`, `MigrationsCleanDatabase.test.ts` (ветка «поверх init.sql»)
- Готово, когда: dev-БД поднимается только миграциями; `init.sql` удалён или заменён комментарием-указателем; тест миграций на чистой БД зелёный в CI.
- Размер: small; Риск-флаги: migration; Зависит от: BE-18

## BE-47 Документация backend по факту [x]
- 2026-12-23 · тесты 3100/3100 с Postgres (общий прогон BE-39 и BE-47), tsc и ESLint чистые · README: 51 миграция, 3100 тестов в 210 наборах, 100 тестов Flutter, версии admin-web, запуск без несуществующего скрипта миграций; `docs/README.md`: имена переменных `.env` по коду (`DB_IDLE_TIMEOUT`, `DB_CONNECTION_TIMEOUT`, `ALLOWED_ORIGINS`; `JWT_EXPIRES_IN` код не читает), 24 таблицы, 14 модулей API. Абсолютные ссылки на диск разработчика во всех `docs/*.md` заменены относительными, три битые в `frontend.md` исправлены; две в `remediation_plan.md` ведут на удалённые файлы и оставлены как история. Цифры в описаниях прошлых версий (`features.md`, `architecture.md`) не менялись. После BE-44 документацию проверить ещё раз.
- Зачем: README упоминает несуществующий npm-скрипт миграций, устаревшее число тестов; `docs/README.md` — число миграций; абсолютные ссылки на локальный диск в DEPLOYMENT_GUIDE.
- Где: `README.md`, `docs/README.md`, `docs/DEPLOYMENT_GUIDE.md`
- Готово, когда: все цифры сверены с кодом (`npm test` итог, `ls migrations | wc -l`); абсолютных ссылок `file:` и упоминаний этого скрипта в `README.md` и `docs` нет.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-45, BE-46 (BE-44 снята владельцем 2026-12-23)

## Вне backend-бэклога

P0-3 (HTTPS в клиентах), P0-4 (согласия и политика ПДн — новая функциональность), P0-7 (secure storage во Flutter), P0-8 (шифрованные offsite-бэкапы, `scripts/server/`), P0-10 (заглушки в клиентах), клиентская часть `minAppVersion`.

## BE-48 HTTPS на :9443 доступен снаружи [!]
- 2026-12-16 · нужна проверка владельца: с телефона через мобильную сеть открыть `https://primakov.ddns.net:9443/health`. С этой машины `curl -sI` отдаёт 200 (проверка сертификата прошла); код и docs не менялись.
- Зачем: перед закрытием порта 3000 (BE-01) клиентам нужен рабочий адрес через nginx; по словам владельца, `https://primakov.ddns.net:9443/api` с телефона, похоже, не открывается.
- Где: сервер (`NGINX_HTTPS_PORT=9443` в `backend/.env`, firewall/панель VPS), `backend/nginx/ssl/app-ssl.conf`, `scripts/server/init-ssl.sh`
- Готово, когда: с мобильной сети `curl -sI https://primakov.ddns.net:9443/health` отдаёт 200 с валидным сертификатом; найденная причина записана в `docs/DEPLOYMENT_GUIDE.md`.
- Размер: small; Риск-флаги: deploy; Зависит от: —
- Диагностика 2026-12-07: nginx слушает `0.0.0.0:9443->443`; с проводной сети `/health` 200, `/api/announcements` 200, сертификат LE валиден до 2027-03-05. `https://…:9443/api` (без маршрута) отдаёт 404 `Cannot GET /api` — вероятно, это и выглядело как «не работает». Осталось проверить `/health` с телефона через мобильную сеть.

## BE-50 Удалить старый контейнер `primakovapp-backend` на сервере [!]
- 2026-12-16 · нужно действие владельца на сервере (необратимое удаление): `docker ps -a` (сверить, что образ контейнера `primakovapp-backend` — `5a74233bbd74`), затем `docker rm -f primakovapp-backend && docker image rm 5a74233bbd74`, затем `docker ps -a` (`primakov-backend` healthy, `primakovapp-*` нет); код и docs не менялись.
- Зачем: контейнер 7-месячной давности (образ `5a74233bbd74`) в цикле `Restarting (1)` — тратит ресурсы, в его окружении могут быть старые секреты.
- Где: сервер (`docker ps -a`), `docs/SERVER_UPDATE_GUIDE.md`
- Готово, когда: `docker rm -f primakovapp-backend` и `docker image rm 5a74233bbd74` выполнены, текущий `primakov-backend` healthy; в `docker ps -a` нет `primakovapp-*`.
- Размер: trivial; Риск-флаги: deploy; Зависит от: —

## BE-49 Flutter: адрес API по умолчанию через nginx по HTTPS [ ]
- 2026-12-29 · сверка с кодом: адреса по умолчанию больше нет: сборка без `API_BASE_URL` по HTTPS не запускается. Осталось: в `docs/README.md:159,167` команды выпуска с `http://…:3000` такой запуск ломают; проверить APK на телефоне.
- Зачем: сейчас по умолчанию `http://primakov.ddns.net:3000/api` — в обход nginx и без TLS; блокирует BE-01 (связано с P0-3).
- Где: `flutter/lib/config/api_config.dart:10`, `docs/DEPLOYMENT_GUIDE.md`, `docs/frontend.md`
- Готово, когда: по умолчанию `https://primakov.ddns.net:9443/api`; `flutter analyze` и `flutter test` зелёные; новый APK собран и проверен на телефоне (логин, расписание).
- Размер: small; Риск-флаги: deploy; Зависит от: BE-48

## BE-51 CORS: шум в логе и режим по умолчанию [x]
- Зачем: на каждый заблокированный origin `cors.ts` пишет в лог весь список разрешённых адресов; при незаданном `NODE_ENV` включается режим development (любой `localhost:<порт>`).
- Где: `backend/src/infrastructure/config/cors.ts`
- Готово, когда: в лог пишется только заблокированный origin; незаданный `NODE_ENV` трактуется как production (или проверяется в `validateEnv`); unit-тест в `tests/unit/cors.test.ts`.
- Размер: trivial; Риск-флаги: security; Зависит от: BE-02
- 2026-12-16 · тесты 1131/1131 (+239 skipped без БД) · `infrastructure/config/cors.ts` (в бэклоге путь верный): незаданный и пустой `NODE_ENV` — production, для отклонённого запроса в лог пишется только его origin; `cors.test.ts` +5; `DEPLOYMENT_GUIDE.md`. tsc чистый, ESLint 0 errors. Ревью: security — CRITICAL/HIGH нет, остаток → BE-113, BE-114.

## BE-52 Отклонять секреты-заглушки из `.env*.example` [x]
- Зачем: заглушки `JWT_SECRET` в `.env.example` и `.env.server.example` длиннее 32 символов и проходят `validateEnvironment` — сервер стартует с публично известным ключом подписи (HIGH, ревью BE-03).
- Где: `backend/src/infrastructure/config/validateEnv.ts`, `backend/.env.example`, `backend/.env.server.example`
- Готово, когда: обе заглушки дают ошибку старта; unit-тест в `tests/unit/validateEnv.test.ts`.
- Размер: trivial; Риск-флаги: auth, security, deploy; Зависит от: BE-03
- 2026-12-16 · тесты 1135/1135 (+239 skipped без БД) · `validateEnv.ts`: список опубликованных значений `JWT_SECRET` (обе заглушки из `.env*.example`, прежняя из кода и ещё одна из `docs/README.md`, которой в бэклоге не было); `validateEnv.test.ts` +4 (значения из example-файлов читаются из самих файлов); пометки в example-файлах, `docs/README.md`, `DEPLOYMENT_GUIDE.md`. tsc чистый, ESLint 0 errors. Ревью по чеклисту `/quality-gate` (trivial).

## BE-53 Удалить неиспользуемый `infrastructure/config/environment.ts` [x]
- 2026-12-16 · тесты 1135/1135 (+239 skipped без БД) · файл удалён, импортов не было; `tsc`, сборка и покрытие зелёные, ESLint 0 errors. Ревью по чеклисту `/quality-gate` (trivial). Docs не меняются: упоминания остались только в историческом аудите `docs/remediation_plan.md`.
- Зачем: файл никем не импортируется, по умолчанию подставляет `NODE_ENV=development`.
- Где: `backend/src/infrastructure/config/environment.ts`
- Готово, когда: файл удалён; `tsc` и тесты зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-54 Дедлайны: сбой БД не должен выглядеть как 404 [x]
- 2026-12-16 · тесты 1139/1139 (+240 skipped без БД), на Postgres 268/268 при TZ=Europe/Moscow · не-UUID `:deadlineId` → 400 до запроса в БД; `findById` больше не глотает ошибку, сбой чтения и записи → 500; `update` фильтрует и по `user_id` (мок тоже); тесты API и Postgres; `api_and_interfaces.md`. tsc чистый, сборка проходит, ESLint 0 errors. Ревью: `code-reviewer` APPROVE, LOW про мок исправлен. `GET`/`POST` дедлайнов → BE-115.
- Зачем: `PostgresDeadlineRepository.findById` глотает любую ошибку и возвращает `undefined` — при падении БД клиент получает 404; `:deadlineId` не валидируется; `update` фильтрует только по `id`, без `user_id` (ревью BE-04, LOW).
- Где: `PostgresDeadlineRepository.ts`, `deadlineRoutes.ts`
- Готово, когда: не-UUID `:deadlineId` отклоняется до запроса в БД (400/404); ошибка БД даёт 500; тесты на оба случая.
- Размер: small; Риск-флаги: validation; Зависит от: —

## BE-55 Модерация отзывов не работает на Postgres [x]
- 2026-12-16 · тесты 1389/1389 (с Postgres, TZ=Europe/Moscow), tsc и сборка чистые, ESLint 0 errors · миграция `036_AddRatingStatus.sql`; `PostgresRatingRepository` читает и пишет `status`, реализует `getById`/`delete`; `GET /api/ratings` отдаёт только `APPROVED` (не `HIDDEN` и не `PENDING`); повторная оценка статус модератора не меняет; `getAll`/`getById`/`delete` в `IRatingRepository` обязательные; тесты `tests/api/ratingModeration.test.ts` и Postgres; `database.md`, `api_and_interfaces.md`, `file_catalog.md`. Ревью: `code-reviewer` APPROVE, LOW → BE-116, BE-117.
- Зачем: `PostgresRatingRepository` не читает и не пишет `status` (колонки нет в миграциях) и не реализует `delete` — скрытие отзыва не сохраняется, удаление из админки возвращает ошибку.
- Где: `PostgresRatingRepository.ts`, новая миграция, `GetTeacherRatingsUseCase`
- Готово, когда: статус сохраняется и читается, `DELETE /api/admin/ratings/:id` удаляет запись, скрытые отзывы не попадают в `GET /api/ratings`; тесты, включая интеграционный на Postgres.
- Размер: small; Риск-флаги: migration, ПДн; Зависит от: —

## BE-56 `POST /ratings`: только STUDENT и только об учителе [x]
- Зачем: оценку может отправить любая роль, `teacherId` не проверяется (ревью BE-05).
- Где: `ratingRoutes.ts`, `RateTeacherUseCase`
- Готово, когда: не-STUDENT → 403, `teacherId` не учителя → 400/404; API-тесты.
- Размер: small; Риск-флаги: RBAC, validation; Зависит от: BE-25
- 2026-12-16 · тесты 1153/1153 (+246 skipped без БД), tsc и сборка чистые, ESLint 0 errors · `requireRoles("STUDENT")` до валидации; `RateTeacherUseCase` проверяет, что `teacherId` — неудалённый TEACHER (404, сбой проверки — 500); `teacherId` — только UUID (400), иначе Postgres отвечал бы ошибкой типа; тесты `rating.test.ts`; `api_and_interfaces.md`, `architecture.md`. Ревью: code, security — CRITICAL/HIGH нет, LOW → BE-118. Flutter уже показывает форму только STUDENT.

## BE-57 Автор отзыва в `GET /api/admin/ratings` [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · автора отзыва видит только SUPERADMIN; ADMIN вместо `userId` получает `userName: "Аноним"` (иначе падает нынешний `RatingsView`). `ratingAuthorPolicy.ts`; обещание анонимности в docs уточнено.
- Зачем: админский список отдаёт `userId` автора (так описано в `api_and_interfaces.md`), а комментарий в `RatingController` обещает, что автор не раскрывается никому.
- Где: `AdminController.getRatings`, `Rating.toJSON`
- Готово, когда: владелец решил, видит ли администрация автора; код и документация согласованы.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: решение владельца

## BE-58 Закрепить алгоритм при проверке JWT [x]
- 2026-12-16 · тесты 1158/1158 (+246 skipped без БД), tsc и сборка чистые, ESLint 0 errors · `HS256` задан в `shared/utils/jwt.ts` при подписи и проверке; новый `tests/unit/jwtAlgorithm.test.ts` (+5: HS384, HS512 и `none` отклоняются); выданные раньше токены уже HS256 и остаются действительными; `api_and_interfaces.md`.
- Зачем: `verify` вызывается без `algorithms: ["HS256"]` (защита на будущее, ревью BE-05).
- Где: `backend/src/shared/utils/jwt.ts`
- Готово, когда: алгоритм задан явно; unit-тест: токен с другим алгоритмом отклоняется.
- Размер: trivial; Риск-флаги: auth; Зависит от: —

## FL-01 Flutter: не запрашивать отзывы не-администраторам [x]
- 2026-12-16 · тесты Flutter 82/82 (новый `teacher_ratings_screen_test.dart` +3), `flutter analyze` без errors и warnings (остались info) · `_loadTeacherRatings` выходит без запроса для всех, кроме ADMIN/SUPERADMIN — и при выборе учителя, и после отправки оценки; то же условие управляет блоком «Отзывы»; `frontend.md`. Ревью по чеклисту `/quality-gate` (trivial). SUPERADMIN во Flutter разбирается как STUDENT → FL-05.
- Зачем: после BE-05 экран рейтингов у STUDENT и TEACHER делает лишний запрос с ответом 403 (на экране не виден).
- Где: `flutter/lib/screens/teacher_ratings_screen.dart` (`_loadTeacherRatings`)
- Готово, когда: запрос списка идёт только для ADMIN/SUPERADMIN; widget-тест; `flutter analyze` и `flutter test` зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-05

## BE-59 Демо-пароль с другим хешем [x]
- 2026-12-16 · тесты 1408/1408 (с Postgres, TZ=Europe/Moscow), tsc и сборка чистые, ESLint 0 errors · guard сравнивает каждый различный хеш неудалённых учёток через bcrypt (`$2a$`/`$2b$`/`$2y$`); `countWithPasswordHash` заменён на `findPasswordHashes`; `check-auth.js` удалён; мок пользователей принимает начальный список; `start_period: 120s` в healthcheck backend (на сервере не проверено); `DEPLOYMENT_GUIDE.md`, `file_catalog.md`. Ревью: code, security — CRITICAL нет; пароли в других скриптах корня `backend/` — BE-44.
- Зачем: `033` и проверка по хешу не видят `password123`, захешированный с другой солью (`backend/check-auth.js`, старая инструкция в `DEPLOYMENT_GUIDE.md`).
- Где: проверка из BE-08 (`bcrypt.compare` вместо равенства хеша), `backend/check-auth.js` (отслеживается git, содержит адрес сервера и пароль БД по умолчанию)
- Готово, когда: BE-08 находит демо-пароль с любой солью и с префиксом `$2a$`/`$2y$` (сейчас сравнение хеша — точная строка, ревью BE-08); `check-auth.js` удалён; unit-тест.
- Размер: small; Риск-флаги: auth, secrets; Зависит от: BE-08

## BE-60 Раннер миграций не снимает advisory lock [x]
- 2026-12-16 · тесты 1440/1440 (1166 без БД + 274 на Postgres, TZ=Europe/Moscow), tsc чистый, ESLint 0 errors · `migrationRunner.ts`: явный `pg_advisory_unlock` на соединении блокировки до возврата в пул, при сбое снятия соединение уничтожается; тесты в новом `tests/unit/MigrationRunnerLock.test.ts` (+4; в `MigrationRunner.test.ts` — только разбор SQL). Ревью по чеклисту `/quality-gate` (trivial); docs не меняются: блокировка в них не описана. Старт без миграций при чужой блокировке → BE-119.
- Зачем: соединение возвращается в пул без `pg_advisory_unlock`; второй экземпляр может пропустить миграции и стартовать без них (ревью BE-06).
- Где: `backend/src/infrastructure/database/migrations/migrationRunner.ts`
- Готово, когда: блокировка снимается явно; unit-тест в `tests/unit/MigrationRunner.test.ts`.
- Размер: trivial; Риск-флаги: migration; Зависит от: —

## FL-02 Flutter: убрать демо-пароль из формы входа [x]
- 2026-12-17 · тесты Flutter 83/83 (`login_no_self_registration_test.dart` +1), `flutter analyze` без errors и warnings (остались info) · поле пароля пустое в `login_screen.dart` и `login_screen_old.dart`; из неиспользуемого `_old` убрана и подсказка «Demo: … / password123». Ревью по чеклисту `/quality-gate` (trivial); docs не меняются: подстановка пароля в них не описана.
- Зачем: `password123` подставляется в поле пароля; после `033` такой вход не работает.
- Где: `flutter/lib/screens/auth/login_screen.dart:22`, `login_screen_old.dart`
- Готово, когда: поле пустое; `flutter analyze` и `flutter test` зелёные.
- Размер: trivial; Риск-флаги: auth; Зависит от: —

## BE-61 Пансион: реестр учитывает только чекины текущей ночи [x]
- 2026-12-17 · тесты 1175/1175 (+247 skipped без БД), на Postgres 275/275 (`tests/integration`, TZ=Europe/Moscow) · `application/boarding/curfewClock.ts` (`rosterCheckInCutoff`), `getBoardingRoster(checkedInSince)` в Postgres и моке, воркер, реестр и дашборд передают границу; `SERVER_UPDATE_GUIDE.md`, `api_and_interfaces.md`, `file_catalog.md`. Расхождение: чекины считаются не с начала комендантского часа (21:30), а с последнего подъёма (07:00 МСК): иначе первый тик в 21:30–21:35 записал бы нарушение почти всем, кто отметился до отбоя. Ревью: `code-reviewer` APPROVE, LOW → BE-120.
- Зачем: `PostgresBoardingRepository.getBoardingRoster` игнорирует `_date` и берёт последний чекин за всё время — ученик, отметившийся PRESENT неделю назад, считается присутствующим, и `BoardingCurfewWorker` нарушение не фиксирует.
- Где: `PostgresBoardingRepository.getBoardingRoster`, `MockBoardingRepository`, вызов из `BoardingCurfewWorker`
- Готово, когда: статус в реестре берётся только из чекинов текущей ночи (с начала окна комендантского часа по МСК); unit-тест с фиксированным временем: вчерашний PRESENT → нарушение.
- Размер: small; Риск-флаги: background job; Зависит от: BE-09, BE-19

## BE-62 CurfewWorker: дедупликация нарушений, переживающая перезапуск [x]
- Зачем: после BE-10 учёт «уже записан за ночь» хранится в памяти процесса; перезапуск контейнера ночью (деплой, падение) или второй экземпляр дают повторную запись `BOARDING_CURFEW_VIOLATION`.
- Где: `BoardingCurfewWorker.ts`, `IAuditRepository` (поиск по `entity_id` и началу ночи) или отдельная таблица/уникальный ключ
- Готово, когда: новый воркер в ту же ночь не пишет повторную запись для уже записанного ученика; unit-тест с двумя экземплярами воркера на одном репозитории.
- Размер: small; Риск-флаги: background job, БД; Зависит от: BE-10, BE-19
- 2026-12-17 · тесты 1179/1179 без БД (248 skipped), на Postgres 276/276 (`tests/integration`, TZ=Europe/Moscow; 38 упали с `read ECONNRESET` и прошли повторным запуском) · кто уже записан за ночь, воркер берёт из журнала аудита (`IAuditRepository.getEntityIdsSince`, Postgres и мок), память процесса убрана; при сбое чтения тик не пишет и повторяет позже; `curfewNightKey` заменён на `curfewNightStart`; `SERVER_UPDATE_GUIDE.md`, `file_catalog.md`. tsc и сборка чистые, ESLint 0 errors. Ревью: code, database — CRITICAL/HIGH/MEDIUM нет.

## BE-63 ServiceDeskSLAWorker: без поддельного IP в аудите [x]
- 2026-12-17 · тесты 1180/1180 (+248 skipped без БД; `ServiceDeskSLA.test.ts` +1, без фикса падает на `127.0.0.1`) · `ipAddress` не передаётся, в `details` добавлен `source: "SYSTEM"`; данных автора заявки в записи нет (тест проверяет точный набор ключей). tsc чистый, lint 0 errors, build ок. Ревью по чеклисту `/quality-gate` и самопроверка по ПДн (trivial). docs: `SERVER_UPDATE_GUIDE.md`. Свободный текст `title` в записи — BE-121.
- Зачем: как в BE-11 — системное событие пишется с захардкоженным `ipAddress: "127.0.0.1"`, неотличимо от запроса с localhost.
- Где: `application/request/ServiceDeskSLAWorker.ts:98`
- Готово, когда: IP не передаётся, в `details` есть `source: "SYSTEM"`; в `details` нет ФИО автора заявки; unit-тест.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: —

## BE-64 Аудит: не сохранять текст отзыва и тело запроса с ПДн [x]
- Зачем: `auditMiddleware.ts` пишет `req.body` в `audit_logs.details` (маскируются только пароли и токены), поэтому `POST/PUT /ratings` сохраняет `comment` и `value` вместе с id автора на срок аудита, а не отзывов (найдено в ревью BE-14).
- Где: `presentation/middleware/auditMiddleware.ts`; разовая очистка уже записанных `details.body` для RATING — новая миграция
- Готово, когда: для отзывов (и других сущностей со свободным текстом ПДн) в аудит попадают только действие, сущность и id; тест проверяет отсутствие `comment` в записи.
- Размер: small; Риск-флаги: ПДн, migration; Зависит от: —
- 2026-12-17 · тесты 1192/1192 (+249 skipped без БД), на Postgres 277/277 (временный локальный PostgreSQL 16: Docker отвечал 500) · `auditMiddleware.ts`: тело запроса пишется только для `/canteen/*`, остальное — действие, сущность, id (id из тела — только UUID); миграция `037` стирает `details.body` у `RATING`; `AuditPayloadPrivacy.test.ts` +12, `AuditRatingBodyCleanup.test.ts` +1; `database.md`, `features.md`. Расхождение: `POST /api/ratings` не аудируется (middleware только в `adminRoutes`), текст отзыва туда не попадал; реальные ПДн были в телах других админских запросов. Ревью: code APPROVE; остаток → BE-121…BE-124.

## BE-65 ESLint: убрать warnings и вернуть правила в error [x]
- 2026-12-17 · тесты 1201/1201 без БД (249 skipped), на Postgres 277/277 (временный локальный PostgreSQL 16: Docker не запущен), tsc и сборка чистые, lint 0 замечаний (было 128 warnings) · правила снова `error`; `catch (e: any)` → `unknown` + `shared/errorMessage.ts`, строки БД — `QueryResultRow`, клиенты — `PoolClient`; новые `errorMessage.test.ts`, `lintConfig.test.ts`; убран мёртвый фолбэк `req.user.id` в `RequestController`/`StoryController`; `file_catalog.md`. Ревью: `code-reviewer` APPROVE, LOW → BE-125. Строка про «пока warning» в `CLAUDE.md` устарела — правит владелец.
- Зачем: после BE-15 в `src/` и `tests/` 127 warnings (`no-explicit-any` 110, `no-unused-vars` ~13, `no-require-imports` 3, `no-empty-object-type` 1), правила понижены до warn.
- Где: `backend/eslint.config.js`, файлы с нарушениями (`npm run lint`)
- Готово, когда: нарушения исправлены, правила снова `error`, `npm run lint` — 0 warnings; тесты и `tsc` зелёные.
- Размер: small; Риск-флаги: —; Зависит от: BE-15

## BE-66 Jest: фильтр по пути игнорируется в Git Bash на Windows [x]
- Зачем: `npx jest tests/unit/X.test.ts` и `npx jest <имя>` из Git Bash запускают все наборы (вероятно, кириллица в пути репозитория); пример в `CLAUDE.md` ссылается на несуществующий `tests/unit/Boarding.test.ts`.
- Где: `CLAUDE.md` (раздел «Команды»), при необходимости `jest.config.js`
- Готово, когда: причина найдена, в `CLAUDE.md` рабочая команда запуска одного файла на Windows и существующий пример.
- Размер: trivial; Риск-флаги: —; Зависит от: —
- 2026-12-17 · тесты 1201/1201 (+249 skipped без БД) · расхождение: проблема не воспроизводится (Jest 29.7.0, Node 22.22.2) — `npx jest <путь|имя>` и `npm test -- <путь>` из Git Bash запускают только подходящий набор, `tests/unit/Boarding.test.ts` существует (7 тестов); причина исходного наблюдения не установлена. В `CLAUDE.md` пример запуска одного файла заменён на `--runTestsByPath` (проверен в Git Bash и PowerShell); код не менялся.

## BE-67 CI: сверить SHA-пины экшенов с комментариями версий [x]
- Зачем: у `actions/checkout` комментарий `# v4.4.0`, но такого тега у checkout, вероятно, нет (ревью BE-18); пин не подтверждён.
- Где: `.github/workflows/ci.yml`, `.github/workflows/claude.yml`
- Готово, когда: каждый SHA соответствует тегу из комментария (`gh api repos/<owner>/<action>/git/ref/tags/<tag>`), комментарии исправлены.
- Размер: trivial; Риск-флаги: ci; Зависит от: —
- 2026-12-17 · тесты 1201/1201 (+249 skipped без БД) · расхождение: все пины в `ci.yml` и `claude.yml` уже соответствуют комментариям — `actions/checkout` v4.4.0 (тег существует), `actions/setup-node` v4.4.0, `subosito/flutter-action` v2.23.0, `anthropics/claude-code-action` v1.0.296 (аннотированный тег, запинен его коммит). Сверено через `git ls-remote --tags` (`gh` не установлен); workflow и прочие docs не менялись.

## BE-68 Retention: что остаётся от стёртой учётки [x]
- 2026-12-23 · тесты 3560/3560 с Postgres, tsc и ESLint чистые · при окончательном стирании учётки одной транзакцией обезличиваются заявки (заголовок и комментарии → «Текст удалён», описание и комната пустые), баллы Домов (`reason`), аудит (`details` и IP); объявления и заявки больше не удаляются (миграция `052`, `ON DELETE SET NULL`). Из старых записей комендантского часа и SLA убраны имя, класс, комната и заголовок. `creatorId` стёртого — `""`, иначе упали бы старые APK. Остаётся: имя в тексте, написанном другими; UUID в `entity_id` аудита. `anonymiseUserRecords.ts`, `DeletedUserPurge.test.ts`.
- Зачем: после BE-13 остаются без ссылки на пользователя: баллы Домов (свободный текст `reason` может называть ученика), сторис, заявки, где он исполнитель, и записи `audit_logs` о действиях админа над ним (`entity_id` = его id, `details` до BE-64 — с ФИО/контактами) ещё до 365 дней. Плюс CASCADE удаляет объявления автора и заявки создателя вместе с историей (ревью БД и privacy BE-13).
- Где: миграция с `ON DELETE` (например `house_point_transactions.student_id` → CASCADE), `PurgeDeletedUsersUseCase` (удалять/обезличивать аудит по `entity_id` в той же транзакции), политика конфиденциальности
- Готово, когда: владелец решил по каждой таблице «удалить / обнулить ссылку / оставить с обоснованием», решение отражено в схеме и тесте `DeletedUserPurge.test.ts`.
- Размер: small; Риск-флаги: ПДн, data loss, migration; Зависит от: BE-13, BE-64

## BE-69 `lessons.teacher_id` без внешнего ключа [x]
- 2026-12-17 · тесты 1454/1454 с Postgres (интеграционные 280/280 при TZ=Europe/Moscow), tsc, ESLint и сборка backend чистые, admin-web build зелёный · миграция `038` (сироты → NULL, FK `ON DELETE SET NULL`, индекс `idx_lessons_teacher`); урок без учителя в домене и API — `teacherId: ""`, а не `null` (установленные APK читают строку и уже пишут «Преподаватель не указан», Flutter не менялся); admin-web — «Без преподавателя», такие уроки не считаются конфликтом. Ревью: `code-reviewer` и `database-reviewer` APPROVE; MEDIUM (пустой выбор учителя в admin-web) исправлен.
- Зачем: после окончательного удаления учителя его UUID остаётся в расписании «сиротой», урок показывается без учителя (privacy-ревью BE-13).
- Где: новая миграция (обнулить сирот, nullable FK `ON DELETE SET NULL`), репозиторий расписания и клиенты — урок без учителя
- Готово, когда: у `lessons.teacher_id` есть FK, тест на Postgres: удаление учителя не оставляет сирот и не ломает чтение расписания.
- Размер: small; Риск-флаги: migration; Зависит от: BE-13

## BE-70 Индексы на FK-столбцы, ссылающиеся на `users` [x]
- 2026-12-17 · тесты 1202/1202 без БД (254 skipped), на Postgres 282/282 (временный локальный PostgreSQL 16: Docker не запущен; TZ=Europe/Moscow), tsc, ESLint и сборка чистые · миграция `039`: 6 индексов (`announcements.author_id`, `stories.author_id`, `house_point_transactions.awarded_by`/`student_id`, `ratings.user_id`, `system_settings.updated_by`); `UserForeignKeyIndexes.test.ts` и проверка на старой схеме в `MigrationsCleanDatabase.test.ts`; `database.md`, `file_catalog.md`. Расхождение: `requests` и `audit_logs` уже были проиндексированы. Ревью: `database-reviewer` APPROVE, LOW → BE-128.
- Зачем: `DELETE FROM users` (BE-13) для каждого удаляемого сканирует дочерние таблицы без индексов: `house_point_transactions.awarded_by/student_id`, `stories.author_id`, `announcements.author_id`, `requests.creator_id/assignee_id`, `audit_logs.user_id` и др. (ревью БД BE-13).
- Где: новая миграция `CREATE INDEX IF NOT EXISTS`
- Готово, когда: у каждого FK на `users` есть индекс (тест на Postgres через `pg_constraint`/`pg_index`).
- Размер: trivial; Риск-флаги: migration; Зависит от: BE-13

## BE-71 Провалидировать FK из миграции 034 [x]
- Зачем: ограничения `034` созданы `NOT VALID` — старые «висячие» ссылки (сиды `stories.author_id`) не проверены и мешают восстановлению с валидацией (ревью БД BE-13).
- Где: новая миграция: обнулить ссылки на несуществующих пользователей, затем `VALIDATE CONSTRAINT`
- Готово, когда: `pg_constraint.convalidated = true` для трёх ограничений `034`; тест на Postgres.
- Размер: trivial; Риск-флаги: migration; Зависит от: BE-13
- 2026-12-17 · тесты 1459/1459 (с Postgres, TZ=Europe/Moscow), без БД 1202 (+257 skipped), tsc чистый, ESLint без замечаний · миграция `040_ValidateUserForeignKeys.sql`: «висячие» ссылки в трёх столбцах `034` обнуляются, ограничения проверяются; новый `ValidateUserForeignKeys.test.ts`, проверка на старой схеме в `MigrationsCleanDatabase.test.ts`; `database.md`, `file_catalog.md`. Ревью БД: APPROVE, LOW про комментарий и старую схему исправлены.

## BE-72 Единый `requireRoles` в `boardingRoutes` [x]
- Зачем: три одинаковые ручные проверки `["ADMIN", "SUPERADMIN", "TEACHER"]` (найдено при BE-21); STAFF (BE-24a) придётся добавлять в каждую копию.
- Где: `presentation/routes/boardingRoutes.ts:25-55` (`/admin/roster`, `/admin/leave-requests`, `PATCH /admin/leave-requests/:id/status`)
- Готово, когда: ручные копии заменены на `requireRoles`; API-тест 401/403 STUDENT/200 TEACHER, ADMIN, SUPERADMIN по трём маршрутам проходит.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: —
- 2026-12-09 · сделана в составе BE-24a (тот же коммит): `requireRoles` на трёх маршрутах, тест 401/403/200 — `tests/api/boardingStaffAccess.test.ts`.

## BE-73 Единый `requireRoles` в `houseRoutes` [x]
- Зачем: ручная проверка `allowedRoles.includes(req.user.role)` (найдено при BE-22); STAFF (BE-24d) придётся добавлять в копию.
- Где: `presentation/routes/houseRoutes.ts:22` (`POST /houses/award`)
- Готово, когда: ручная проверка заменена на `requireRoles`; API-тест 401/403 STUDENT/200 для разрешённых ролей проходит.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: —
- 2026-12-17 · тесты 1202/1202 (+257 skipped без БД) · сделана в составе BE-24d (коммит 8a8958c): `requireRoles` на `POST /houses/award`, тест 401/403/200 — `tests/api/houseStaffAccess.test.ts`; код и docs не менялись.

## BE-74 Клиенты: роль STAFF в Flutter и admin-web [x]
- 2026-12-17 · Flutter 91/91, `flutter analyze` без errors и warnings; admin-web `build` и `lint` проходят (тестов в admin-web нет), backend не менялся и не прогонялся · `UserRole.STAFF`; сотрудник не видит дедлайнов, успеваемости и пансиона ученика (главная, сервисы, диалог ДЗ, уведомления), получил кнопку баллов Домов; роль из свежего профиля заменяет сохранённую; в admin-web STAFF в создании, изменении и фильтре; `flutter/test/staff_role_test.dart`; `frontend.md`. Ревью: security — CRITICAL/HIGH нет; code — 2 HIGH (устаревшая роль сессии, уведомления о дедлайнах) исправлены. Приложение на устройстве и панель в браузере не проверялись. Остаток → BE-129, FL-07.
- Зачем: после BE-23 сервер отдаёт `role: "STAFF"`, а Flutter разбирает неизвестную роль как `STUDENT` (`flutter/lib/models/api_models.dart:49-55`) и покажет сотруднику экраны ученика; в admin-web `Role` без `STAFF` (`admin-web/src/types.ts:1`) — роль нельзя выбрать при создании учётки.
- Где: `api_models.dart` (`UserRole`), навигация по роли во Flutter, `admin-web/src/types.ts` и формы пользователей, строки RU/EN
- Готово, когда: Flutter-тест разбора `STAFF`; в admin-web можно создать STAFF; сотрудник не видит экранов ученика.
- Размер: small; Риск-флаги: RBAC; Зависит от: BE-23

## BE-75 Заявки: правила переходов статусов и аудит смены статуса [x]
- 2026-12-17 · backend 1233/1233 (+257 skipped без БД) с порогом покрытия, `tsc` и ESLint чистые; admin-web `build` и `lint` проходят; тесты на Postgres не запускались (SQL не менялся) · `requestStatusPolicy.ts`: `COMPLETED`/`CANCELLED` окончательные, остальные переходы свободные; оба пути (`/requests/:id/status` и `/admin/requests/:id`) идут через `UpdateRequestStatusUseCase`, недопустимый переход → 400; аудит `REQUEST_STATUS_CHANGED` с `{ from, to }`; повторный `COMPLETED` через админку больше не переписывает `completedAt`; admin-web показывает отказ и не закрывает окно; `requestStatusTransitions.test.ts`; `api_and_interfaces.md`, `file_catalog.md`, `frontend.md`. Ревью: `code-reviewer` APPROVE, 2 MEDIUM исправлены, третье → AW-02. Остаток → BE-130, BE-131.
- Зачем: найдено при BE-24b — STAFF/ADMIN переводят любую заявку, в т.ч. COMPLETED/CANCELLED, в любой статус; при переоткрытии стирается `completedAt`; кто менял статус, не записывается; `notes` перезаписываются целиком.
- Где: `application/request/UpdateRequestStatusUseCase.ts`, аудит
- Готово, когда: недопустимые переходы → 400; смена статуса пишется в аудит (без текста заметок); тесты.
- Размер: small; Риск-флаги: —; Зависит от: BE-24b

## BE-76 STAFF: очередь заявок в admin-web [x]
- Зачем: admin-web работает с заявками через `/api/admin/requests`, куда STAFF не допускается (весь админ-роутер — ADMIN/SUPERADMIN); после BE-24b сотрудник обрабатывает заявки только через `/api/requests/*`.
- Где: `adminRoutes.ts:189-190` или перевод admin-web на `/api/requests/active` + `PATCH /api/requests/:id/status`; `admin-web/src/App.tsx:282,590`
- Готово, когда: STAFF видит и обрабатывает очередь в admin-web; остальные `/admin/*` для STAFF → 403.
- Размер: small; Риск-флаги: RBAC, ПДн; Зависит от: BE-24b, BE-74
- 2026-12-17 · admin-web тесты 5/5, `build` и `lint` проходят; backend не менялся (4 набора по заявкам и правам STAFF 100/100, остальные не запускались); в браузере не проверялось · STAFF входит в панель и видит только «Заявки»: `GET /requests/active` + `PATCH /requests/:id/status`, без назначения исполнителя; `/api/admin/requests` для него не открывался; список заявок сбрасывается при выходе; `src/access.ts`, `tests/access.test.ts` (`npm test`, в CI job admin-web — Node 22); `api_and_interfaces.md`, `frontend.md`, `file_catalog.md`. Ревью: code APPROVE, security — CRITICAL/HIGH нет; остаток → AW-03, AW-04.

## BE-77 `validate()` не подменяет `req.body` распарсенным значением [x]
- 2026-12-20 · тесты 1292/1292 (+11, `validatedBody.test.ts`; 263 skipped без БД) · `validate` кладёт в `req.body` результат разбора, `params` не меняются. Нестрогие схемы теперь срезают поля вне схемы, поэтому `birthDate`/`phone`/`telegram` добавлены в `updateUserSchema` (заодно закрыта BE-147). Расхождение: `teacherId` в отзывах уже UUID, пример из «Зачем» неактуален. Ревью: code-reviewer и security-reviewer — APPROVE, только LOW; остаток → BE-181, тело меню в аудите — BE-124. docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: `.trim()` и другие преобразования Zod не доходят до контроллеров (`validationMiddleware.ts` вызывает `schema.parse`, но отбрасывает результат); например, `teacherId` с пробелами проходит схему, а в репозиторий уходит необрезанным.
- Где: `presentation/middleware/validationMiddleware.ts`, все роуты с `validate(...)`
- Готово, когда: `req.body = schema.parse(req.body)`; API-тест: значение с пробелами по краям сохраняется обрезанным; существующие тесты зелёные.
- Размер: small; Риск-флаги: validation; Зависит от: —

## BE-78 Пансион: заявку на выезд подаёт только STUDENT [x]
- 2026-12-20 · backend тесты 1305/1305 (+13; 263 skipped без БД), flutter 95/95 (+4) · `requireRoles("STUDENT")` на `POST /boarding/check-in` и `/leave-request` до валидации; `/my-status` оставлен всем ролям (только свои данные, его запрашивают старые APK). Flutter показывал экран пансиона и TEACHER/ADMIN — теперь только STUDENT (`UserRole.canUseBoarding`). Ревью: security-reviewer — APPROVE, только LOW; остаток → BE-182. docs: `api_and_interfaces.md`, `endpoint_audit.md`, `file_catalog.md`, `frontend.md`.
- Зачем: найдено security-ревью BE-24a — `POST /boarding/leave-request` (и `/check-in`) доступны любой роли; STAFF/TEACHER может подать заявку на себя и сам её одобрить.
- Где: `boardingRoutes.ts` (`requireRoles("STUDENT")` на `/check-in`, `/leave-request`, возможно `/my-status`); проверить Flutter-экран пансиона для не-учеников
- Готово, когда: STAFF/TEACHER/ADMIN на `POST /leave-request` и `/check-in` → 403; STUDENT → 200; тесты.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: BE-24a

## BE-79 Пансион: аудит и правила смены статуса заявки на выезд [x]
- 2026-12-20 · тесты 1316/1316 (+11; 267 skipped без БД), набор пансиона на Postgres 31/31 (+4), tsc и ESLint чистые · решение окончательное: меняется только `PENDING` (атомарный `UPDATE ... AND status = 'PENDING'`), несуществующая заявка → 404, решённая (в т.ч. с тем же статусом) → 400; аудит `LEAVE_REQUEST_STATUS_CHANGED` с исполнителем и `{ from, to }`, без ученика и дат; `leaveRequestDecision.test.ts`. Клиенты не менялись: admin-web показывает кнопки только у `PENDING`. Ревью: code и privacy — только LOW. docs: `api_and_interfaces.md`, `endpoint_audit.md`, `file_catalog.md`. BE-39 и BE-47 пропущены: зависят от отложенной BE-01 и заблокированной BE-44.
- Зачем: найдено при BE-24a — не записывается, кто одобрил; статус меняется повторно (APPROVED → REJECTED); несуществующий `id` даёт 200 (`rowCount` не проверяется).
- Где: `UpdateLeaveRequestStatusUseCase.ts:17-22`, `PostgresBoardingRepository.ts:96-99`, аудит
- Готово, когда: несуществующий id → 404; повторная смена решённой заявки → 400 (или по решению владельца); смена статуса пишется в аудит с `userId` исполнителя; тесты (в т.ч. на Postgres).
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-24a

## BE-80 Пансион: ошибки чтения без текста ошибки БД клиенту [x]
- 2026-12-20 · тесты 1317/1317 (+1; 267 skipped без БД), tsc и ESLint чистые · сбой БД в `GET /boarding/admin/roster` и `/admin/leave-requests` → 500 через `errorHandlerMiddleware`, причина только в серверном логе; новый `GetLeaveRequestsUseCase`; `boardingReadErrors.test.ts`. `GET /api/admin/boarding/roster` (тот же use case) тоже больше не отдаёт текст ошибки БД, но код пока 400 → BE-144. Клиенты не менялись. Ревью: сам (trivial). docs: `api_and_interfaces.md`, `endpoint_audit.md`, `file_catalog.md`. BE-39, BE-47 и BE-49 пропущены: ждут BE-01, BE-44 и BE-48.
- Зачем: `BoardingController.getLeaveRequests` ловит исключение в контроллере и отдаёт `error.message` с 400; `GetBoardingRosterUseCase.ts:12` возвращает `err.message` в ответ.
- Где: `BoardingController.ts:122-132`, `GetBoardingRosterUseCase.ts`
- Готово, когда: чтение заявок через use case с Result; сбой репозитория → 500 через `errorHandlerMiddleware` без текста ошибки БД; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-81 Пансион: `GET /admin/leave-requests` с лимитом и фильтром [x]
- 2026-12-20 · тесты 1335/1335 (+18; 270 skipped без БД), набор пансиона на Postgres 34/34 (+3), tsc и ESLint чистые, admin-web lint/build без ошибок · query `status`, `days` 1…365 (по умолчанию 30), `limit` 1…100 (по умолчанию 100) через новый `validateQuery`; все `PENDING` независимо от давности идут первыми, решённые — по дате подачи за период; `leaveRequestsFilter.test.ts`. Admin-web: подпись о периоде над таблицей; Flutter маршрут не вызывает. Ревью: code и privacy — только LOW (давние `PENDING` → BE-183). docs: `api_and_interfaces.md`, `endpoint_audit.md`, `file_catalog.md`, `frontend.md`. BE-39, BE-47 и BE-49 пропущены: ждут BE-01, BE-44 и BE-48.
- Зачем: privacy-ревью BE-24a — ответ отдаёт всю историю перемещений несовершеннолетних одним списком, без лимита и фильтра.
- Где: `PostgresBoardingRepository.ts:79-93`, `IBoardingRepository`, оба мока, `boardingRoutes.ts`, клиенты (Flutter/admin-web)
- Готово, когда: по умолчанию — PENDING и заявки за последние N дней, `limit` ≤ 100 (Zod на query); тесты; клиенты работают.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-24a

## BE-82 Пансион: `hasActiveLeave` учитывает даты выезда [x]
- Зачем: `hasActiveLeave` в реестре истинно для любой APPROVED заявки без проверки дат — после возвращения ученик числится в отъезде.
- Где: `PostgresBoardingRepository.ts:111-113`, моки; так же `activeLeave` в `getStudentStatus` (строки 42-49, аудит BE-132)
- Готово, когда: активна только APPROVED заявка, у которой сейчас между выездом и возвратом; тест на Postgres с фиксированным временем.
- Размер: trivial; Риск-флаги: —; Зависит от: —
- 2026-12-20 · тесты 1351/1351 (+16; 273 skipped без БД), набор пансиона на Postgres 37/37 (+3) при TZ=UTC и Europe/Moscow, tsc и ESLint чистые · новый `WeekendLeaveRequest.isActiveAt(now)`; `getBoardingRoster` и `getStudentStatus` принимают `now` (Postgres и мок), воркер комендантского часа и реестр берут одно и то же время. Расхождение: даты в БД — `VARCHAR(50)` в формате клиента, поэтому сравнение в домене, а не в SQL; время без зоны — московское. Ревью — сам по diff (trivial). Форма выезда во Flutter шлёт не выбранные даты → FL-09. docs: `api_and_interfaces.md`, `database.md` (типы дат), `endpoint_audit.md`, `file_catalog.md`.

## BE-83 STAFF: доступ к пансиону по своему Дому/корпусу [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · TEACHER получает 403 на реестр, список заявок на выезд и решение по ним; STAFF, ADMIN и SUPERADMIN видят всех воспитанников. `boardingRoutes.ts`, `boardingStaffAccess.test.ts`.
- Зачем: privacy-ревью BE-24a — любой STAFF (и TEACHER) видит всех воспитанников пансиона. Решение владельца: ограничивать ли STAFF своим Домом/этажом и нужен ли учителям доступ к реестру и заявкам на выезд.
- Где: `boardingRoutes.ts`, репозиторий пансиона, связь сотрудник ↔ Дом (в схеме её нет)
- Готово, когда: по решению владельца.
- Размер: small; Риск-флаги: RBAC, ПДн, migration; Зависит от: BE-24a

## BE-84 Дома: не отдавать клиенту текст внутренней ошибки [x]
- Зачем: security-ревью BE-24d — `catch` в `AwardHousePointsUseCase` кладёт сырой `err.message` в `Result.fail`, контроллер отдаёт его как 400: сбой БД раскрывает детали.
- Где: `application/house/AwardHousePointsUseCase.ts`, `HouseController.awardPoints`
- Готово, когда: сбой репозитория → 500 с общим сообщением, детали только в серверном логе; API-тест.
- Размер: trivial; Риск-флаги: security; Зависит от: —
- 2026-12-20 · тесты 1352/1352 (+1; 273 skipped без БД), tsc и ESLint чистые · сбой репозитория в `POST /houses/award` → 500 через `errorHandlerMiddleware`, причина только в серверном логе; ошибки ввода по-прежнему 400; `houseAwardErrors.test.ts`. Несуществующий `studentId` (нарушение FK) до BE-156 тоже даёт 500. `GET /houses/standings` с той же проблемой — в BE-141. Клиенты не менялись. Ревью: сам (trivial). docs: `api_and_interfaces.md`, `endpoint_audit.md`, `file_catalog.md`. BE-39, BE-47 и BE-49 пропущены: ждут BE-01, BE-44 и BE-48.

## BE-85 Лимит JSON меньше лимита фото профиля [x]
- Зачем: `express.json()` в `main.ts` с лимитом по умолчанию 100kb, а `avatarUrl` допускает 200 000 символов: фото data URL > ~100KB получает 413 до валидации (найдено security-ревью BE-28).
- Где: `main.ts` (`express.json`), `domain/validation/userSchemas.ts` (`MAX_AVATAR_URL_LENGTH`); согласовать с BE-35
- Готово, когда: лимиты согласованы (тело ≥ фото + поля либо фото ≤ лимита тела); API-тест на граничный размер через настоящий `express.json` из `main.ts`.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-35
- 2026-12-20 · тесты 1354/1354 (+273 skipped без БД) · код не менялся: лимит уже поднят до 1 МБ в BE-35 (`JSON_BODY_LIMIT`, `presentation/middleware/jsonBodyParser.ts`, подключён в `main.ts`). Добавлены граничные API-тесты в `requestBodyLimit.test.ts` (+2) через этот же `jsonBodyParser`: фото ровно `MAX_AVATAR_URL_LENGTH` вместе с остальными полями профиля → 200 и сохраняется, на символ больше → 400 от схемы, а не 413. При временном лимите `100kb` оба теста падают с 413. tsc и ESLint чистые. Ревью по чеклисту (trivial). docs: `api_and_interfaces.md` (`avatarUrl`).

## BE-86 `avatarUrl`: только `https:`/`http:`/`data:image/*` [x]
- Зачем: сейчас можно сохранить `javascript:` или URL трекинг-пикселя; чужие клиенты загрузят его из профиля и раскроют IP и время просмотра (security-ревью BE-28, ПДн).
- Где: `domain/validation/userSchemas.ts`, проверить Flutter `profile_screen.dart` и admin-web, как отображают фото
- Готово, когда: схема отклоняет иные схемы URL → 400; `""` и `null` по-прежнему удаляют фото; API-тесты.
- Размер: trivial; Риск-флаги: validation, ПДн; Зависит от: BE-28
- 2026-12-20 · тесты 1374/1374 (+273 skipped без БД) · `updateProfileSchema` принимает в `avatarUrl` только `http(s)`-ссылку или `data:image/*`, остальное → 400; `""` и `null` удаляют фото. API-тесты в `userValidation.test.ts` (+20; 14 падали до правки). tsc и ESLint чистые. Ревью по чеклисту (trivial). Клиенты не менялись: Flutter шлёт ссылку или `""`, admin-web только показывает фото в `<img>`. Трекинг-пиксель по `https` этим не закрыт → BE-184; `data:` во Flutter → FL-10. docs: `api_and_interfaces.md`, `file_catalog.md`.

## BE-87 Формат телефона и telegram в профиле; очистка полей [x]
- Зачем: у `phone` и `telegram` проверяется только длина; `null` для `birthDate`/`phone`/`telegram` даёт 400, а Flutter не может очистить эти поля (пустое поле не отправляется) — ревью BE-28.
- Где: `domain/validation/userSchemas.ts`, `UpdateProfileUseCase.ts`, `flutter/lib/screens/main/edit_profile_screen.dart`
- Готово, когда: решено, как очищать поле (`null` или `""`), формат телефона и telegram проверяется; API-тесты; Flutter шлёт очистку.
- Размер: small; Риск-флаги: validation, ПДн; Зависит от: BE-28
- 2026-12-20 · тесты 1403/1403 (+274 skipped без БД), `PostgresUserRepository` на Postgres 35/35 · сделана только серверная часть, Flutter → FL-11 (фронтенд правит Codex). `updateProfileSchema`: `""` или `null` очищает `birthDate`, `phone`, `telegram` (в БД NULL); телефон — 7–15 цифр и `+ ().-`, telegram — ник, не ссылка. Точка, дефис и `+` в нике разрешены: установленные APK подставляют ник из email (`@ivan.petrov`). Тесты: `userValidation.test.ts` (18 падали до правки), очистка на Postgres. tsc и ESLint чистые. Ревью: code-reviewer и security-reviewer, CRITICAL/HIGH нет. docs: `api_and_interfaces.md`, `file_catalog.md`.

## BE-88 Импорт оценок МЭШ: точное сопоставление ученика [x]
- 2026-12-20 · тесты 1447/1447 (+44; 274 skipped без БД), tsc и ESLint чистые · новый `application/grades/studentNameMatcher.ts`: точное совпадение по классу и «Фамилия Имя»/«Имя Фамилия», в CSV допускается отчество (по окончанию, с учётом порядка слов); тёзки в классе → `errors` без ФИО; ученик без класса не находится никогда → `unmatchedStudents`; ФИО учеников нормализуются один раз. Ревью `code-reviewer` и `privacy-reviewer`: CRITICAL/HIGH нет; исправлен случай «Иван Петрович Кравич» → ученик Петрович Иван. Docs: `api_and_interfaces.md`, `file_catalog.md`. Вне рамок → BE-186.
- Зачем: сопоставление ФИО по подстроке в обе стороны (`lastFirst.includes(name)`) относит оценки не тому ученику при коротком или частичном имени; ученик без класса подходит к любой строке; ФИО нормализуются заново для каждой строки (O(строк × учеников)) — ревью BE-29.
- Где: `application/grades/AdminImportMeshGradesUseCase.ts`
- Готово, когда: совпадение только по полному «Фамилия Имя»/«Имя Фамилия» (допускается отчество в CSV), неоднозначное совпадение → `errors`; нормализованные ФИО считаются один раз; API-тесты.
- Размер: small; Риск-флаги: validation, ПДн; Зависит от: BE-29

## BE-89 Заявки: проверять исполнителя при назначении [x]
- 2026-12-20 · тесты 1460/1460 (+13; 274 skipped без БД), tsc и ESLint чистые · `UpdateRequestStatusUseCase`: новый исполнитель — существующий активный STAFF/ADMIN/SUPERADMIN, иначе 400 «Invalid assignee», заявка не меняется; уже назначенный повторно не проверяется; при сбое БД клиенту уходит «Failed to update request»; `requestAssignee.test.ts`; `api_and_interfaces.md`. Расхождение: логика уже была в use case (`application/request/`, BE-75). Ревью `code-reviewer` и `security-reviewer`: APPROVE, только LOW → BE-187, BE-188.
- Зачем: `PATCH /admin/requests/:id` принимает `assigneeId` любого пользователя, включая STUDENT; несуществующий id даёт невнятный 400 от FK. Логика read-modify-write живёт в контроллере, без use case и Result Pattern — ревью BE-30.
- Где: `AdminController.updateRequest`, новый use case в `application/requests/`
- Готово, когда: исполнитель существует, активен и имеет роль STAFF/ADMIN/SUPERADMIN, иначе 400 «Invalid assignee»; логика в use case; клиенту — фиксированный текст ошибки; API-тесты.
- Размер: small; Риск-флаги: RBAC; Зависит от: BE-30

## BE-90 UUID в `:id` остальных маршрутов админки [x]
- 2026-12-20 · тесты 1482/1482 (+22; 274 skipped без БД), tsc и ESLint чистые · `validateParams` на всех 19 маршрутах `/admin/*` с id (17 новых), схемы — в новом `adminParamsSchemas.ts` (туда же перенесена `userIdParamsSchema`); `adminIdParams.test.ts` берёт маршруты из роутера, новый маршрут без проверки уронит тест; фикстуры пяти старых тестов переведены на UUID; `api_and_interfaces.md`, `file_catalog.md`. BE-39 пропущена: зависит от отложенной BE-01. Ревью `code-reviewer` и `security-reviewer`: APPROVE, только LOW (аудит невалидного id — BE-124); остаток → BE-189.
- Зачем: `PUT/PATCH/DELETE /admin/users/:id`, `/users/:id/reset-password`, `/users/:id/profile`, `/ratings/:id`, `/subjects/:id` и др. передают не-UUID в Postgres (ошибка 22P02 → 500/400) — ревью BE-30.
- Где: `adminRoutes.ts`, `userIdParamsSchema` в `adminUserSchemas.ts`
- Готово, когда: на всех маршрутах с `:id` стоит `validateParams`; API-тест 400 на не-UUID.
- Размер: small; Риск-флаги: validation; Зависит от: BE-30

## BE-91 admin-web: снять исполнителя заявки [x]
- 2026-12-29 · сверка с кодом, без правок · пустой выбор отправляет `null` (`RequestsView.tsx:70`)
- Зачем: пустой выбор исполнителя в `RequestsView.tsx:46` отправляется как `undefined`, поэтому снять назначение нельзя; бэкенд после BE-30 принимает `assigneeId: null`.
- Где: `admin-web/src/pages/RequestsView.tsx`, `App.tsx:590`
- Готово, когда: пустой выбор отправляет `null`, исполнитель снимается; `npm run build` и lint чистые.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-30

## BE-92 Границы числовых полей в схемах админки [x]
- 2026-12-20 · тесты 1510/1510 (+28; 274 skipped без БД), tsc и ESLint чистые · `adminContentSchemas.ts`: `calories`, `weight`, `displayOrder`, `floor` — целые 0…2 147 483 647; `protein`/`carbs`/`fat` 0…999.99; `price` 0…99 999 999.99 (INTEGER, DECIMAL(5,2), DECIMAL(10,2) из миграций 009, 010a); тесты границ в `AdminSchemasLimits.test.ts`; `api_and_interfaces.md`, `file_catalog.md`. Ревью — сам (trivial). BE-39 пропущена (зависит от BE-01), BE-91 — целиком admin-web, его правит Codex.
- Зачем: `calories`, `protein`, `carbs`, `fat`, `weight`, `price`, `displayOrder` блюда и `floor` урока — `z.number()` без границ: отрицательная цена, дробный этаж, огромные числа (переполнение NUMERIC/INTEGER → 500) — ревью BE-31.
- Где: `src/domain/validation/adminContentSchemas.ts`, типы колонок в `009_CreateCanteenMenuTables.sql`, `010a_AlignLegacySchemaForSeeds.sql`
- Готово, когда: `.min(0)`, `.max()` по типу колонки, `.int()` для целых; unit-тест границ.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-31

## BE-93 `.strict()` и пустое тело в схемах изменения админки [x]
- 2026-12-20 · тесты 1518/1518 (+8; 274 skipped без БД), tsc и ESLint чистые · `updateUserSchema` и `updateAnnouncementSchema` — `.strict()` и хотя бы одно поле; сверено: `EditUserModal` и `AnnouncementsView` шлют только поля схем; `adminUpdateStrict.test.ts`; из теста эскалации убрано поле `newPassword` (его теперь отсекает схема до проверки прав); `api_and_interfaces.md`, `file_catalog.md`. `maxLength` в формах admin-web → AW-07 (клиентов правит Codex).
- Зачем: `updateUserSchema` и `updateAnnouncementSchema` молча отбрасывают лишние поля и принимают `{}`; в формах admin-web нет `maxLength` — о лимите пользователь узнаёт только по 400 — ревью BE-31.
- Где: `adminUserSchemas.ts`, `adminContentSchemas.ts`; `admin-web/src` (AnnouncementsView, EditUserModal)
- Готово, когда: сверено, какие поля шлёт admin-web; схемы `.strict()` и требуют хотя бы одно поле; в формах admin-web `maxLength` как в схемах; API-тест 400.
- Размер: small; Риск-флаги: validation; Зависит от: BE-31

## BE-94 Столовая: защита `POST /admin/canteen/copy-week` [x]
- 2026-12-20 · тесты 1524/1524 (+6; 274 skipped без БД), tsc и ESLint чистые · `copyWeekMenuSchema`: существующие даты `YYYY-MM-DD`, обе — понедельники, разные; `AdminCopyWeekMenuUseCase` пропускает приёмы пищи, уже заведённые в целевой неделе, и возвращает `skippedMenusCount`; сбой БД больше не выглядит как успех; `adminCopyWeekMenu.test.ts`; `api_and_interfaces.md`, `file_catalog.md`. Одновременный двойной запрос ещё может создать дубль — закроет UNIQUE в BE-171.
- Зачем: после BE-24c копирование доступно STAFF; сейчас принимаются любые даты (`from == to`, не понедельник), повторный вызов размножает меню — ревью BE-24c.
- Где: `copyWeekMenuSchema` в `src/domain/validation/adminContentSchemas.ts`, `AdminCopyWeekMenuUseCase.ts`
- Готово, когда: `from != to`, обе даты — понедельник; повтор не создаёт дубли (или явный 409); API-тест.
- Размер: small; Риск-флаги: validation; Зависит от: BE-24c

## BE-95 Аудит отказов доступа (403) [x]
- 2026-12-20 · тесты 1529/1529 (+5; 274 skipped без БД), tsc и ESLint чистые · новый `accessDeniedLogger` на `/api`: каждый ответ 403 — строка `[ACCESS_DENIED]` в серверном логе (`userId`, роль, метод, путь до 200 символов; без тела, query и email). Расхождение: не `errorHandlerMiddleware`, а отдельный middleware по `finish` — иначе не видны 403, которые контроллеры отдают сами (чужая сторис и т. п.). В `audit_logs` не пишется, чтобы ученик не мог раздувать таблицу. `AccessDeniedLogger.test.ts`; `api_and_interfaces.md` (заодно исправлен код `FORBIDDEN` → `AUTHZ_ERROR`), `file_catalog.md`.
- Зачем: попытки STAFF/STUDENT зайти в `/admin/*` отсекаются `requireRoles` до аудита и не оставляют следа — ревью BE-24c.
- Где: `errorHandlerMiddleware.ts` (обработка `AuthorizationError`) или `rbacMiddleware.ts`
- Готово, когда: 403 пишется в серверный лог/аудит с userId, ролью, методом и путём (без тела запроса); unit-тест.
- Размер: small; Риск-флаги: ПДн (аудит); Зависит от: —

## FL-03 Flutter: `print` в `announcement_service.dart` → `debugPrint` под `kDebugMode` [x]
- 2026-12-29 · сверка с кодом, без правок · в `services` остался только `debugPrint`
- Зачем: остальной клиент логирует только в debug; здесь `print` идёт и в релизной сборке — ревью BE-32.
- Где: `flutter/lib/services/api/announcement_service.dart:14,18,21` (и соседние сервисы — сверить)
- Готово, когда: в `services/api` нет `print`; `flutter analyze` чистый.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-96 Текст ДЗ в расписании для STAFF [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · STAFF получает уроки без текста ДЗ и `hasHomework` в расписании и профиле. `canViewHomework` в `scheduleAccessPolicy.ts`.
- Зачем: решение владельца — STAFF «ДЗ: нет доступа», но `GET /schedule/*` и профиль отдают `homeworkDescription`/`hasHomework` по урокам (ревью BE-24e). Это не ПДн; нужно решить — принять или скрывать для STAFF.
- Где: `ScheduleController.ts:43-44`, `GetUserProfileUseCase.ts:88-89`
- Готово, когда: решение записано в «Решения владельца»; если скрывать — STAFF получает уроки без полей ДЗ, API-тест.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: BE-24e

## BE-97 Сторис: не отдавать `viewedBy` и `author` всем ролям [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · ответы сторис содержат `viewed`, а `viewedBy` — только свой id; автора нет. TEACHER, ADMIN и SUPERADMIN получают `viewCount`. `application/story/storyView.ts`. Клиенты: AW-14, FL-19.
- Зачем: privacy-ревью BE-34 (HIGH): `GET /api/stories` отдаёт любой вошедшей роли UUID всех просмотревших и автора — ученики видят, кто из одноклассников смотрел сторис. Решение владельца: видит ли TEACHER список просмотревших или только ADMIN/SUPERADMIN (рекомендация — ученику только свой флаг `viewed`, персоналу — счётчик).
- Где: `StoryController.getStories`, `GetStoriesUseCase.ts`, `PostgresStoryRepository.ts:20-34`; Flutter — `api_models.dart:325`, `story_provider.dart:66`
- Готово, когда: ответ — DTO без `viewedBy`/`author`, с `viewed` для `req.user`; API-тест на состав полей по ролям; Flutter читает `viewed` (со старым полем как фолбэк для совместимости).
- Размер: small; Риск-флаги: ПДн, breaking (старые APK); Зависит от: BE-34

## BE-98 Сторис: убрать фолбэк автора `"admin"` [x]
- 2026-12-20 · тесты 1530/1530 (+1; 274 skipped без БД), tsc и ESLint чистые · автор сторис — только `req.user.userId`; фолбэк `"admin"` убран и из `StoryController`, и из `CreateStoryUseCase` (`author` в DTO обязателен). Расхождение: `(req as any)` уже был заменён раньше. Тест: `author` из тела игнорируется. Документация не менялась: контракт API тот же. Такой же фолбэк у объявлений → BE-190.
- Зачем: privacy-ревью BE-34 (MEDIUM): при отсутствии `userId` автором пишется строка `"admin"` вместо UUID; маршрут за `authMiddleware`, фолбэк не нужен и маскирует ошибки. Заодно `(req as any)` → `AuthenticatedRequest`.
- Где: `StoryController.ts:53`
- Готово, когда: автор — только `req.user.userId`; тест, что автор созданной сторис — владелец токена.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-04 Flutter: столовая и аудитории через общий Dio из `ApiConfig` [x]
- Зачем: `canteenServiceProvider` и `roomServiceProvider` создают свой `Dio` с токеном из `tokenProvider`; после BE-34 ответ 401 (отозванная сессия) не вызывает logout и `PASSWORD_CHANGE_REQUIRED` не обрабатывается.
- Где: `flutter/lib/providers/canteen_provider.dart:100-118`, `room_provider.dart:62-80`
- Готово, когда: оба сервиса получают `ApiConfig.createDio()`; `flutter analyze` и `flutter test` чистые.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-34
- 2026-12-23 · Столовая и аудитории получают общий Dio через sessionClientProvider и ApiConfig.sessionClient. При смене токена старый клиент закрывается.

## AW-01 Admin-web: переключатель сервера и CSP `connect-src 'self'` [x]
- Зачем: после BE-41 запросы на другой origin блокирует CSP. Кнопки «Локальный (3000)» и «VPS Сервер (Прод)» в окне входа сохраняют чужой `primakov_api_url` в `localStorage`; если админка открыта с другого origin (nginx, домен), все запросы к API падают, а исправить это из UI нельзя.
- Где: `admin-web/src/components/LoginModal.tsx:72,83`, `admin-web/src/api/client.ts:5`
- Готово, когда: в production-сборке переключатель скрыт (`import.meta.env.DEV`), а сохранённый URL с чужого origin игнорируется (используется `/api`); `npm run build` и `npm run lint` чистые.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-41
- 2026-12-23 · Переключатель удалён. endpoint в app/session.ts берёт адрес из конфигурации сборки, по умолчанию в production используется /api. Сохранённый primakov_api_url игнорируется.

## BE-99 Сторис: только https-ссылки на картинки [x]
- 2026-12-20 · тесты 1547/1547 (+17; 274 skipped без БД), tsc и ESLint чистые · `storyBodySchema` на `POST /stories` и `PUT /stories/:storyId`: `imageUrl` — только https до 2048 символов, `""` и `null` — без картинки (`null` в `PUT` раньше давал 500); админских роутов сторис нет, admin-web ходит в те же. Остальные поля — BE-159. `storyImageUrl.test.ts`; `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: CSP (BE-41) пропускает картинки только по `https:`; сторис с `http://` картинкой показываются битыми.
- Где: схема создания/изменения сторис (`storyRoutes.ts`, админские роуты сторис)
- Готово, когда: `imageUrl` принимает только `https://` (или пустое значение); API-тест на 400 для `http://`.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-41

## BE-100 Нестабильный тест в полном прогоне с `--coverage` [x]
- 2026-12-21 · тесты 1548/1548 (274 skipped без БД) в 5 прогонах `npx jest --coverage` подряд, падений нет · нестабильным был граничный тест `Rating.isOlderThan` (BE-108): тест и сущность брали «сейчас» каждый сам. Время зафиксировано в коммите 57eef0b, бэклог тогда не обновили — отмечено здесь. Остальные `Date.now()` в тестах далеко от границы. docs не меняются: правка только в тестах.
- Зачем: 2026-12-10 при прогоне `npx jest --coverage` один тест упал (1 failed из 1151), повторные прогоны зелёные; какой — не зафиксировано. Под нагрузкой coverage, вероятно, тест упирается в `testTimeout` 15 с.
- Где: `backend/tests` (найти через `npx jest --coverage --json` в нескольких прогонах)
- Готово, когда: найден тест, причина устранена; 5 прогонов подряд с `--coverage` зелёные.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-101 `PostgresUserRepository`: пагинация, повторное удаление, мёртвый маппинг [x]
- 2026-12-21 · тесты 1550/1550 (unit/api; 278 skipped без БД), tsc и lint чистые; новые тесты на Postgres локально не запускались (Docker Engine отвечал 500) — их проверит job backend-db в CI · `findAll` — `ORDER BY created_at DESC, id`; `save` не меняет удалённую учётку (Result.fail), мок так же; из `mapRowToUser` убраны `house`/`is_boarding`/`room_number`/`deleted_at`. Повторный `delete` уже был исправлен в BE-136 (`changeGuarded`), добавлены регрессионные тесты.
- Зачем: ревью BE-43a. `findAll` сортирует только по `created_at DESC` — при одинаковом времени (массовый импорт) строки повторяются или пропадают между страницами; `delete` без `deleted_at IS NULL` — повторное удаление сдвигает срок окончательного удаления и возвращает ok для несуществующего id; `save` при существующем удалённом пользователе молча обновляет удалённую строку; `mapRowToUser` читает `house`, `is_boarding`, `room_number`, `deleted_at`, которых нет ни в одном SELECT.
- Где: `backend/src/infrastructure/database/postgres/PostgresUserRepository.ts`
- Готово, когда: `ORDER BY created_at DESC, id`; повторный `delete` не меняет `deleted_at`; маппинг соответствует SELECT; тесты в `tests/integration/postgres/PostgresUserRepository.test.ts`.
- Размер: small; Риск-флаги: —; Зависит от: BE-43a

## BE-102 Даты DATE в canteen/schedule через `toISOString` [x]
- 2026-12-16 · тесты 253/253 на Postgres · столовая исправлена в BE-43h (`toUtcDay`), расписание — в BE-43c.
- Зачем: в BE-43a `birth_date` сдвигался на день при зоне восточнее UTC из-за `toISOString()`; тот же приём в `PostgresCanteenMenuRepository.ts:42,68,104,143` и `PostgresScheduleRepository.ts:57,192,207` — при TZ процесса восточнее UTC меню и расписание могут уехать на день.
- Где: эти файлы; проверить в рамках BE-43 (schedule, canteen). Schedule исправлен в BE-43c (`toUtcDay`), осталась столовая.
- Готово, когда: дата формируется из локальных компонентов (или передаётся строкой `YYYY-MM-DD`); SQL-тесты проходят при `TZ=Europe/Moscow`.
- Размер: small; Риск-флаги: —; Зависит от: BE-43a

## BE-103 Оценки: фильтр периода совпадает по любой цифре [x]
- 2026-12-21 · тесты 1550/1550 (285 skipped без БД), `PostgresGradeRepository.test.ts` на Postgres 45/45 · `PostgresGradeRepository.findByStudentAndPeriod`: номер триместра 1–3 из фильтра сравнивается как отдельное число (`period ~ '(^|[^0-9])N([^0-9]|$)'`), «Итог» → «Итог»/«Год», иначе `ILIKE` по подстроке с экранированием `\`, `%`, `_`; +7 тестов (`1 триместр 2026`, `%`, `_`, `%%`, `\`, буквальный поиск). tsc и ESLint чистые. Ревью — сам (small, без риск-флагов). docs: `api_and_interfaces.md` (параметр `period` у `/api/grades/my`), `file_catalog.md`. BE-39, BE-47, BE-49 пропущены по зависимостям; BE-91, FL-*, AW-* — клиенты (правит Codex).
- Зачем: найдено в BE-43b. `PostgresGradeRepository.findByStudentAndPeriod` сравнивает период через `ILIKE '%' || $2 || '%'` и «есть цифра 1/2/3 в обеих строках»: `?period=2 триместр` возвращает оценки периода `1 триместр 2026` (цифра 2 в годе), `period=%` — все оценки ученика. Период при импорте МЭШ — свободный текст из CSV, поэтому такие значения возможны.
- Где: `backend/src/infrastructure/database/postgres/PostgresGradeRepository.ts:17-19`
- Готово, когда: номер триместра сравнивается как отдельное число (не цифра внутри года), `%`/`_` экранируются; тесты в `tests/integration/postgres/PostgresGradeRepository.test.ts` на `1 триместр 2026` и `%`.
- Размер: small; Риск-флаги: —; Зависит от: BE-43b

## BE-104 Автосинхронизация ДЗ: время урока по зоне процесса [x]
- 2026-12-21 · тесты 1563/1563 (+13; 285 skipped без БД), tsc и ESLint чистые · новый `shared/utils/moscowTime.ts`; `AutoHomeworkSyncUseCase`: срок = день урока + начало по Europe/Moscow, уроки того же московского дня пропускаются, фолбэк — 18:00 МСК через 7 дней; `memory/MockScheduleRepository` хранит даты как UTC-полночь и ищет по календарному дню, как Postgres; `tests/unit/AutoHomeworkSyncDueDate.test.ts` (TZ UTC, New_York, Vladivostok); `file_catalog.md`. Ревью — сам (small, без риск-флагов). Use case по-прежнему не подключён к роутам (см. ниже, LOW из ревью BE-43c).
- Зачем: ревью BE-43c. `AutoHomeworkSyncUseCase.findNextLessonDueDate` берёт `schedule.date` (UTC-полночь дня) и ставит время урока через локальный `setHours`: при TZ процесса западнее UTC срок ДЗ уходит на день раньше, а при TZ=UTC урок «09:00» становится 09:00 UTC (12:00 МСК). Время уроков — школьное, МСК.
- Где: `backend/src/application/schedule/AutoHomeworkSyncUseCase.ts:101-112`; `MockScheduleRepository` хранит даты как локальную полночь — привести к UTC-полуночи, как в Postgres.
- Готово, когда: срок ДЗ = дата урока + время начала по Europe/Moscow независимо от TZ процесса; unit-тест с фиксированным временем при разных TZ.
- Размер: small; Риск-флаги: —; Зависит от: BE-43c

## BE-105 `requests`: нет CHECK на `type`, `status`, `priority` [x]
- 2026-12-21 · тесты 1563/1563 (288 skipped без БД), на Postgres 316/316; tsc и ESLint чистые · миграция `041_AddRequestEnumChecks.sql`: регистр/пробелы нормализуются, неизвестные значения → `MAINTENANCE` / `COMPLETED` (при `completed_at`) или `PENDING` / `MEDIUM`, затем CHECK `requests_{type,status,priority}_check`; тесты в `MigrationsCleanDatabase.test.ts` (чистая БД, починка данных и повторный запуск, том из `init.sql`); фикстура `DeletedUserPurge.test.ts` (`REPAIR` → `MAINTENANCE`); `docs/database.md` 2.9 и реестр. Ревью: code-reviewer, database-reviewer (MEDIUM про статус закрытых заявок исправлен).
- Зачем: найдено в BE-43e. Миграции 028/029 перевели столбцы из enum в VARCHAR без ограничений — БД примет любое значение. `docs/database.md` (раздел 2.9) всё ещё описывает CHECK, `room_id UUID` и FK на `rooms`, которых нет.
- Где: новая миграция (привести неизвестные значения, затем CHECK), `docs/database.md`
- Готово, когда: БД отклоняет неизвестные значения (тест на Postgres); раздел 2.9 соответствует схеме.
- Размер: small; Риск-флаги: migration; Зависит от: BE-43e

## BE-106 View `active_requests` сортирует приоритет по алфавиту [x]
- 2026-12-21 · тесты 1563/1563 (290 skipped без БД), на Postgres `MigrationsCleanDatabase` 22/22 · новая миграция `042_DropUnusedRequestViews.sql` удаляет view `active_requests` и `service_requests` (без `CASCADE`, данные не трогает): backend их не читает, а `SELECT *`-view мешал менять типы колонок `requests`; тест на чистой БД и на прод-томе из `legacy-init.sql` (+2). tsc чистый. Ревью — сам (trivial). docs: `database.md` (раздел заявок, реестр миграций), `features.md`. BE-39, BE-47, BE-49 пропущены (зависят от BE-01/BE-44/BE-48), BE-91 и FL-03 — клиенты (Codex).
- Зачем: ревью BE-43e. View из миграций 028/029 даёт порядок URGENT, MEDIUM, LOW, HIGH; код backend view не читает.
- Где: новая миграция: пересоздать view с сортировкой по рангу или удалить вместе с `service_requests`
- Готово, когда: view удалён или сортирует по рангу; `MigrationsCleanDatabase.test.ts` зелёный.
- Размер: trivial; Риск-флаги: migration; Зависит от: BE-43e

## BE-107 Уведомления о дедлайнах: сбой чтения журнала даёт повторный пуш [x]
- 2026-12-21 · тесты 1564/1564 (+1; 290 skipped без БД), на Postgres `PostgresDeadlineRepository` 17/17, tsc и ESLint чистые · `hasNotificationBeenSent` возвращает `Result<boolean>` (интерфейс, Postgres, мок): сбой БД → `Result.fail`; `ProcessDeadlineNotificationsUseCase` при сбое логирует id дедлайна и пропускает его до следующего тика, остальные обрабатываются; регрессионный тест в `DeadlinePushNotification.test.ts`. Ревью — сам (trivial). docs: `database.md` (2.14). BE-39, BE-47, BE-49 пропущены (зависимости), BE-91, FL-03, FL-04, AW-01 — клиенты (Codex).
- Зачем: найдено в BE-43f. `PostgresDeadlineNotificationLogRepository.hasNotificationBeenSent` при ошибке БД возвращает `false`, и use case отправляет уведомление ещё раз.
- Где: `PostgresDeadlineNotificationLogRepository.ts`, `IDeadlineNotificationLogRepository`, `ProcessDeadlineNotificationsUseCase.ts`
- Готово, когда: при сбое чтения журнала уведомление не отправляется (повтор на следующем тике); unit-тест.
- Размер: trivial; Риск-флаги: background job; Зависит от: —

## BE-108 Нестабильный тест `Rating.isOlderThan` на границе [x]
- 2026-12-21 · тесты 1548/1548, 5 прогонов с `--coverage` зелёные · `Rating.test.ts`: `jest.useFakeTimers().setSystemTime`, граница проверяется точно (ровно 5 дней → `false`, на 1 мс больше → `true`); коммит 57eef0b, см. BE-100.
- Зачем: найдено в BE-43g — `tests/unit/Rating.test.ts:115` берёт `Date.now()` в тесте, а `isOlderThan` — своё текущее время; прошедшая миллисекунда делает «ровно 5 дней» «старше», полный прогон с `--coverage` упал. Возможно, это тест из BE-100.
- Где: `backend/tests/unit/Rating.test.ts`
- Готово, когда: время зафиксировано (`jest.useFakeTimers().setSystemTime`), тест не зависит от скорости прогона.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-109 Столовая: «меню на сегодня» по московскому времени [x]
- 2026-12-21 · тесты 1568/1568 (+4; 291 skipped без БД), на Postgres `PostgresCanteenMenuRepository` 14/14 (+1), tsc и ESLint чистые · `getTodaysMenu` в Postgres и `memory/MockCanteenMenuRepository` берёт день через `moscowDateKey`; мок сортирует приёмы пищи в `getByDate` как Postgres, демо-меню мока датировано московским «сегодня»; `tests/unit/CanteenTodaysMenuMoscow.test.ts` (22:00 и 20:59 UTC), тест 22:00 UTC на Postgres; `api_and_interfaces.md`, `file_catalog.md`. Ревью — сам (trivial). BE-39, BE-47, BE-49 пропущены (зависимости), BE-91, FL-03, FL-04, AW-01 — клиенты (Codex).
- Зачем: ревью BE-43h. `getTodaysMenu` берёт день по UTC: с 00:00 до 03:00 МСК отдаётся вчерашнее меню.
- Где: `PostgresCanteenMenuRepository.getTodaysMenu`, `MockCanteenMenuRepository` (там же не сортируются приёмы пищи в `getByDate`)
- Готово, когда: «сегодня» считается по Europe/Moscow независимо от TZ процесса; тест с фиксированным временем 22:00 UTC.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-43h

## BE-110 Удаление объявлений не работает на Postgres [x]
- Зачем: найдено в BE-43i. `PostgresAnnouncementRepository` не реализует `delete`, поэтому `DeleteAnnouncementUseCase` всегда возвращает «not supported»; `getAll`/`getById`/`getByCategory` не фильтруют `deleted_at`.
- Где: `PostgresAnnouncementRepository.ts`, `IAnnouncementRepository` (сделать `delete` обязательным), оба мока
- Готово, когда: удаление из админки скрывает объявление из всех чтений; тесты, включая `tests/integration/postgres/PostgresAnnouncementRepository.test.ts`.
- Размер: small; Риск-флаги: —; Зависит от: BE-43i
- 2026-12-21 · тесты 1569/1569 (+293 skipped без БД), на Postgres `PostgresAnnouncementRepository` 8/8 · `PostgresAnnouncementRepository.delete` — мягкое удаление (`deleted_at = NOW()`, повтор и несуществующий id — успех); `getAll`/`getById`/`getByCategory` фильтруют `deleted_at IS NULL` (дашборд берёт `getAll` — тоже без удалённых); `delete` в `IAnnouncementRepository` обязателен, `DeleteAnnouncementUseCase` без ветки «not supported». Моки (`memory`, `mock` реэкспортирует его) уже имели `delete`. Тесты: pg +2 и проверка fail, unit +1. tsc, ESLint чистые. Ревью: `code-reviewer` APPROVE, только MEDIUM/LOW: `save` с id удалённого объявления пойдёт в UPDATE и оставит его скрытым — недостижимо (update сначала делает `getById`). docs: `api_and_interfaces.md`, `file_catalog.md`.

## BE-111 Аудит: порядок при равном времени и расхождение мока [x]
- Зачем: ревью BE-43i. `getRecent` сортирует только по `created_at` — записи могут повторяться или пропадать между страницами; `MockAuditRepository` не фильтрует по датам, а его `count` ограничен `limit`.
- Где: `PostgresAuditRepository.getRecent`, `infrastructure/database/memory/MockAuditRepository.ts`
- Готово, когда: `ORDER BY created_at DESC, id DESC`; мок фильтрует и считает как Postgres; тесты.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-43i
- 2026-12-21 · тесты 1573/1573 (+4; 294 skipped без БД), на Postgres `PostgresAuditRepository` 10/10 (+1), tsc и ESLint чистые · `getRecent`: `ORDER BY a.created_at DESC, a.id DESC`; `MockAuditRepository` — общий фильтр для `getRecent` и `count` (даты включительно, тот же порядок, `limit` 1…200 и `offset` ≥ 0 как в Postgres), `count` без `limit`; id мока возрастающие (`audit-0000000001`…), чтобы при равном времени новая запись шла первой. Тесты: `tests/unit/MockAuditRepository.test.ts`, pg — страницы при равном `created_at`. Ревью — сам (trivial). docs не менялись: порядок и мок в них не описаны, unit-тесты в `file_catalog.md` поштучно не ведутся. BE-39, BE-47, BE-49 пропущены по зависимостям; BE-91, FL-03, FL-04, AW-01 — клиенты (Codex).

## BE-112 Расписание: устаревшее обоснование ограничения групповых маршрутов [x]
- 2026-12-21 · тесты 1573/1573 (294 skipped без БД), tsc чистый · комментарии в `tests/api/schedule.test.ts` и `scheduleRoutes.ts` переписаны по схеме из миграций: расписание хранится по `schedules.group_id` (002, 031), но у строк старой схемы без класса ученика 031 записала в `group_id` id ученика, поэтому групповые маршруты остаются только для TEACHER/STAFF/ADMIN/SUPERADMIN; удалена оборванная строка «Ревью безопасности (H1)». Круг ролей не менялся. Ревью — сам (trivial, только комментарии); docs не менялись — поведение API прежнее. BE-39/BE-47 пропущены (зависят от BE-01/BE-44), BE-91 — admin-web.
- Зачем: ревью BE-46. Комментарий в `tests/api/schedule.test.ts:77-79` называет `init.sql` рабочей схемой и объясняет ограничение групповых маршрутов тем, что строк «класса» нет; после миграций `031` и BE-46 это не так.
- Где: `backend/tests/api/schedule.test.ts`, при необходимости `scheduleRoutes.ts`
- Готово, когда: комментарий соответствует схеме из миграций; если круг ролей на групповых маршрутах надо менять — это решение владельца, отдельной задачей.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-46

## BE-113 Прод-compose: `NODE_ENV` из `.env` не должен включать режим development [x]
- 2026-12-21 · тесты 1581/1581 (+8; 294 skipped без БД), tsc и ESLint чистые · `backend/docker-compose.yml`: `environment: NODE_ENV: production` (перекрывает `env_file`); `validateEnv.ts`: незаданный или пустой `NODE_ENV` требует `ALLOWED_ORIGINS`, как `cors.ts`; тесты в `validateEnv.test.ts`, новый `ComposeNodeEnv.test.ts` (оба compose-файла); `DEPLOYMENT_GUIDE.md`, `file_catalog.md`. Ревью: `security-reviewer` APPROVE, LOW по `staging` → BE-196.
- Зачем: ревью BE-51. `backend/docker-compose.yml` берёт `env_file: .env`, он перекрывает `ENV NODE_ENV=production` из Dockerfile; с `.env`, скопированным из `.env.example`, контейнер разрешит любой `localhost:<порт>`.
- Где: `backend/docker-compose.yml`, `validateEnv.ts` (проверка `ALLOWED_ORIGINS` только при `NODE_ENV === 'production'`)
- Готово, когда: compose задаёт `NODE_ENV: production` явно; `validateEnvironment` трактует незаданный `NODE_ENV` как production; unit-тест.
- Размер: trivial; Риск-флаги: security, deploy; Зависит от: BE-51

## BE-114 `.env.server.example`: `ALLOWED_ORIGINS` со звёздочкой [x]
- 2026-12-22 · тесты 1583/1584 (+3; 294 skipped без БД; единственный сбой — тест столовой, зависящий от времени суток, BE-197), tsc и ESLint чистые · `backend/.env.server.example`: убраны `*` и `localhost`, добавлен `https://primakov.ddns.net:9443` (порт входит в origin); новый `tests/unit/EnvServerExampleCors.test.ts`.
- Зачем: ревью BE-51. Шаблон содержит `http://localhost:3000,*` — с `*` прод-сервер не стартует, `localhost` в проде лишний.
- Где: `backend/.env.server.example`
- Готово, когда: в шаблоне только явные прод-адреса; тест читает шаблон и проверяет, что `assertCorsConfig` принимает значение.
- Размер: trivial; Риск-флаги: security, deploy; Зависит от: BE-51

## BE-115 Дедлайны: сбой БД в `GET` и `POST` не должен выглядеть как успех или ошибка клиента [x]
- 2026-12-22 · тесты 1586/1587 (+3; 294 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `DeadlineController.getDeadlines`/`createDeadline`: сбой репозитория → 500 через `errorHandlerMiddleware`; константы в `DeadlineService.ts`; тесты в `deadline.test.ts`, `api_and_interfaces.md`. Расхождение: `GET` уже отдавал 500 (геттер `Result.value` бросает исключение), теперь проверка явная и в логе понятная причина.
- Зачем: найдено при BE-54. `GET /deadlines` при сбое репозитория отвечает 200 без `data`, `POST /deadlines` — 400.
- Где: `DeadlineController.getDeadlines`, `createDeadline`
- Готово, когда: оба случая дают 500 без текста ошибки БД; API-тесты.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-116 Отзывы: CSI на дашборде учитывает скрытые [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · CSI считается только по `APPROVED`. Если одобренных нет, дашборд по-прежнему показывает 4.88 → BE-250.
- Зачем: ревью BE-55. `AdminGetDashboardStatsUseCase` считает средний балл по всем отзывам, включая `HIDDEN` и `PENDING`; скрытие текста не убирает балл из индекса.
- Где: `application/admin/AdminGetDashboardStatsUseCase.ts`
- Готово, когда: владелец решил, какие статусы входят в CSI; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: решение владельца

## BE-117 Отзывы: мок расходится с Postgres, ошибки модерации всегда 400 [x]
- 2026-12-22 · тесты 1599/1600 (+13; 294 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `MockRatingRepository`: upsert по паре ученик–учитель, проверка версии, ошибка на неизвестный id, свежие первыми, наружу отдаются копии; `AdminController`: модерация и удаление → 404/409/500; константы ошибок в `IRatingRepository.ts`; новый `MockRatingRepository.test.ts`, тесты в `ratingModeration.test.ts`, `api_and_interfaces.md`. Расхождение: не-UUID уже давал 400 (BE-90); добавлен 409 при одновременном изменении.
- Зачем: ревью BE-55. `MockRatingRepository` на неизвестный id в `delete`/`update` отвечает успехом, а `save` дублирует отзыв вместо обновления; сбой БД и не-UUID `:id` в админке дают 400 вместо 500 и `VALIDATION_ERROR`.
- Где: `infrastructure/database/memory/MockRatingRepository.ts`, `AdminController` (модерация и удаление), `adminRoutes.ts`
- Готово, когда: мок ведёт себя как Postgres; сбой БД → 500, неизвестный отзыв → 404, не-UUID → 400; API-тесты.
- Размер: small; Риск-флаги: validation; Зависит от: BE-55

## BE-118 Отзывы: заблокированный учитель и ошибка сохранения [x]
- 2026-12-22 · тесты 1601/1602 (+2; 294 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `RateTeacherUseCase`: учитель с `is_active = false` → 404, сбой сохранения → `RATING_SAVE_FAILED`; `RatingController`: 500 без текста репозитория; тесты в `rating.test.ts`, `api_and_interfaces.md`.
- Зачем: ревью BE-56. Учителя с `is_active = false` можно оценить; сбой сохранения отзыва даёт `400` с текстом ошибки репозитория вместо `500`.
- Где: `application/rating/RateTeacherUseCase.ts`, `presentation/controllers/RatingController.ts`
- Готово, когда: заблокированный учитель → 404; сбой сохранения → 500 без текста репозитория; API-тесты.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-56

## FL-05 Flutter: SUPERADMIN разбирается как STUDENT [x]
- 2026-12-28 · тесты приложения 680/680 (новые падали на старом коде), `flutter analyze` без ошибок и предупреждений · `UserRole.parse` — один разбор для ответа API и кэша; SUPERADMIN получает права ADMIN, неизвестная роль — ученик. На устройстве не проверено.
- Зачем: найдено при FL-01. В `UserRole` только STUDENT, TEACHER, ADMIN (`flutter/lib/models/api_models.dart:141`), неизвестная роль становится STUDENT: суперадмин видит экраны ученика, а проверки `role == 'SUPERADMIN'` никогда не срабатывают. STAFF — в BE-74.
- Где: `api_models.dart` (`UserRole`, разбор роли), `auth_provider.dart`, проверки роли на экранах
- Готово, когда: SUPERADMIN разбирается и из ответа API, и из кэша и получает админские экраны; тесты; `flutter analyze` и `flutter test` зелёные.
- Размер: small; Риск-флаги: RBAC; Зависит от: —

## BE-119 Раннер миграций: второй экземпляр должен дождаться миграций, а не пропускать их [x]
- 2026-12-22 · тесты 1602/1603 (+1; 295 skipped без БД; сбой — BE-197), на Postgres 323/323, tsc и ESLint чистые · `migrationRunner.ts`: при занятой блокировке опрос раз в 1 с до 120 с, затем ошибка и отказ старта; список применённых миграций читается после захвата; тесты в `MigrationRunnerLock.test.ts` и `MigrationsCleanDatabase.test.ts`; `database.md`, `SERVER_UPDATE_GUIDE.md` (как найти держателя блокировки). Ревью: `code-reviewer`, `database-reviewer` APPROVE; обрыв соединения → BE-198.
- Зачем: найдено при BE-60. Если блокировка занята другим процессом, `runMigrations` выходит без ошибки и сервер стартует на непромигрированной схеме.
- Где: `backend/src/infrastructure/database/migrations/migrationRunner.ts`
- Готово, когда: процесс ждёт блокировку с таймаутом (по истечении — отказ старта) и затем применяет недостающие миграции; unit-тест.
- Размер: small; Риск-флаги: migration, deploy; Зависит от: BE-60

## BE-120 Пансион: статус LATE считается по зоне сервера и даёт нарушение [x]
- 2026-12-22 · тесты 1625/1626 (+23; 295 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `curfewClock.ts`: `isLateCheckIn()` — 22:00–06:00 МСК; `BoardingCheckIn.ts`: `isOnCampus()` (PRESENT и LATE), на нём воркер и дашборд; новый `BoardingLateCheckIn.test.ts`, в старых тестах время задано с `+03:00`; `api_and_interfaces.md`, `file_catalog.md`. Ревью: `code-reviewer` APPROVE.
- Зачем: найдено в ревью BE-61. `BoardingCheckInUseCase` ставит LATE по `getHours()` процесса, а не по МСК; воркер считает присутствующим только PRESENT, поэтому отметившийся после 22:00 (LATE) получает нарушение.
- Где: `application/boarding/BoardingCheckInUseCase.ts`, `BoardingCurfewWorker.ts`, `AdminGetDashboardStatsUseCase.ts`
- Готово, когда: LATE считается по Europe/Moscow через `curfewClock.ts`; LATE в реестре не считается отсутствием; unit-тесты с фиксированным временем при разных TZ.
- Размер: small; Риск-флаги: background job; Зависит от: BE-61

## FL-06 Flutter: убрать демо-email из формы входа, удалить мёртвый `login_screen_old.dart` [ ]
- 2026-12-29 · сверка с кодом: поле email пустое. Осталось удалить `login_screen_old.dart` и такой же неиспользуемый `profile_screen_old.dart`, а в `profile_screen.dart:969` — запасной `ivan.petrov@primakov.school`.
- Зачем: найдено при FL-02. В поле email подставляется `ivan.petrov@primakov.school`; `login_screen_old.dart` нигде не импортируется.
- Где: `flutter/lib/screens/auth/login_screen.dart`, `login_screen_old.dart`
- Готово, когда: поле email пустое; старый файл удалён; `flutter analyze` и `flutter test` зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: FL-02

## BE-121 Аудит SLA: не копировать заголовок заявки [x]
- 2026-12-22 · тесты 1625/1626 (295 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `ServiceDeskSLAWorker.ts`: из `details` убран `title`; `ServiceDeskSLA.test.ts`, `SERVER_UPDATE_GUIDE.md`. admin-web поле `title` не читает: журнал показывает `details` как JSON и `entityId`. Старые записи хранят `title` до конца срока аудита.
- Зачем: найдено при BE-63. `SLA_BREACH_DETECTED` сохраняет в `details.title` свободный текст пользователя (может содержать ФИО) на срок хранения аудита.
- Где: `application/request/ServiceDeskSLAWorker.ts`, тест `tests/unit/ServiceDeskSLA.test.ts`
- Готово, когда: в `details` нет `title` (заявка находится по `entityId`); проверено, что admin-web не теряет нужную информацию.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: BE-63

## BE-122 Аудит: очистить тела запросов, записанные до BE-64, у остальных сущностей [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · миграция `048` необратимо убирает `details.body` из старых записей, кроме меню столовой.
- Зачем: найдено в ревью BE-64. Миграция `037` чистит только `RATING`; у `USER`, `GRADE` (CSV с ФИО), `REQUEST`, `ANNOUNCEMENT` и других `details.body` остаётся до конца срока аудита.
- Где: новая миграция: `details - 'body'` для строк, где `details->>'path'` не начинается с `/canteen/`
- Готово, когда: владелец подтвердил необратимое удаление; тест на Postgres.
- Размер: trivial; Риск-флаги: ПДн, migration; Зависит от: BE-64, решение владельца

## BE-123 Аудит: вернуть в запись безопасные поля изменения [x]
- 2026-12-22 · тесты 1635/1636 (+10; 295 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `auditMiddleware.ts`: `details.changes` — значения `role`, `isActive`, `status`, `priority`, которые принимает схема поля, и только на маршрутах, где поле меняется; новый `tests/api/adminAuditTrail.test.ts` на настоящих роутах админки; `database.md`.
- Зачем: после BE-64 по журналу не видно, какую роль или статус выставили.
- Где: `presentation/middleware/auditMiddleware.ts`
- Готово, когда: сохраняются только проверенные по списку значения `role`, `isActive`, `status`, `priority`; свободный текст не проходит; unit-тест.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: BE-64

## BE-124 Аудит: проверять `:id` и поля меню перед записью [x]
- 2026-12-22 · тесты 1648/1649 (+13; 295 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `auditMiddleware.ts`: путь, параметры, сущность и действие берутся из шаблона маршрута, из URL — только UUID (иначе `[invalid]`, несуществующий маршрут — `[unmatched]`); из тела меню — только поля, прошедшие схему; `adminAuditTrail.test.ts`, фикстуры `AuditLogging`/`AuditPayloadPrivacy`, `database.md`, `features.md`. Ревью: `code-reviewer` APPROVE (LOW исправлены), `privacy-reviewer` — ПДн не проходят; обрыв соединения → BE-199.
- Зачем: найдено в ревью BE-64. `path`, `params`, `entity_id` берут `:id` из URL без проверки формата (длиннее 100 символов — запись теряется); тело `/canteen/*` пишется сырым, с лишними полями.
- Где: `presentation/middleware/auditMiddleware.ts`
- Готово, когда: не-UUID в id не попадает в журнал, действие при этом записывается; из тела меню сохраняются только поля схемы; unit-тесты.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-64

## BE-125 `GET /users/directory`: `role` из query не проверяется [x]
- 2026-12-22 · тесты 1658/1659 (+10; 295 skipped без БД; сбой — BE-197), tsc и ESLint чистые · `userSchemas.ts`: `roleSchema` (на ней и схемы админки), `directoryQuerySchema`; `validateQuery` в `userRoutes.ts`; пустая и повторённая роль тоже → 400 (Flutter пустую не шлёт); `user.test.ts`, `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: найдено в ревью BE-65. `UserController.getDirectory` приводит строку из query к `Role` без проверки.
- Где: `presentation/controllers/UserController.ts`, `userRoutes.ts`, схема query в `src/domain/validation/userSchemas.ts`
- Готово, когда: неизвестная роль → 400; API-тест.
- Размер: trivial; Риск-флаги: validation; Зависит от: —

## BE-126 `CLAUDE.md`: устаревшая фраза про ESLint warnings [x]
- 2026-12-22 · тесты не запускались (правка только документации) · раздел «Команды» в `CLAUDE.md` сверен с `backend/eslint.config.js` и `eslint --print-config`: `any`, неиспользуемые переменные (кроме `_`-префикса), `require` и `no-floating-promises` — error; `npx eslint src tests` чистый.
- Зачем: после BE-65 правила снова в error, а раздел «Команды» говорит, что старые нарушения «пока warning».
- Где: `CLAUDE.md` (раздел «Команды» → Backend)
- Готово, когда: описание ESLint сверено с `backend/eslint.config.js`.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-127 Расписание: понятная ошибка для несуществующего учителя [x]
- 2026-12-22 · тесты unit+api 1635/1636 (+5; сбой — BE-197), tsc и ESLint чистые · новый `application/admin/teacherExists.ts`: добавление урока и замена проверяют учителя через `IUserRepository` до записи; не существует или удалён → 400 `Teacher not found`, сбой чтения → `Failed to check teacher`; `scheduleUnknownTeacher.test.ts`, `api_and_interfaces.md`. Роль и активность учителя — BE-170.
- Зачем: после `038` добавление урока и замена с неизвестным `teacherId` отвечают общим «Failed to save schedule» (ревью БД BE-69).
- Где: `AddLessonToScheduleUseCase`, `SubstituteTeacherUseCase`
- Готово, когда: use case проверяет учителя и возвращает понятную ошибку; API-тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-69

## BE-128 Убрать дублирующие частичные индексы старой схемы [x]
- 2026-12-22 · миграции на Postgres 24/24 (+1), tsc и ESLint чистые · миграция `043_DropLegacyAuthorIndexes.sql`: `DROP INDEX IF EXISTS` для `idx_stories_author` и `idx_announcements_author`; запросов с условием по `author_id` в репозиториях нет, ключам на `users` служат индексы `_fk` из `039`; `MigrationsCleanDatabase.test.ts`, `database.md`.
- Зачем: на прод-томе из `init.sql` частичные `idx_stories_author` и `idx_announcements_author` остаются рядом с индексами `_fk` из `039` — лишняя нагрузка на запись (ревью БД BE-70).
- Где: новая миграция `DROP INDEX IF EXISTS`
- Готово, когда: сверено, что запросы на них не опираются; тест на старой схеме в `MigrationsCleanDatabase.test.ts`.
- Размер: trivial; Риск-флаги: migration; Зависит от: BE-70

## BE-129 STAFF: обработка пансиона в клиентах [ ]
- Зачем: найдено при BE-74 — сервер пускает STAFF к реестру и заявкам на выезд (BE-24a), но в Flutter экран пансиона только ученический (скрыт для STAFF), а в admin-web STAFF не входит.
- Где: admin-web (после BE-76) или экран сотрудника во Flutter
- Готово, когда: STAFF видит реестр и решает заявки на выезд в одном из клиентов.
- Размер: small; Риск-флаги: RBAC, ПДн; Зависит от: BE-74, BE-76

## FL-07 Flutter: счётчик уведомлений учитывает скрытые от STAFF дедлайны [ ]
- 2026-12-29 · сверка с кодом: список и счётчик приходят с сервера (FL-23), но дедлайны экран по-прежнему скрывает только у себя (`notification_center_screen.dart:56`), в счётчик они входят.
- Зачем: ревью BE-74 — мок-уведомления `DEADLINE_ALERT` скрыты в центре уведомлений, но входят в бейдж колокольчика.
- Где: `providers/notification_provider.dart`, `widgets/notification_bell_icon.dart`
- Готово, когда: бейдж считает только видимые уведомления; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## AW-02 Admin-web: выбор исполнителя заявки всегда даёт 400 [x]
- 2026-12-28 · сделано вместе с BE-272 · сотрудники берутся из `GET /admin/users` по ролям, все страницы; «Не назначен» снимает исполнителя
- Зачем: найдено при ревью BE-75 — список исполнителей в `RequestsView.tsx` захардкожен с id вида `staff-it-1`, а `PATCH /admin/requests/:id` принимает только UUID.
- Где: `admin-web/src/pages/RequestsView.tsx` (`staffMembers`)
- Готово, когда: исполнители берутся из API пользователей (STAFF/ADMIN); назначение сохраняется; `build` и `lint` проходят.
- Размер: small; Риск-флаги: ПДн; Зависит от: —

## BE-130 Заявки: одновременная запись возвращает старый статус [x]
- 2026-12-22 · тесты unit+api 1642/1643 (сбой — BE-197), на Postgres 329/329, tsc и ESLint чистые · `IRequestRepository.update(request, expectedStatus)` пишет, только если статус в БД не изменился, иначе `REQUEST_CONFLICT` → 409 на обоих маршрутах; поля SLA пишет только новый `updateSla` и только у незакрытой заявки; `ServiceDeskSLAWorker` при ошибке записи пишет в лог и не создаёт аудит (часть BE-158). Ревью: `code-reviewer` APPROVE; потеря параллельных правок без смены статуса → BE-200. docs: `api_and_interfaces.md`, `database.md`.
- Зачем: найдено при BE-75 — проверка перехода и `update` не атомарны, а `ServiceDeskSLAWorker` пишет всю строку из ранее прочитанной копии и может вернуть закрытую заявку в работу в обход правил.
- Где: `ServiceDeskSLAWorker.ts`, `UpdateRequestStatusUseCase.ts`, `PostgresRequestRepository.update`
- Готово, когда: воркер обновляет только поля SLA; смена статуса не проходит, если статус успели изменить; тесты (в т.ч. на Postgres).
- Размер: small; Риск-флаги: —; Зависит от: BE-75

## BE-131 Заявки: заметка перезаписывается целиком [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · таблица `request_comments` (миграция `050`), `GET /api/requests/:id/comments`; комментарий пишется одним запросом с изменением заявки, прежние `notes` перенесены без автора. `notes` в ответе — последний комментарий. Имя автора видят только обработчики. Клиенты: AW-16, FL-22.
- Зачем: найдено при BE-24b — `notes` из создания заявки и прежние комментарии исполнителей теряются при следующей записи.
- Где: `UpdateRequestStatusUseCase.ts`, клиенты
- Готово, когда: по решению владельца — история комментариев или дописывание; тесты.
- Размер: small; Риск-флаги: ПДн, migration; Зависит от: BE-75

## AW-03 Admin-web: при выходе сбрасывать все данные сессии [x]
- Зачем: ревью BE-76 — `handleLogout` сбрасывает только токен, пользователя и заявки; пользователи, аудит, пансион и отзывы остаются в памяти вкладки для следующего вошедшего.
- Где: `admin-web/src/App.tsx` (`handleLogout`), обработка 401 в `api/client.ts`
- Готово, когда: после выхода состояние панели пустое (перезагрузка или `key` на сессию); `build`, `lint`, `npm test` проходят.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: —
- 2026-12-23 · Выход и ответ 401 вызывают endSession. App меняет ключ Workspace, сбрасывая данные разделов. Отзыв серверной сессии отслеживается в AW-19.

## AW-04 Admin-web: меню столовой для STAFF [ ]
- Зачем: сервер пускает STAFF к `/api/admin/canteen/*` (BE-24c), а панель после BE-76 показывает ему только заявки.
- Где: `admin-web/src/access.ts`, `App.tsx`, `Sidebar.tsx`, `CanteenView.tsx`
- Готово, когда: STAFF открывает и редактирует меню в панели; тест в `tests/access.test.ts`; остальные разделы скрыты.
- Размер: small; Риск-флаги: RBAC; Зависит от: BE-76

## BE-138 Лимит входа: раздельные счётчики и ограничение по учётке [x]
- 2026-12-22 · тесты unit+api 1652/1653 (+10; сбой — BE-197), tsc и ESLint чистые · `rateLimiter.ts`: вместо общего `authRateLimiter` отдельные счётчики только неудачных попыток — вход 60/5 мин на IP, на email 10/15 мин с одного IP и 50/15 мин со всех, смена пароля 10/15 мин на пользователя; `/register` — только общий лимит. Ревью: `code-reviewer`, `security-reviewer` — без CRITICAL/HIGH; оба MEDIUM (одновременный вход класса, блокировка чужой учётки с одного адреса) исправлены через Red → Green; сбой БД при входе → BE-201. `authRateLimit.test.ts`; docs: `api_and_interfaces.md`, `architecture.md`, `file_catalog.md`, `llm_context.xml`.
- Зачем: MEDIUM. `/login`, `/register`, `/me/password` делят 20 запросов на IP, успешные тоже считаются: за школьным NAT вход блокируется всем; подбор одной учётки с разных IP не ограничен.
- Где: `rateLimiter.ts`, `authRoutes.ts`, `userRoutes.ts`
- Готово, когда: отдельные лимитеры входа и смены пароля, `skipSuccessfulRequests`, лимит неудач по email; API-тесты.
- Размер: small; Риск-флаги: auth, security; Зависит от: BE-133

## BE-139 Изменение пользователя не перезаписывает всю строку [x]
- 2026-12-22 · тесты unit+api 1685/1686 (сбой — BE-197), Postgres 333/333, tsc и ESLint чистые · `IUserRepository.update(id, changes, expectedRole?)` вместо `setRole`: один `UPDATE` только переданных столбцов неудалённой учётки под `FOR UPDATE`; `UpdateProfileUseCase` и `AdminUpdateUserUseCase` больше не вызывают `save()`; роль цели сменилась → 409 `USER_ROLE_CHANGED`; прежний `isActive` из формы не снимает параллельную блокировку. Расхождение: роль и пароль `save()` не писал и раньше (BE-136), откатывались email, класс и контакты. Транзакционная часть BE-180 сделана здесь же. Ревью: `code-reviewer`, `security-reviewer` — без замечаний. `userPartialUpdate.test.ts`, `PostgresUserRepository.test.ts`; docs: `api_and_interfaces.md`, `verification_c1_c2.md`.
- Зачем: MEDIUM. `PUT /users/me` и `PUT /admin/users/:id` делают read → `save()` всей строки: параллельная смена роли, email или класса откатывается (понижённый ADMIN может вернуть роль).
- Где: `PostgresUserRepository.save`, `UpdateProfileUseCase`, `AdminUpdateUserUseCase`, оба мока
- Готово, когда: пишутся только изменяемые столбцы с `deleted_at IS NULL`; админское изменение по устаревшей роли → 409; тесты на Postgres.
- Размер: small; Риск-флаги: RBAC; Зависит от: —

## BE-140 Ошибки БД: users → 500 без текста [x]
- 2026-12-22 · тесты unit+api 1701/1702 (+16; сбой — BE-197), Postgres 333/333, tsc и ESLint чистые · `storageFailure()`/`STORAGE_FAILURE` (причина — в лог) и `respondWithError()`: все маршруты `UserController` отвечают на сбой хранилища 500 `INTERNAL_ERROR`, «не найдено» — 404, ошибки ввода — 400; профиль в админке — так же. `PostgresUserRepository.findById` для не-UUID — «не найдено» без запроса к БД (`isUuid.ts`), иначе опечатка в адресе давала бы 500. Ревью: `security-reviewer` — одна LOW (NUL-байт в query → BE-145). `userStorageErrors.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: MEDIUM. Сбой даёт 404/400 на `/me`, профиле, `/teachers`, `/directory`, смене пароля; `GetUserProfileUseCase` и `SearchUsersDirectoryUseCase` отдают `error.message` (может содержать чужой email).
- Где: `UserController.ts`, `application/user/**`
- Готово, когда: сбой репозитория → 500 `INTERNAL_ERROR` без текста; «не найдено» остаётся 404; API-тесты с падающим моком.
- Размер: small; Риск-флаги: security, ПДн; Зависит от: —

## BE-141 Ошибки БД: пансион, Дома, заявки → 500 без текста [x]
- 2026-12-22 · тесты unit+api 1721/1722 (+20; сбой — BE-197), Postgres 333/333, tsc и ESLint чистые · пансион, Дома и заявки: сбой репозитория → `storageFailure()` → 500 без текста. `asyncHandler()` на маршрутах: исключение репозитория заявок раньше оставляло запрос без ответа и давало `unhandledRejection`. `PATCH /admin/requests/:id` на сбой тоже отвечает 500 (общий use case). `PostgresRequestRepository.getById` для не-UUID — «не найдено» (404). Ревью: `code-reviewer` (общее для BE-141…143) — по задаче без замечаний. `campusStorageErrors.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: MEDIUM. `BoardingCheckInUseCase`, `GetStudentBoardingStatusUseCase`, `CreateWeekendLeaveRequestUseCase`, `UpdateLeaveRequestStatusUseCase`, `GetHouseCupStandingsUseCase` отдают текст ошибки pg с 400; `RequestController` отвечает на сбой 400. Кроме BE-80 и BE-84.
- Где: перечисленные use cases, `RequestController.ts`
- Готово, когда: сбой репозитория → 500 без текста; API-тесты по маршрутам.
- Размер: small; Риск-флаги: security; Зависит от: —

## BE-142 Ошибки БД: расписание и оценки → 500 без текста [x]
- 2026-12-22 · тесты unit+api 1775/1776 (+17; вместе с BE-143; сбой — BE-197), Postgres 333/333, tsc и ESLint чистые · расписание, `GET /grades/my` и импорт МЭШ (оба маршрута): сбой хранилища → 500 без текста; сбой при проверке доступа ученика к расписанию — 500, а не 403 (`canViewUser` возвращает `Result<boolean>`). Чтобы ошибка ввода не стала 500: неверная дата в `/schedule/*` и `period` не строкой → 400. Ревью: `code-reviewer` — MEDIUM (`?period=1&period=2`) исправлено через Red → Green. `studyStorageErrors.test.ts`; docs: `api_and_interfaces.md`.
- Зачем: MEDIUM. `GET /grades/my` отдаёт сырой текст ошибки pg; `GET /schedule/*` на сбой отвечает 400.
- Где: `GetStudentGradesUseCase.ts`, `GradeController.ts`, `ScheduleController.ts`
- Готово, когда: сбой репозитория → 500 без текста; API-тесты.
- Размер: trivial; Риск-флаги: security; Зависит от: —

## BE-143 Ошибки БД: объявления, столовая, аудитории, сторис, отзывы → 500 [x]
- 2026-12-22 · тесты unit+api 1775/1776 (+37; сбой — BE-197), Postgres 333/333, tsc и ESLint чистые · объявления, столовая, аудитории, сторис (включая создание, правку и удаление) и отзывы: сбой хранилища → 500 без текста; маршруты столовой и аудиторий обёрнуты в `asyncHandler()`, исключение больше не роняет процесс. Не-UUID в сторис и `?teacherId=` — «не найдено» и пустой список; этаж вне INTEGER → 400. Ревью: `code-reviewer` — LOW (`expiresInDays: 1e12`) → BE-159. `contentStorageErrors.test.ts`; docs: `api_and_interfaces.md`.
- Зачем: MEDIUM. Все GET на сбой отвечают 400; в контроллерах столовой и аудиторий нет `try/catch` — исключение станет фатальным `unhandledRejection`.
- Где: `AnnouncementController`, `CanteenController`, `RoomController`, `StoryController`, `RatingController`
- Готово, когда: сбой → 500 без текста, исключение уходит в `next`, процесс жив; API-тесты.
- Размер: small; Риск-флаги: security; Зависит от: —

## BE-144 Ошибки БД: админка — без текста pg и без «пустых списков» [x]
- 2026-12-22 · тесты unit+api 1895/1896 (+120; сбой — BE-197), Postgres 336/336, tsc и ESLint чистые · все маршруты `/admin/*`: сбой хранилища → 500 без текста (`storageFailure()`/`repositoryFailure()`), в том числе сводка, списки заявок и отзывов, общий счётчик аудита. `findById`/`findByName` расписаний и предметов при сбое бросают исключение вместо «не найдено»; урок и замена не проходят, если не удалось прочитать расписания для проверки пересечений. Занятый email и имя предмета → 409 (UNIQUE ловится и при гонке), назначение на несуществующие предмет или учителя → 404. Чтобы ошибка ввода не стала 500: дата расписания и меню — существующая `YYYY-MM-DD`, `id` меню — UUID. `adminStorageErrors.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- После BE-140…142 уже готово: `GET /admin/users/:id/profile`, `PATCH /admin/requests/:id`, `POST /admin/grades/import`. Для остальных — `storageFailure()` и `respondWithError()`.
- Зачем: MEDIUM. Клиенту уходят «violates foreign key constraint», «invalid input syntax» (subjects, audit-logs, dashboard, roster, меню); `GET /admin/requests` и `/ratings` при сбое отдают 200 `[]`, профиль — 404.
- Где: `AdminController.ts`, `PostgresSubjectRepository`, `PostgresAuditRepository`, `application/admin/**`
- Готово, когда: сбой → 500 без текста; нарушение уникальности → 409; API-тесты.
- Размер: small; Риск-флаги: security; Зависит от: —

## BE-145 Проверка params и query на пользовательских GET [x]
- 2026-12-22 · тесты unit+api 1954/1955 (+59; сбой — BE-197), Postgres 336/336, tsc и ESLint чистые · даты в `/schedule/*`, `/canteen/menu/*`, `/admin/canteen/menu/:date` и `?date=` профиля (в том числе в админке) — строгая существующая `YYYY-MM-DD`; id в `/users/:id/profile`, `/schedule/user/:userId/:date`, `/requests/:id/status` — UUID; этаж — целое: иначе 400 `VALIDATION_ERROR` до обращения к БД. NUL-байт и битая кодировка в адресе → 400 `INVALID_URL`. Пустой `?date=` из админки работает как раньше. `readParamsValidation.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- После BE-140…143 уже готово: не-UUID даёт 404, а не ошибку БД; не разбираемая дата в `/schedule/*` и этаж вне INTEGER → 400. Осталось: строгая `YYYY-MM-DD` (в том числе `2026-02-30`, `1` и год `0000`), `1abc` в этаже, 400 на не-UUID, `profile?date=abc`.
- Дополнение (ревью BE-140): NUL-байт (`%00`) в query и params доходит до Postgres и даёт 500 — отклонять с 400 (тело уже чистит `sanitizationMiddleware`).
- Зачем: MEDIUM. `/schedule/*` принимает `2026-13-45` и `1`; `/canteen/menu/2026-02-30` отдаёт 2 марта; `/rooms/.../floor/1abc` ищет этаж 1; `profile?date=abc` молча пуст; не-UUID в `/users/:id`, `/requests/:id/status` доходит до БД.
- Где: `ScheduleController`, `CanteenController`, `RoomController`, `userRoutes.ts`, `requestRoutes.ts`
- Готово, когда: дата — строгая `YYYY-MM-DD`, id — UUID, этаж — целое в диапазоне; иначе 400; API-тесты.
- Размер: small; Риск-флаги: validation; Зависит от: —

## BE-146 Проверка query в `GET /admin/users` и `/audit-logs` [x]
- 2026-12-22 · тесты unit+api 1987/1988 (+33; сбой — BE-197), Postgres 336/336, tsc и ESLint чистые · query `GET /admin/users` и `/admin/audit-logs` проверяется Zod-схемами: целые `page`/`limit`/`offset`, роль, `isActive` только `true`/`false`, UUID, длина строк; иначе 400. Расхождение: предел `limit` для пользователей — 500, а не 100: admin-web (`App.tsx:318`) одним запросом берёт 500 учёток для имён в расписании и отзывах, 400 оставил бы эти экраны пустыми. Снижение до 100 — после AW-09. `adminListQuery.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: LOW. `limit=100000` отдаёт всю базу ПДн; `role=FOO`, `userId=abc` дают ошибку БД; `isActive=yes` становится `false`.
- Где: `AdminController.ts`, `adminRoutes.ts`
- Готово, когда: Zod-схема query (`limit` ≤ 100, enum роли, UUID, длина `search`); 400 иначе.
- Размер: trivial; Риск-флаги: validation, ПДн; Зависит от: —

## BE-147 Админка: `birthDate`, `phone`, `telegram` вне схемы изменения пользователя [x]
- 2026-12-20 · сделана в BE-77: без этих полей в схеме админка перестала бы их сохранять. Дата `YYYY-MM-DD` не раньше 1900 года, телефон ≤ 50, telegram ≤ 100, `null` очищает; формат самого телефона и telegram не проверяется (см. BE-87).
- Зачем: MEDIUM. `updateUserSchema` их не описывает, контроллер берёт из сырого `req.body`: `"abc"` в дате и число или объект в телефоне уходят в БД без проверки.
- Где: `adminUserSchemas.ts`, `AdminController.ts`; admin-web `EditUserModal.tsx`
- Готово, когда: поля в схеме с форматом и длиной по колонкам; 400 на неверные; API-тесты.
- Размер: trivial; Риск-флаги: validation, ПДн; Зависит от: —

## BE-148 Повторный импорт МЭШ удваивает оценки [x]
- 2026-12-22 · тесты unit+api 1992/1993 (+5; сбой — BE-197), Postgres 337/337, tsc и ESLint чистые · id оценки — хеш её содержания, повторный и параллельный импорт дают `ON CONFLICT DO NOTHING`; одинаковые оценки одной строки («5 5») сохраняются, обновлённая ведомость добавляет только новые. Ответ: + `skippedGradesCount`. Расхождение: миграция не нужна — уникальность держит первичный ключ, а уникальный индекс по содержанию запретил бы законные «5 5». `GradeImportRepeat.test.ts`, `PostgresGradeRepository.test.ts`.
- Зачем: MEDIUM. Каждой оценке новый UUID, `ON CONFLICT (id)` не срабатывает: двойной клик или повтор по таймауту меняет средний балл.
- Где: `AdminImportMeshGradesUseCase.ts`, `PostgresGradeRepository`, миграция
- Готово, когда: повторный и параллельный импорт того же CSV не меняют число оценок; тест на Postgres.
- Размер: small; Риск-флаги: migration; Зависит от: —

## BE-149 Второй маршрут импорта оценок без аудита [x]
- 2026-12-22 · тесты unit+api 1938/1939 (−54: прогоны по второму маршруту удалены вместе с ним; сбой — BE-197), Postgres 337/337, tsc и ESLint чистые · `POST /api/grades/admin/import` удалён (404), импорт — только через `/api/admin/grades/import` с аудитом. Расхождение: отдельного `writeRateLimiter` нет и на оставшемся маршруте, действует только общий лимит. Docs: `api_and_interfaces.md`, `endpoint_audit.md`, `file_catalog.md`.
- Зачем: MEDIUM. `POST /grades/admin/import` дублирует `/admin/grades/import`, но без аудита и `writeRateLimiter`; admin-web его не вызывает.
- Где: `gradeRoutes.ts`
- Готово, когда: дубль удалён (или аудируется); тест; `api_and_interfaces.md` обновлён.
- Размер: trivial; Риск-флаги: security; Зависит от: —

## BE-150 Дедлайны: срок без часового пояса и без границ [x]
- 2026-12-22 · тесты unit+api 1941/1942 (+21; сбой — BE-197), Postgres 337/337, tsc и ESLint чистые · `dueDate` разбирает новый `parseSchoolMoment`: строгий ISO, без смещения — МСК, несуществующая дата — 400; границы — год назад … пять лет вперёд. `deadlineDueDate.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`. Клиентская часть (UTC при отправке, `toLocal()` при показе) → FL-12.
- Зачем: MEDIUM. Flutter шлёт локальное время без смещения, сервер в UTC читает его со сдвигом +3 ч, напоминания опаздывают. Принимаются `"1"` и даты вне диапазона БД.
- Где: `deadlineSchemas.ts`, `flutter/lib/services/api/deadline_service.dart`
- Готово, когда: Flutter шлёт UTC; сервер читает строку без смещения как МСК (старые APK); разумный диапазон дат; тесты.
- Размер: small; Риск-флаги: validation, контракт APK; Зависит от: —

## BE-151 Дедлайны: повторный `complete` отменяет выполнение [x]
- 2026-12-22 · тесты unit+api 1949/1950 (+8; сбой — BE-197), Postgres 338/338 (+1), tsc и ESLint чистые · Flutter отменой пользуется (вкладка выполненных), поэтому `PATCH /deadlines/:id/complete` принимает необязательный `{status: COMPLETED | PENDING}`: повтор не меняет ни статус, ни `completedAt`; без тела — прежнее переключение для старых APK. `update` без подходящей строки → 404. Docs: `api_and_interfaces.md`, `file_catalog.md`. Клиент → FL-13.
- Зачем: MEDIUM. `PATCH /deadlines/:id/complete` — переключатель: ретрай или двойной тап возвращает PENDING; `rowCount` не проверяется.
- Где: `DeadlineService.toggleComplete`, `PostgresDeadlineRepository.update`, Flutter
- Готово, когда: сверено, пользуется ли клиент отменой; целевой статус задаётся явно (старые APK не ломаются); повтор не меняет результат; тесты.
- Размер: small; Риск-флаги: контракт APK; Зависит от: —

## BE-152 `POST /deadlines/check-alerts`: `referenceTime`, ПДн в ответе, двойная отправка [x]
- 2026-12-22 · тесты unit+api 1955/1956 (+6; сбой — BE-197), Postgres 340/340 (+2), tsc и ESLint чистые · порог занимается в `deadline_notifications` до отправки (`markNotificationSent` возвращает, записал ли именно этот вызов), неудачная отправка его освобождает; из параллельных запусков шлёт один. Тело `check-alerts` пустое (`referenceTime` → 400), в ответе только `checkedCount` и `sentCount`, сбой → 500. admin-web читает только счётчики. Docs: `api_and_interfaces.md`.
- Зачем: MEDIUM. Будущий `referenceTime` помечает пороги отправленными, настоящие напоминания не придут; ответ содержит названия личных дедлайнов и при сбое текст БД; ручной запуск параллельно с воркером шлёт пуш дважды.
- Где: `DeadlineController.checkAlerts`, `ProcessDeadlineNotificationsUseCase.ts`
- Готово, когда: `referenceTime` не принимается; в ответе только счётчики; сбой → 500; два параллельных запуска — один `send`; тесты.
- Размер: small; Риск-флаги: background job, ПДн; Зависит от: —

## BE-153 Автосинхронизация ДЗ в дедлайны не подключена [x]
- 2026-12-23 · тесты 3560/3560 с Postgres, tsc и ESLint чистые · урок с ДЗ, созданный администратором, создаёт дедлайн каждому ученику класса: срок — начало следующего урока предмета или 18:00 через неделю (миграция `054`, `syncLessonHomework`). Удаление урока убирает незавершённые дедлайны, выполненные и ручные не меняются; сбой синхронизации урок не отменяет. Правки ДЗ в API нет → BE-256.
- Зачем: LOW. `AutoHomeworkSyncUseCase` используется только тестом, а `features.md` пишет «Готово». При подключении: дубли при сбое чтения и при правке текста, `getAll()` на каждый вызов.
- Где: `application/schedule/AutoHomeworkSyncUseCase.ts`, `docs/features.md`
- Готово, когда: владелец решил: подключить (с исправлениями и BE-104) или отметить как неподключённую.
- Размер: small; Риск-флаги: —; Зависит от: решение владельца

## BE-154 Заявки на выезд: проверка дат и пересечений [x]
- 2026-12-22 · тесты unit+api 1972/1973 (+17; сбой — BE-197), Postgres 344/344 (+4), tsc и ESLint чистые · даты — строгий ISO (`parseSchoolMoment`), возвращение позже выезда; выезд раньше сегодняшнего дня по МСК → 400; пересечение с `PENDING`/`APPROVED` ученика → 409, в том числе параллельно (блокировка строки ученика в `createLeaveRequest`). Миграция не нужна: даты остаются строками, пересечение считает домен. Форма Flutter шлёт +2 и +4 дня без смещения — проходит (проверено по коду, приложение не запускалось). `leaveRequestDates.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: MEDIUM. Принимаются даты в прошлом и не-ISO строки (хранятся в VARCHAR как есть); повторные POST создают пересекающиеся PENDING.
- Где: `boardingSchemas.ts`, `CreateWeekendLeaveRequestUseCase.ts`
- Готово, когда: только ISO, выезд не раньше сегодня по МСК, пересечение → 409 (в т.ч. параллельно); Flutter проверен; API-тесты.
- Размер: small; Риск-флаги: validation, контракт APK; Зависит от: —

## BE-155 Рейтинг Домов отдаёт ученикам `studentId` и `awardedBy` [x]
- 2026-12-22 · тесты unit+api 1975/1976 (+3; сбой — BE-197), Postgres 344/344, tsc и ESLint чистые · лента `recentTransactions` — белый список `id`, `house`, `points`, `category`, `reason`, `createdAt` для всех ролей; ни Flutter, ни admin-web `studentId`/`awardedBy` не показывают, Flutter без них разбирает ответ (`?? ''`, проверено по коду). Ответ `POST /houses/award` начислившему не менялся. Docs: `api_and_interfaces.md` (заодно исправлено: записей 20, а не 10).
- Зачем: MEDIUM. `GET /houses/standings` возвращает любой роли id других людей в `recentTransactions`; Flutter показывает только `reason`.
- Где: `HouseController.getStandings`, `HousePointTransaction.toJSON`
- Готово, когда: DTO без `studentId`/`awardedBy`; Flutter разбирает ответ; API-тест состава полей.
- Размер: small; Риск-флаги: ПДн, контракт APK; Зависит от: —

## BE-156 Начисление баллов: проверка ученика и повторной отправки [x]
- 2026-12-22 · тесты unit+api 1986/1987 (+11; сбой — BE-208), Postgres 347/347 (+3), tsc и ESLint чистые · `addPoints` в одной транзакции проверяет ученика (активный STUDENT этого Дома, иначе 400) и повтор (то же начисление того же человека за 60 с → 409, в том числе параллельно — блокировка строки начислившего) и возвращает исход. Клиенты `studentId` не выбирают; admin-web показывает 409 как ошибку, Flutter при любой ошибке молчит → FL-14 (проверено по коду). `houseAwardChecks.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: MEDIUM. `studentId` может быть учителем или учеником другого Дома; несуществующий даёт 500 (нарушение FK, без текста БД после BE-84); двойной клик начисляет дважды.
- Где: `AwardHousePointsUseCase.ts`, `main.ts`
- Готово, когда: ученик — активный STUDENT этого Дома, иначе 400; одинаковое начисление подряд не дублируется; API-тесты.
- Размер: small; Риск-флаги: validation; Зависит от: —

## BE-157 Списки заявок без лимита [x]
- 2026-12-22 · тесты unit+api 2008/2009 (+22; сбой — BE-208), Postgres 348/348 (+1), tsc и ESLint чистые · `GET /requests` и `/requests/type/:type` принимают `limit` (1…100, по умолчанию 100) и `offset`, неверные → 400; порядок однозначный (`id` при равных датах). Ответ — прежний массив, Flutter параметров не шлёт и видит 100 последних своих заявок; `/requests/type` клиенты не вызывают (проверено по коду). `/assigned` и `/admin/requests` → BE-209. `requestListLimits.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: LOW. `GET /requests` и `/requests/type/:type` отдают всю историю с описаниями и заметками.
- Где: `requestRoutes.ts`, `PostgresRequestRepository`, клиенты
- Готово, когда: `limit` ≤ 100 и `offset` в query; клиенты работают; API-тест.
- Размер: small; Риск-флаги: ПДн, контракт APK; Зависит от: —

## BE-158 SLA-воркер не проверяет результат записи [x]
- 2026-12-22 · тесты unit+api 2010/2011 (+2; сбой — BE-208), Postgres 348/348, tsc и ESLint чистые · `start` пишет в лог неуспешный результат `tick` (раньше терялся: `tick` возвращает `Result.fail`, а не бросает), воркер продолжает работу; тесты в `ServiceDeskSLA.test.ts`. Остальное сделано в BE-130. Docs: обновлять нечего — контракт и схема не менялись.
- 2026-12-22 · частично сделано в BE-130: при ошибке записи аудита нет, ошибка в логе, есть unit-тест. Осталось логировать неуспех `tick`.
- Зачем: LOW. `update` вернул ошибку — аудит `SLA_BREACH_DETECTED` всё равно пишется и дублируется каждую минуту; неуспех `tick` не логируется.
- Где: `ServiceDeskSLAWorker.ts`
- Готово, когда: при ошибке записи нет аудита, ошибка в логе; unit-тест.
- Размер: trivial; Риск-флаги: background job; Зависит от: —

## BE-159 Сторис: Zod-схема тела и только `https` в ссылках [x]
- 2026-12-22 · тесты unit+api 2043/2044 (+33; сбой — BE-208), Postgres 348/348, tsc и ESLint чистые · `.strict()`-схемы создания и изменения: `title` ≤ 255, `description` ≤ 5000, `linkText` ≤ 255, срок 1–30 дней, `imageUrl`/`videoUrl`/`linkUrl` — только https; `author` в теле теперь 400, а не игнорируется. admin-web шлёт только поля схемы и сроки 1–30 (проверено по коду). Проверка ссылки во Flutter → FL-15. `storyValidation.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Дополнение (BE-143): слишком длинные `title`/ссылки и `expiresInDays` вроде `1e12` теперь дают 500 вместо прежнего 400 — схема должна отсекать их до БД.
- Зачем: MEDIUM. Нестроковый `title` даёт 500, длинный — ошибку БД; `description` и `expiresInDays` без границ; `linkUrl`/`videoUrl` принимают `intent:`, `tel:`, `http:`, Flutter открывает их без проверки. `imageUrl` — BE-99.
- Где: `domain/validation`, `storyRoutes.ts`, `flutter/lib/screens/main/story_viewer_screen.dart`
- Готово, когда: `.strict()`-схемы с `.max()`, срок 1–30 дней, ссылки только `https:`; API-тесты.
- Размер: small; Риск-флаги: validation, security; Зависит от: —

## BE-160 Сторис: `PUT` теряет одновременные просмотры [x]
- 2026-12-22 · тесты unit+api 2044/2045 (+1; сбой — BE-208), Postgres 348/348, tsc и ESLint чистые · `save` существующей сторис больше не удаляет и не вставляет `story_views`: просмотры пишет только `markAsViewed`, поэтому просмотр во время правки не теряется, `viewed_at` не меняется; мок ведёт себя так же. Закрывает часть BE-179 про просмотры. Docs: `database.md`.
- Зачем: MEDIUM. `save` удаляет `story_views` и вставляет прочитанный ранее снимок.
- Где: `PostgresStoryRepository.save`, `UpdateStoryUseCase.ts`
- Готово, когда: изменение сторис не трогает просмотры; тест на Postgres.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-161 Сторис: несуществующая или истёкшая даёт 200/400 вместо 404 [x]
- 2026-12-22 · тесты unit+api 2063/2064 (+19; сбой — BE-208), Postgres 349/349 (+1), tsc и ESLint чистые · `:storyId` не UUID → 400; неизвестная, удалённая и истёкшая → 404 для `/view`, `PUT` и `DELETE`, просмотр истёкшей не засчитывается; повторное и одновременное удаление → 404, `deleted_at` не меняется (часть BE-179; осталось условие `deleted_at IS NULL` в `UPDATE`). `storyNotFound.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: MEDIUM. Повторный `DELETE` → 200 и новый `deleted_at`; `/view` засчитывает истёкшую; не-UUID идёт в БД.
- Где: `StoryController`, `PostgresStoryRepository`
- Готово, когда: не-UUID → 400; неизвестная, удалённая, истёкшая → 404; API-тесты.
- Размер: small; Риск-флаги: validation; Зависит от: —

## BE-162 Сторис: изменения не попадают в аудит [x]
- 2026-12-22 · тесты unit+api 2070/2071 (+7; сбой — BE-208), Postgres 349/349, tsc и ESLint чистые · `createAuditMiddleware` подключён к `POST`, `PUT` и `DELETE /stories` после проверки роли: `CREATE_STORY`/`UPDATE_STORY`/`DELETE_STORY` (при отказе — `FAILED_`), `entity=STORY`, id, без текста и ссылок; id новой сторис передаёт контроллер. Просмотры не пишутся. Отказ STUDENT по роли в аудит не попадает, как и в админке (он есть в логе 403, BE-95). `storyAudit.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`, `features.md`.
- Зачем: MEDIUM. Создание, правка и удаление сторис не оставляют следа.
- Где: `storyRoutes.ts`, `auditMiddleware.ts`, `main.ts`
- Готово, когда: запись с `userId`, `entity=story`, id без текста; тест.
- Размер: trivial; Риск-флаги: security; Зависит от: —

## BE-163 Повторная оценка учителя возвращает несуществующий id [x]
- 2026-12-22 · тесты unit+api 2071/2072 (+1; сбой — BE-208), Postgres 349/349, tsc и ESLint чистые · `IRatingRepository.save` возвращает сохранённый отзыв (`RETURNING`), `POST /ratings` отвечает по нему: повторная оценка отдаёт прежние `id` и `createdAt`; мок ведёт себя так же. Docs: `api_and_interfaces.md`.
- Зачем: LOW. Upsert обновляет старую строку, а в ответе новый `randomUUID()` и свежий `createdAt`.
- Где: `RatingController`, `PostgresRatingRepository.save`, моки
- Готово, когда: `RETURNING id, created_at`; две оценки подряд — один id; тесты.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-164 Сессии пользователя работают на моке [x]
- 2026-12-23 · тесты 3560/3560 с Postgres, tsc и ESLint чистые · вход и смена пароля создают сессию (миграция `053`), её id — `jti` токена; `sessionGuard` проверяет учётку и сессию одним запросом. Отзыв своей сессии, не больше 20 активных; смена и сброс пароля, блокировка, смена роли и удаление закрывают все. IP не хранится, старые токены действуют до истечения. По ревью: смена пароля не перетирает параллельный сброс, отозванный токен не расходует лимит владельца. Клиенты: FL-24, AW-19.
- Зачем: MEDIUM. `userRoutes` не получает репозиторий: `GET /users/me/sessions` у всех `[]`, отозвать токен нельзя, а экран во Flutter есть.
- Где: `userRoutes.ts`, `main.ts`, `flutter/lib/services/api/user_service.dart`
- Готово, когда: по решению владельца: настоящие сессии (таблица, `jti`, проверка в `sessionGuard`) или удалить эндпоинты и экран.
- Размер: large; Риск-флаги: auth, migration, контракт APK; Зависит от: решение владельца

## BE-165 `GET /users/me/stats` отдаёт выдуманные цифры [x]
- 2026-12-22 · тесты unit+api 2077/2078 (+6; сбой — BE-208), Postgres 349/349, tsc и ESLint чистые · `gpa` — среднее средних по предметам за все периоды (формула экрана оценок), счётчики — по дедлайнам пользователя; `gpa` без оценок, `attendanceRate` и `totalLessons` — `null` (учёта нет); сбой хранилища — 500. Репозитории в `userRoutes` передаются объектом зависимостей. Приложение на `null` подставляет свои 4.85 / 98% / 32 → FL-16. `userStats.test.ts`; docs: `api_and_interfaces.md`.
- Зачем: MEDIUM. `gpa 4.85`, посещаемость 98, 32 урока — захардкожены; счётчики дедлайнов всегда 0.
- Где: `userRoutes.ts`, `GetUserStatsUseCase.ts`, Flutter
- Готово, когда: значения считаются по репозиториям, чего посчитать нечем — `null` и не показывается; API-тест.
- Размер: small; Риск-флаги: контракт APK; Зависит от: —

## BE-166 Настройки уведомлений не доходят до воркера [x]
- 2026-12-22 · тесты unit+api 2078/2079 (+1; сбой — BE-208), Postgres 356/356 (+7), tsc и ESLint чистые · таблица `notification_preferences` (миграция `044`), `PostgresNotificationPreferencesRepository` — один экземпляр у `userRoutes` и воркера дедлайнов; если настройки не прочитать, уведомление не отправляется до следующего тика. Настройки, заданные до этой версии, жили в памяти и не переносятся. Docs: `database.md`, `er_diagram.md`, `api_and_interfaces.md`, `file_catalog.md`, `CLAUDE.md`.
- Зачем: LOW. `userRoutes` и воркер дедлайнов держат разные экземпляры мока настроек; после рестарта настройки теряются.
- Где: `userRoutes.ts`, `main.ts`, репозиторий настроек
- Готово, когда: отключённые уведомления не отправляются, настройки переживают рестарт; тест.
- Размер: small; Риск-флаги: migration; Зависит от: —

## BE-167 Профиль учителя: уроки на дату по `teacher_id` [x]
- 2026-12-22 · тесты 2473/2473 с Postgres (прогон BE-167…170 вместе), tsc и ESLint чистые · `IScheduleRepository.getLessonsByTeacher`: один запрос по `lessons.teacher_id` и `schedules.date`; поиск по имени и `getAll()` убраны; дата по умолчанию — сегодня по Москве (и для ученика). `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: MEDIUM. `getAll()` с N+1 на каждый просмотр; `date` игнорируется; уроки подбираются по имени и смешиваются у тёзок.
- Где: `GetUserProfileUseCase.ts`, `PostgresScheduleRepository`
- Готово, когда: только уроки этого учителя за дату, фильтр в SQL; тесты.
- Размер: small; Риск-флаги: ПДн; Зависит от: —

## BE-168 `/health` раскрывает ошибку БД, неизвестный `/api/*` отдаёт HTML [x]
- 2026-12-22 · тесты 2473/2473 с Postgres (прогон BE-167…170 вместе), tsc и ESLint чистые · `healthRoutes.ts`: 503 без `error`, причина — в серверном логе; `apiNotFound.ts`: 404 JSON `NOT_FOUND` после роутов `/api`, до раздачи админки. Под `/api/admin/*` без токена остаётся 401.
- Зачем: LOW. Аноним видит адрес и пользователя БД; 404 на `/api` не в формате API.
- Где: `backend/src/main.ts`
- Готово, когда: 503 без поля `error`; неизвестный `/api/*` → 404 JSON `NOT_FOUND`; тесты.
- Размер: trivial; Риск-флаги: security; Зависит от: —

## BE-169 Расписание: параллельные правки теряют уроки [x]
- 2026-12-22 · тесты 2473/2473 с Postgres (прогон BE-167…170 вместе), tsc и ESLint чистые · `addLesson`, `substituteTeacher`, `deleteLesson` меняют одну строку `lessons` в транзакции; добавление и замена берут `pg_advisory_xact_lock` по дате и проверяют пересечения по свежим данным; сбой — 500. Гонки покрыты `ScheduleLessonConcurrency.test.ts` на Postgres. Если неверны и расписание, и учитель, теперь приходит ошибка об учителе (код тот же, 400).
- После BE-144 уже готово: при сбое чтения расписаний урок и замена отклоняются.
- Зачем: MEDIUM. Read → `DELETE FROM lessons` → вставка: из двух одновременных добавлений остаётся одно; проверка пересечений пропускает урок, если `getAll` упал.
- Где: `AddLessonToScheduleUseCase`, `SubstituteTeacherUseCase`, `DeleteLessonFromScheduleUseCase`, `PostgresScheduleRepository`
- Готово, когда: точечные операции в транзакции с блокировкой; при сбое чтения — отказ; тесты на Postgres.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-170 Учителем можно назначить любого пользователя [x]
- 2026-12-22 · тесты 2473/2473 с Postgres (прогон BE-167…170 вместе), tsc и ESLint чистые · `ensureActiveTeacher` в трёх use case: не TEACHER или заблокирован — 400; неизвестный учитель — как раньше (404 для предмета, 400 для урока и замены).
- Зачем: MEDIUM. Предмет и урок можно назначить STUDENT или заблокированному.
- Где: `AssignTeacherSubjectUseCase`, `AddLessonToScheduleUseCase`, `SubstituteTeacherUseCase`
- Готово, когда: только активный TEACHER, иначе 400; API-тесты.
- Размер: small; Риск-флаги: validation; Зависит от: BE-127

## BE-171 Дубли расписаний и меню при повторной отправке [x]
- 2026-12-22 · тесты 2489/2489 с Postgres, tsc и ESLint чистые · миграция `045`: слияние дублей и `uq_schedules_group_date`, `uq_canteen_menu_date_meal`; уроки переносятся только на свободное время, остальные — в `lessons_archive`, скрытые меню рядом с видимым — в `canteen_menu_archive`. Создание через `createIfAbsent`: параллельные запросы дают одну строку; перенос меню на занятый слот — 409 `MENU_SLOT_TAKEN`; создание поверх скрытого меню включает его. Ревью `database-reviewer`: CRITICAL и HIGH нет, обе находки исправлены.
- Зачем: MEDIUM. Нет `UNIQUE(group_id, date)` и `UNIQUE(date, meal_type)`: двойной клик создаёт две записи.
- Где: `CreateScheduleUseCase`, `AdminCreateOrUpdateMenuUseCase`, миграция
- Готово, когда: миграция объединяет дубли и ставит индексы; параллельные запросы дают одну строку; тест на Postgres.
- Размер: small; Риск-флаги: migration, data loss; Зависит от: —

## BE-172 Занятый email даёт невнятную ошибку [x]
- 2026-12-22 · тесты 2539/2539 с Postgres (общий прогон BE-172, 173, 174, 178, 179), tsc и ESLint чистые · боевой код уже работал: импорт отвечает `User with this email already exists` для другого регистра, удалённой учётки и гонки. Добавлены тесты (API и Postgres), `MockUserRepository.save` теперь соблюдает UNIQUE. Повторное использование email остаётся в BE-68.
- После BE-144 уже готово: 409 с понятным текстом при создании и изменении, в том числе для удалённых учёток и при гонке. Осталось: импорт пользователей и повторное использование email (BE-68).
- Зачем: LOW. Поиск чувствителен к регистру и не видит удалённых, а UNIQUE их учитывает: «Failed to save user».
- Где: `AdminCreateUserUseCase`, `AdminUpdateUserUseCase`, репозиторий пользователей
- Готово, когда: 409 с понятным текстом, в т.ч. при гонке; API-тесты. Повторное использование email — вместе с BE-68.
- Размер: small; Риск-флаги: validation; Зависит от: —

## BE-173 Админка: несуществующий id даёт 200 или 400 [x]
- 2026-12-22 · тесты 2539/2539 с Postgres (общий прогон BE-172, 173, 174, 178, 179), tsc и ESLint чистые · репозитории смотрят `rowCount` самого DELETE/UPDATE: неизвестный id и повторное удаление предмета, назначения и блюда → 404, `PUT /canteen/items/:id` с неизвестным блюдом или `menuId` → 404; сбой БД — 500.
- Зачем: LOW. Удаление предмета, назначения, блюда без `rowCount`; `PUT /canteen/items/:id` — 400.
- Где: `PostgresSubjectRepository`, `PostgresCanteenMenuRepository`, моки
- Готово, когда: 404 на неизвестный и повторный DELETE; тесты.
- Размер: small; Риск-флаги: —; Зависит от: BE-90

## BE-174 Аудит: предметы и импорт пользователей [x]
- 2026-12-22 · тесты 2539/2539 с Postgres (общий прогон BE-172, 173, 174, 178, 179), tsc и ESLint чистые · сущность `SUBJECT` с id предмета; назначение и снятие учителя — `CREATE_TEACHER_SUBJECT`/`DELETE_TEACHER_SUBJECT`; импорт пишет итоговую запись и `CREATE_USER` на каждую созданную учётку, без ПДн.
- Зачем: LOW. Действия с предметами пишутся как `*_SYSTEM`; импорт 200 учёток — одна запись без id.
- Где: `auditMiddleware.ts`, `AdminController` (импорт)
- Готово, когда: сущность `SUBJECT`; запись на каждую созданную учётку без ПДн; тесты.
- Размер: small; Риск-флаги: ПДн; Зависит от: —

## BE-175 Неиспользуемые и дублирующие маршруты [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · решение владельца — оставить: семь маршрутов помечены в `api_and_interfaces.md` как не вызываемые клиентами. Код не менялся.
- Зачем: LOW. Клиенты не зовут `GET /requests/type/:type`, `/schedule/:groupId[/:date]`, `/admin/teachers/:id/subjects`, `/admin/canteen/menu/:date`, `/admin/boarding/roster`, `PUT /admin/users/:id`, `/auth/register`.
- Где: соответствующие роуты, `docs/api_and_interfaces.md`
- Готово, когда: по каждому решено: удалить или оставить с пометкой; тесты и docs согласованы.
- Размер: small; Риск-флаги: контракт APK; Зависит от: решение владельца

## BE-176 Центр уведомлений: на сервере нет эндпоинта [x]
- 2026-12-23 · тесты 3560/3560 с Postgres, tsc и ESLint чистые · таблица `notifications` (миграция `055`), `GET /api/notifications`, отметка одного и всех прочитанными. Источники: дедлайны, смена учителя урока, решение по выезду (и автоматическое); настройки типов учитываются, дублей нет, хранение 90 дней (`NOTIFICATION_RETENTION_DAYS`). Push → BE-251. Клиент: FL-23.
- Зачем: MEDIUM. Flutter показывает зашитые в код уведомления (`notification_provider.dart`) — получить настоящие нечем.
- Где: `flutter/lib/providers/notification_provider.dart`, новый роут или скрытие экрана
- Готово, когда: по решению владельца: хранение и `GET /notifications` или экран убран.
- Размер: large; Риск-флаги: контракт APK; Зависит от: решение владельца

## AW-05 Admin-web: профиль пользователя грузится мимо `apiClient` [ ]
- Зачем: MEDIUM. Голый `fetch('/api/admin/users/…/profile')` не учитывает выбранный адрес API.
- Где: `admin-web/src/components/UserProfileModal.tsx`
- Готово, когда: запрос через `apiClient`; `build` и `lint` проходят.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-08 Flutter: удалить мёртвые запросы расписания [ ]
- 2026-12-29 · сверка с кодом: `getScheduleByDate` используется, получает id пользователя — переименовать параметр; удалить только `getLessonDetails` в сервисе и провайдере.
- Зачем: LOW. `getLessonDetails` зовёт `/schedule/:lessonId` (это групповой маршрут), `getScheduleByDate` передаёт `groupId` вместо `userId`.
- Где: `flutter/lib/services/api/schedule_service.dart`, `providers/schedule_provider.dart`
- Готово, когда: сверено, что вызовов нет, методы удалены или исправлены; `analyze` и `test` зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-177 IPv6-клиенты делят один бакет rate limit [x]
- 2026-12-22 · тесты 2533/2533 (unit и API; 427 тестов на Postgres не запускались — SQL не менялся), tsc и ESLint чистые · у домена нет AAAA-записи (проверено через 8.8.8.8), поэтому порты 3000, 80 и 443 в `docker-compose.prod.yml` публикуются только на IPv4 (`0.0.0.0:`), это показывает `docker compose config`; `ComposeIpv4Ports.test.ts` не пропускает порт без адреса; `DEPLOYMENT_GUIDE.md`. На сервере не проверялось — см. «Перед выкладкой». Ревью `code-reviewer`: CRITICAL и HIGH нет, оба MEDIUM (тест) исправлены.
- Зачем: LOW (ревью BE-133). Публикация портов на `[::]` идёт через userland-proxy docker: все IPv6-клиенты видны как шлюз `172.30.0.1` и упираются в общий лимит 100/мин (и на 3000, и на 80/443 nginx). Было и до BE-133.
- Где: `backend/docker-compose.prod.yml` (порты), `/etc/docker/daemon.json` на сервере (`ip6tables`/`userland-proxy`), `nginx` `$remote_addr`
- Готово, когда: проверено на сервере, есть ли IPv6 у домена; если есть — реальный IPv6-адрес клиента доходит до nginx и в аудит (или порты публикуются только на IPv4).
- Размер: small; Риск-флаги: deploy; Зависит от: —

## BE-178 Демо-сид: тест «не дублирует миграции» и даты по Москве [x]
- 2026-12-22 · тесты 2539/2539 с Postgres (общий прогон BE-172, 173, 174, 178, 179), tsc и ESLint чистые · только тесты. Меню `…0001` из сида `010` после миграций не существует (его заменяет `029`), поэтому проверок две: данные миграций после `seed:demo` не меняются; на чистых меню SQL сида `010` даёт `…0001`, и он остаётся один с теми же позициями. Каждый тест работает на своей копии БД. `demoDates` проверен на границах суток, месяца и года.
- Зачем: LOW (ревью BE-07b). Тест на Postgres не проверяет явно, что меню из сида `010` за сегодня осталось одно и с теми же позициями; `moscowDate`/`addDays` без unit-теста на границах (21:00 UTC → следующий день, конец месяца и года); тесты BE-07b зависят от порядка в общей БД (`UPDATE stories SET expires_at`).
- Где: `backend/tests/integration/SeedDemo.test.ts`, `backend/src/infrastructure/database/demo/demoDates.ts`
- Готово, когда: проверка меню `550e8400-…0001` и числа его позиций после `seed:demo`; unit-тест `demoDates` с фиксированным временем; тесты BE-07b не меняют состояние для соседних.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-179 Сторис: редактирование сбрасывает просмотры; `save`/`delete` без `deleted_at IS NULL` [x]
- 2026-12-22 · тесты 2539/2539 с Postgres (общий прогон BE-172, 173, 174, 178, 179), tsc и ESLint чистые · `save` обновляет только при `deleted_at IS NULL`, иначе ROLLBACK и 404, даже если сторис удалили во время правки. Фильтр в `delete` уже был (BE-161), добавлен тест гонки.
- 2026-12-22 · частично сделано в BE-160: правка не трогает просмотры. Осталось `deleted_at IS NULL` в UPDATE и мягком удалении.
- Зачем: MEDIUM (ревью BE-135). `PostgresStoryRepository.save` при обновлении делает `DELETE FROM story_views` — любая правка обнуляет просмотры. UPDATE и мягкое удаление не фильтруют `deleted_at IS NULL`: защита держится только на предварительном `getById`, повторный DELETE в гонке перезаписывает `deleted_at`.
- Где: `backend/src/infrastructure/database/postgres/PostgresStoryRepository.ts` (`save`, `delete`)
- Готово, когда: после `PUT` просмотры сохраняются; UPDATE/DELETE удалённой сторис ничего не меняют; тест на Postgres.
- Размер: trivial; Риск-флаги: SQL; Зависит от: —

## BE-180 Админка: изменение пользователя одной транзакцией и проверка роли цели под локом [x]
- 2026-12-22 · тесты 2600/2600 с Postgres (общий прогон BE-180…183, 185), tsc и ESLint чистые · блокировка, удаление и сброс пароля сверяют роль цели под `FOR UPDATE`; повышенного параллельно до ADMIN обычный ADMIN не изменит (403), при другой смене роли — 409.
- После BE-139 осталось: `PUT /admin/users/:id` уже пишет всё одним запросом и сверяет роль под локом; проверить роль под `FOR UPDATE` нужно ещё в блокировке (`PATCH …/status`), удалении и сбросе пароля.
- Зачем: ревью BE-136 (LOW). `AdminUpdateUserUseCase` пишет роль, статус и профиль тремя транзакциями: если профиль не сохранится (занятый email), роль и статус уже изменены, а клиент получает 400. Права проверяются по роли, прочитанной до записи: параллельно повышенного до ADMIN ADMIN может успеть заблокировать или удалить.
- Где: `AdminUpdateUserUseCase.ts`, `PostgresUserRepository.changeGuarded`, `userManagementPolicy.ts`
- Готово, когда: ошибка любого шага не оставляет частичных изменений; `canManageAccount` проверяется по роли, прочитанной под `FOR UPDATE`; тест на Postgres.
- Размер: small; Риск-флаги: RBAC; Зависит от: —

## BE-181 Аудит: `id` из тела запроса становится `entityId` [x]
- 2026-12-22 · тесты 2600/2600 с Postgres (общий прогон BE-180…183, 185), tsc и ESLint чистые · `entityId` — id из URL или созданной записи, при неудачном создании пусто; фолбэк на `id` из тела удалён. `POST /canteen/menu` при 409 пишет id найденного меню.
- Дополнение (ревью BE-162): то же для `POST /stories` — `FAILED_CREATE_STORY` с чужим `entityId` может записать и TEACHER.
- Зачем: ревью BE-77 (LOW). Если в URL нет `:id`, `entityId` берётся из сырого тела: администратор шлёт в `POST /admin/users` чужой UUID в `id`, учётка создаётся с другим id, а запись `CREATE_USER` указывает на чужой.
- Где: `presentation/middleware/auditMiddleware.ts` (`resolveBodyId`)
- Готово, когда: `entityId` при создании — id созданной сущности или пусто; unit-тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-182 Пансион: сотрудник не меняет статус собственной заявки [x]
- 2026-12-22 · тесты 2600/2600 с Postgres (общий прогон BE-180…183, 185), tsc и ESLint чистые · автор заявки → 403, условие `student_id <> actor` стоит в самом UPDATE.
- Зачем: найдено security-ревью BE-78 — заявки PENDING, поданные сотрудниками до BE-78, и заявка бывшего ученика, ставшего сотрудником (роль в JWT живёт 7 дней), могут быть одобрены самим автором.
- Где: `UpdateLeaveRequestStatusUseCase`, `BoardingController.ts` (передать `req.user.userId`), `IBoardingRepository`
- Готово, когда: `PATCH /boarding/admin/leave-requests/:id/status` автором заявки → 403, статус не меняется; тест. Удобно сделать вместе с BE-79.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: BE-78

## BE-183 Пансион: нерешённые заявки на выезд с прошедшей датой [x]
- 2026-12-22 · тесты 2600/2600 с Postgres (общий прогон BE-180…183, 185), tsc и ESLint чистые · `PENDING` с прошедшим возвращением не входит в список без `status`; при `?status=PENDING` остаётся. Граница та же, что у действующего отъезда (BE-82).
- Зачем: privacy-ревью BE-81 — `PENDING` отдаётся без ограничения по давности: заявка, которую никто не решил, остаётся в списке и после даты возвращения. Если таких больше 100, они вытесняют решённые, а клиент не узнаёт, что список обрезан.
- Где: `PostgresBoardingRepository.getLeaveRequests`, мок, `GetLeaveRequestsUseCase.ts`
- Готово, когда: `PENDING` с прошедшей датой возвращения не попадает в список по умолчанию; тест на Postgres с фиксированным временем. Удобно сделать после BE-82 (сравнение дат выезда).
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-82

## FL-09 Flutter: выбор даты и времени выезда и возвращения [ ]
- Зачем: MEDIUM (найдено в BE-82). Форма выезда не даёт выбрать даты: всегда шлёт «сейчас + 2 дня» и «сейчас + 4 дня» со временем подачи. С BE-82 по этим датам определяется отъезд: заявка, поданная в 23:00, начинает действовать в 23:00 дня выезда, и в 21:30 воркер запишет ложное нарушение.
- Где: `flutter/lib/screens/main/boarding_screen.dart` (`departureDate`, `returnDate`)
- Готово, когда: ученик выбирает дату и время выезда и возвращения, возвращение не раньше выезда; widget-тест; `analyze` и `test` зелёные.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-184 Фото профиля: ссылка на чужой хост раскрывает IP смотрящих [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · фото — только `data:image` в base64 (png, jpeg, webp, gif) до 200 000 символов; `""` и `null` удаляют. Миграция `051` необратимо убирает сохранённые внешние ссылки. Клиенты: FL-21, AW-18.
- Зачем: остаток BE-86. Любая `http(s)`-ссылка разрешена, поэтому пользователь может указать свой сервер и видеть IP и время, когда другие открывают его профиль или справочник.
- Где: `domain/validation/userSchemas.ts`, Flutter `profile_screen.dart` (поле «URL изображения», коллекция с `images.unsplash.com`)
- Готово, когда: владелец выбрал вариант (список разрешённых хостов, загрузка файла на сервер или оставить как есть); API-тесты.
- Размер: small; Риск-флаги: ПДн, validation; Зависит от: решение владельца

## FL-10 Flutter: фото профиля в виде `data:image/*` не показывается [x]
- 2026-12-23 · Общий `ProfileAvatar` на трёх экранах показывает фото через `Image.memory`. Для пустых и повреждённых данных остаются инициалы или иконка. Внешние ссылки не загружаются.
- Зачем: backend принимает `data:image/*`, а экраны рисуют фото через `Image.network`, который на Android такие ссылки не загружает, — вместо фото заглушка (найдено чтением кода в BE-86, на устройстве не проверено).
- Где: `flutter/lib/screens/main/profile_screen.dart`, `people_directory_screen.dart`, `user_profile_detail_screen.dart`
- Готово, когда: общий виджет аватара показывает `data:image/*` через `Image.memory`; widget-тест; `analyze` и `test` зелёные.
- Размер: small; Риск-флаги: —; Зависит от: BE-86

## FL-11 Flutter: очистка даты рождения, телефона и telegram в профиле [ ]
- 2026-12-29 · сверка с кодом: выдуманные значения из формы убраны. Осталось: очищенное поле уходит как `null` и не стирается (`edit_profile_screen.dart`), старый контакт виден в `user_profile_detail_screen.dart:199-201`.
- Зачем: клиентская часть BE-87. Форма не отправляет пустые поля, а вместо незаполненных подставляет выдуманные телефон, дату и ник и сохраняет их; `ProfileScreen` показывает те же выдуманные значения.
- Где: `flutter/lib/screens/main/edit_profile_screen.dart`, `profile_screen.dart`, `providers/user_provider.dart`; `user_profile_detail_screen.dart:126-128` (`profile?.phone ?? user.phone` показывает старый контакт после очистки)
- Готово, когда: пустое поле уходит как `""`; отправляются только изменённые поля; выдуманных значений нет; формат проверяется до запроса; widget-тесты. Готовый черновик с тестами (кроме `user_profile_detail_screen.dart`) — в локальном `git stash` с пометкой «BE-87».
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-87

## AW-06 Admin-web: выдуманные контакты в карточке пользователя [ ]
- Зачем: если запрос профиля не удался, вместо пустого телефона показывается `+7 (999) 123-45-67` с рабочей ссылкой `tel:`, дата рождения и telegram тоже выдуманы (ревью BE-87).
- Где: `admin-web/src/components/UserProfileModal.tsx:64-66`
- Готово, когда: незаполненный контакт показан как «не указано», ссылки нет; lint и build зелёные.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: —

## BE-185 Админка: формат телефона и telegram [x]
- 2026-12-22 · тесты 2600/2600 с Postgres (общий прогон BE-180…183, 185), tsc и ESLint чистые · общие `phoneSchema` и `telegramSchema` для профиля и админки; `null` и `""` очищают поле.
- Зачем: `updateUserSchema` проверяет только длину. Администратор может сохранить `joinchat/...` или `*#...`, и они попадут в ссылки `t.me/` и `tel:`; кроме того, владелец такого контакта в старом APK не сохранит профиль — APK шлёт все поля, а сервер ответит 400 (ревью BE-87).
- Где: `domain/validation/adminUserSchemas.ts`, общая проверка из `userSchemas.ts`
- Готово, когда: формат тот же, что в `updateProfileSchema`; `null` очищает поле; API-тесты.
- Размер: trivial; Риск-флаги: validation, ПДн; Зависит от: BE-87

## BE-186 Импорт оценок МЭШ: `10А` и `10-А` — один класс [x]
- 2026-12-22 · тесты 2655/2655 с Postgres (общий прогон BE-186, 187, 189…191), tsc и ESLint чистые · `normalizeGroup` убирает пробел, дефис и тире между номером и литерой; `1-1А` и `11-А` остаются разными. Фильтр из одних разделителей по-прежнему не пропускает ни одного ученика.
- Зачем: `normalizeGroup` не убирает дефис и пробелы. В базе классы записаны как `10-А`; CSV с `10А` отправит весь класс в «Не найдены» (найдено в BE-88, поведение было и раньше).
- Где: `application/grades/studentNameMatcher.ts`; похожая нормализация — `ScheduleCollisionGuard.normalizeGroupId`
- Готово, когда: `10А`, `10-А`, `10 а` сопоставляются с одним классом и в `classFilter`; API-тесты.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-88

## BE-187 Заявки: бывший сотрудник остаётся исполнителем [x]
- 2026-12-22 · тесты 2655/2655 с Postgres (общий прогон BE-186, 187, 189…191), tsc и ESLint чистые · право даёт только роль STAFF/ADMIN/SUPERADMIN, назначение само по себе — нет: `PATCH /requests/:id/status` и `GET /requests/assigned` остальным отвечают 403. Экраны клиентов эти маршруты под учеником и учителем не вызывают.
- Зачем: ревью BE-89 — право исполнителя даёт одно совпадение `assigneeId === actorId`, роль не проверяется. Сотрудник, переведённый в STUDENT/TEACHER, продолжает менять статус и заметки назначенных заявок и видеть их в `GET /requests/assigned`.
- Где: `UpdateRequestStatusUseCase.ts`, `GET /requests/assigned`, смена роли, блокировка и удаление пользователя
- Готово, когда: пользователь без роли STAFF/ADMIN/SUPERADMIN не меняет назначенную заявку (403) и не видит список назначенных; API-тесты.
- Размер: small; Риск-флаги: RBAC; Зависит от: BE-89

## BE-188 Заявки: UUID в `PATCH /requests/:id/status` [x]
- 2026-12-22 · сделана в BE-145: `validateParams(requestIdParamsSchema)`, не-UUID → 400 `VALIDATION_ERROR` без запроса к БД.
- После BE-141 не-UUID здесь уже даёт 404 без запроса к БД; остался ответ 400.
- Зачем: ревью BE-89 — `:id` не проверяется, не-UUID доходит до Postgres и пишет ошибку в лог.
- Где: `presentation/routes/requestRoutes.ts` (`validateParams(requestIdParamsSchema)`)
- Готово, когда: не-UUID → 400 `VALIDATION_ERROR` без запроса к БД; API-тест.
- Размер: trivial; Риск-флаги: validation; Зависит от: —

## BE-189 Админка: дата меню в пути и id в телах запросов [x]
- 2026-12-22 · тесты 2655/2655 с Postgres (общий прогон BE-186, 187, 189…191), tsc и ESLint чистые · `newTeacherId`, `scheduleId`, `teacherId`, `menuId` — UUID, иначе 400 `VALIDATION_ERROR`. Пустой `scheduleId` в замене разрешён: его может прислать админка. Дата меню в пути уже была готова (BE-145).
- После BE-145 готова и дата в `GET /admin/canteen/menu/:date`.
- После BE-144 уже готово: `date` и `id` в `POST /admin/canteen/menu`, дата в `POST /admin/schedules`. Осталось: `GET /admin/canteen/menu/:date`, `menuId`, `scheduleId`, `teacherId`, `newTeacherId`.
- Зачем: найдено в BE-90. `GET /admin/canteen/menu/:date` разбирает дату через `new Date` (`2026-02-30` → 2 марта, `1` проходит); `newTeacherId`, `scheduleId`, `teacherId` в схемах замены и урока — строки без проверки UUID, не-UUID доходит до Postgres.
- Где: `adminRoutes.ts`, `AdminController.getCanteenMenuByDate`, `src/domain/validation/adminContentSchemas.ts`
- Готово, когда: дата — существующая `YYYY-MM-DD`, id в телах — UUID, иначе 400 `VALIDATION_ERROR`; API-тесты.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-90

## AW-07 Admin-web: `maxLength` в формах пользователя и объявления [ ]
- 2026-12-29 · сверка с кодом: у заголовков объявлений предел есть; в `EditUserModal.tsx` нет.
- Зачем: часть BE-93 на стороне клиента — о лимите пользователь узнаёт только по ответу 400.
- Где: `admin-web/src/pages/AnnouncementsView.tsx`, `admin-web/src/components/EditUserModal.tsx`
- Готово, когда: `maxLength` как в схемах backend (заголовок 255, категория 100, текст 20 000; email 254, имя и фамилия 100, класс 50, телефон 50, telegram 100); build и lint чистые.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-93

## AW-08 Admin-web: ответы копирования недели меню [x]
- 2026-12-29 · сверка с кодом, без правок · копирования недели в панели больше нет: его заменили календарь недель и пресеты (BE-290…BE-293)
- Зачем: после BE-94 сервер отклоняет не-понедельники и пропускает уже заведённые приёмы пищи, а `CanteenView` показывает общее сообщение об ошибке без причины и «успешно скопирован», даже если скопировано 0.
- Где: `admin-web/src/pages/CanteenView.tsx` (`handleExecuteCopyWeek`)
- Готово, когда: форма не даёт выбрать не-понедельник или одинаковые недели; в сообщении есть `skippedMenusCount`; build и lint чистые.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-94

## BE-190 Объявления: убрать фолбэк автора `"admin"` [x]
- 2026-12-22 · тесты 2655/2655 с Postgres (общий прогон BE-186, 187, 189…191), tsc и ESLint чистые · автор — только `req.user.userId`. Поведение снаружи не изменилось; что `authorId` из тела игнорируется, уже проверял `announcementCreate.test.ts`, новых тестов и правок в docs нет.
- Зачем: найдено в BE-98. `AdminController.createAnnouncement` при отсутствии `userId` пишет автором строку `"admin"` вместо UUID; маршрут за `authMiddleware`, фолбэк не нужен и маскирует ошибки.
- Где: `AdminController.ts` (`createAnnouncement`)
- Готово, когда: автор — только `req.user.userId`; тесты зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-191 Лог 403: пользователь при обязательной смене пароля, обрыв соединения [x]
- 2026-12-22 · тесты 2655/2655 с Postgres (общий прогон BE-186, 187, 189…191), tsc и ESLint чистые · `sessionGuard` заполняет `req.user` в ветке `PASSWORD_CHANGE_REQUIRED`; лог пишется по `close`, один раз на отказ. Если клиент оборвал соединение до того, как сервер решил ответить 403, записи нет.
- Зачем: ревью BE-95 (LOW). `sessionGuard` отвечает 403 `PASSWORD_CHANGE_REQUIRED` до заполнения `req.user` — в логе `userId: null`; при обрыве соединения до ответа `finish` не приходит и отказ не пишется.
- Где: `sessionGuardMiddleware.ts`, `accessDeniedLogger.ts`
- Готово, когда: запись содержит userId и роль; обрыв после установки статуса 403 тоже пишется (`close`); тесты.
- Размер: trivial; Риск-флаги: auth; Зависит от: BE-95

## BE-192 Отзыв чужой сессии: 403 вместо 400 [x]
- 2026-12-22 · тесты 2687/2687 с Postgres (общий прогон BE-192…196), tsc и ESLint чистые · чужая сессия — 403 `AUTHZ_ERROR` через `errorHandlerMiddleware`, отказ попадает в лог `[ACCESS_DENIED]`; несуществующая и уже отозванная — 400, как раньше. В проде пока не проявляется: `userRoutes` получает пустой `MockSessionRepository` (отдельная задача бэклога).
- Зачем: ревью BE-95 (LOW). Попытка отозвать чужую сессию отдаёт 400 и не попадает в лог отказов.
- Где: `UserController.ts:172`, `RevokeSessionUseCase.ts:24`
- Готово, когда: ответ 403; API-тест.
- Размер: trivial; Риск-флаги: auth; Зависит от: —

## BE-193 Санитайзер: ключ `__proto__` в теле запроса [x]
- 2026-12-22 · тесты 2687/2687 с Postgres (общий прогон BE-192…196), tsc и ESLint чистые · ключ `__proto__` молча отбрасывается на любой вложенности и в массивах; запрос не отклоняется.
- Зачем: ревью BE-93 (LOW). `sanitizeObject` присваивает `sanitized["__proto__"]`, вложенные поля становятся унаследованными и обходят `.strict()`. Прав это не даёт: значения проверяет схема, роль — политика use case.
- Где: `sanitizationMiddleware.ts`
- Готово, когда: `__proto__` не переносится в тело; тест.
- Размер: trivial; Риск-флаги: security; Зависит от: —

## BE-194 `MockUserRepository.findAll` не сортирует, как Postgres [x]
- 2026-12-22 · тесты 2687/2687 с Postgres (общий прогон BE-192…196), tsc и ESLint чистые · мок сортирует копию по `created_at DESC, id` до пагинации; чужие тесты править не пришлось.
- Зачем: найдено в BE-101. Мок отдаёт пользователей в порядке вставки, Postgres — `created_at DESC, id`; API-тесты на моке не ловят ошибки порядка и пагинации.
- Где: `backend/src/infrastructure/database/memory/MockUserRepository.ts` (`findAll`)
- Готово, когда: мок сортирует как Postgres; API-тесты списка пользователей зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-101

## BE-195 Оценки: `MockGradeRepository` фильтрует период точным равенством [x]
- 2026-12-22 · тесты 2687/2687 с Postgres (общий прогон BE-192…196), tsc и ESLint чистые · разбор периода вынесен в `gradePeriodFilter.ts`, его используют мок и Postgres-репозиторий; SQL и параметры прежние.
- Зачем: найдено в BE-103. Postgres ищет период по номеру триместра и подстроке, мок — `g.period === period`: API-тесты с `?period=2` не видят поведения прода.
- Где: `backend/src/infrastructure/database/memory/MockGradeRepository.ts`
- Готово, когда: мок фильтрует по тем же правилам (вынести сопоставление в общую чистую функцию); unit-тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-103

## FL-08 Flutter: мёртвый `getLessonDetails` ходит в групповой маршрут расписания [x]
- 2026-12-29 · сверка с кодом, без правок · дубль строки FL-08 выше, работа ведётся там
- Зачем: найдено при BE-112. `schedule_service.dart:66` запрашивает `/schedule/$lessonId` — это групповой маршрут `/schedule/:groupId` (ученику 403, остальным — поиск расписания по классу, а не урок); метод нигде не вызывается и пишет ответ в лог через `print`.
- Где: `flutter/lib/services/api/schedule_service.dart`
- Готово, когда: метод удалён (или переведён на существующий эндпоинт урока); `flutter analyze` и `flutter test` зелёные.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-196 `validateEnv` и `cors.ts` по-разному понимают `NODE_ENV` вне development/production/test [x]
- 2026-12-22 · тесты 2687/2687 с Postgres (общий прогон BE-192…196), tsc и ESLint чистые · общее правило в новом `nodeEnv.ts`; при `NODE_ENV=test` без `ALLOWED_ORIGINS` `cors.ts` теперь не падает, а отклоняет запросы с `Origin`.
- Зачем: ревью BE-113 (LOW). При `NODE_ENV=staging` или `Production` `cors.ts` считает режим production, а `validateEnvironment` не требует `ALLOWED_ORIGINS`: старт падает позже и с менее понятной ошибкой (fail-safe, CORS не ослабляется).
- Где: `src/infrastructure/config/validateEnv.ts`, `cors.ts`
- Готово, когда: `ALLOWED_ORIGINS` обязателен при любом `NODE_ENV`, кроме `development` и `test` (общая функция для обоих файлов); unit-тест на `staging`.
- Размер: trivial; Риск-флаги: security; Зависит от: BE-113

## BE-197 Нестабильный тест столовой с 00:00 до 03:00 МСК [x]
- 2026-12-22 · тесты 2720/2720 (2329 без БД, 419 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-197…201) · время в тесте зафиксировано через `freezeTime`, все сценарии идут в 00:30 и 12:00 МСК; с прежней датой по UTC тест в 00:30 падает.
- Зачем: найдено при BE-114. `canteen.test.ts` («200 и меню для конкретного приёма пищи») берёт дату по UTC, а мок после BE-109 — по Москве: ночью по МСК тест получает 404.
- Где: `backend/tests/api/canteen.test.ts`
- Готово, когда: время в тесте зафиксировано или дата берётся через `moscowDateKey`; тест зелёный при 00:30 и 12:00 МСК.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-109

## BE-198 Раннер миграций: обрыв соединения с блокировкой [x]
- 2026-12-22 · тесты 2720/2720 (2329 без БД, 419 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-197…201) · обработчик `error` на соединении блокировки; потеря проверяется перед каждой миграцией и перед COMMIT → `Migration lock connection lost`, соединение уничтожается. Настоящий обрыв на Postgres не воспроизводился, только на фейках. Остаток → BE-225.
- Зачем: ревью BE-119 (LOW, было и раньше). У взятого из пула `lockClient` нет обработчика `error`: обрыв в простое роняет процесс без понятной причины, а обрыв во время миграций снимает блокировку незаметно для раннера.
- Где: `backend/src/infrastructure/database/migrations/migrationRunner.ts`
- Готово, когда: обрыв соединения с блокировкой останавливает миграции с понятной ошибкой; unit-тест.
- Размер: small; Риск-флаги: migration; Зависит от: BE-119

## BE-199 Аудит: обрыв соединения клиентом прячет действие от журнала [x]
- 2026-12-22 · тесты 2720/2720 (2329 без БД, 419 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-197…201) · запись после `res.end` (плюс `finish` как запасной) — одна на запрос, с итоговым статусом; тест с реальным обрывом сокета. Остаток → BE-226.
- Зачем: ревью BE-124 (HIGH, было и раньше). Запись делается только по событию `finish`: если администратор закрыл соединение до ответа, блокировка, удаление или смена роли выполняется, а в журнале ничего нет.
- Где: `backend/src/presentation/middleware/auditMiddleware.ts`
- Готово, когда: действие записывается с итоговым статусом и при обрыве (одного `close` мало: он приходит раньше, чем обработчик ставит статус); ровно одна запись на запрос; тест с обрывом соединения.
- Размер: small; Риск-флаги: security; Зависит от: BE-124

## BE-200 Заявки: параллельные правки без смены статуса теряются [x]
- 2026-12-22 · тесты 2720/2720 (2329 без БД, 419 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-197…201) · `update(id, changes, expected)` пишет только изменённые поля и возвращает строку БД; STAFF-исполнителю, которого переназначили между чтением и записью, — 409. Старая форма в админке по-прежнему может затереть чужую правку → AW-11.
- Зачем: MEDIUM (ревью BE-130). `update` сверяет только статус, а пишет всю строку: администратор назначил исполнителя, второй по старой копии сменил приоритет — назначение пропало; прежний исполнитель своей заметкой возвращает себя в `assigneeId`.
- Где: `IRequestRepository.update`, `PostgresRequestRepository.ts`, `UpdateRequestStatusUseCase.ts`
- Готово, когда: пишутся только переданные поля (или сверяется версия; `updated_at` не годится — его двигает `updateSla`); тесты на Postgres.
- Размер: small; Риск-флаги: —; Зависит от: BE-130

## BE-201 Вход: сбой БД выглядит как неверный пароль [x]
- 2026-12-22 · тесты 2720/2720 (2329 без БД, 419 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-197…201) · сбой `findByEmail` → 500 `INTERNAL_ERROR`; ответы 5xx не считаются попыткой во всех лимитах входа и смены пароля.
- Зачем: LOW (ревью BE-138). При сбое `findByEmail` `AuthService.login` отвечает 401 `INVALID_CREDENTIALS`; такие ответы ещё и считаются неудачными попытками, и после короткого сбоя часть пользователей получает 429.
- Где: `AuthService.ts`, `AuthController.ts`, `rateLimiter.ts`
- Готово, когда: сбой репозитория → 500 без текста и не считается попыткой; API-тест.
- Размер: trivial; Риск-флаги: auth; Зависит от: BE-138

## BE-202 Вход: распределённый перебор блокирует чужую учётку [x]
- 2026-12-22 · тесты 2766/2766 (2372 без БД, 422 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-202…207) · общий порог 50 неудач не действует на адреса, с которых в учётку входили за 30 дней; пороги 10 на пару и 60 на IP остались; срабатывание — строка в логе без email и IP.
- Зачем: MEDIUM (автоматическая проверка коммита BE-138). Лимит 50 неудач на email за 15 минут со всех адресов: атакующий с 5+ IP не даёт владельцу войти, пока продолжает попытки.
- Где: `backend/src/infrastructure/config/rateLimiter.ts`, `authRoutes.ts`
- Готово, когда: общий счётчик по email не блокирует адреса, с которых в учётку уже входили успешно (или вместо отказа — нарастающая задержка); срабатывание видно в логе; API-тесты.
- Размер: small; Риск-флаги: auth, security; Зависит от: BE-138

## AW-09 Admin-web: не загружать 500 пользователей одним запросом [ ]
- Зачем: найдено при BE-146. `App.tsx:318` берёт `GET /admin/users?limit=500` для имён в расписании и отзывах: при большем числе учёток часть имён пропадёт, а серверный предел нельзя снизить до 100.
- Где: `admin-web/src/App.tsx`, `ScheduleView.tsx`, `RatingsView.tsx`; затем `USERS_LIMIT_MAX` в `adminQuerySchemas.ts`
- Готово, когда: страницы по ≤ 100 или поиск на сервере; предел на сервере — 100.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-146

## BE-203 Импорт МЭШ: вес меньше 0.05 роняет весь импорт [x]
- 2026-12-22 · тесты 2766/2766 (2372 без БД, 422 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-202…207) · вес меньше 0.05 — ошибка строки, остальные строки импортируются.
- Зачем: найдено при BE-148. `grades.weight` — `NUMERIC(3,1) CHECK (weight > 0)`: `5(0.04)` проходит разбор, округляется до 0 и нарушает CHECK — 500 и откат всего файла.
- Где: `AdminImportMeshGradesUseCase.ts` (`parseGradeTokens`)
- Готово, когда: такой вес — ошибка строки, остальные строки импортируются; тест.
- Размер: trivial; Риск-флаги: validation; Зависит от: —

## BE-204 Импорт МЭШ не убирает исправленные оценки [x]
- 2026-12-23 · тесты 3368/3368 с Postgres, tsc и ESLint чистые · повторный импорт заменяет оценки троек «ученик, предмет, период» текущего учебного года одной транзакцией, в ответе `removedGradesCount`. Тройка с ошибкой не меняется; если предмет или период не прочитан, не меняются все оценки ученика. Ревью нашло HIGH: пустая ячейка или оценка без кавычек сдвигала период и стирала верные оценки — исправлено, данные после колонки периода и период без слова дают ошибку. `gradeReplacement.ts`, `meshCsv.ts`. Клиенты: AW-18.
- Зачем: найдено при BE-148. Если в МЭШ оценку исправили (3 → 5) или удалили, повторный импорт добавит новую, а старая останется и исказит средний балл. Нужно решение владельца: заменяет ли ведомость все оценки ученика по предмету и периоду.
- Где: `AdminImportMeshGradesUseCase.ts`, `PostgresGradeRepository.ts`
- Готово, когда: после импорта исправленной ведомости оценки ученика по предмету и периоду совпадают с ней; тест на Postgres.
- Размер: small; Риск-флаги: удаление данных; Зависит от: BE-148

## BE-205 Полная ошибка Postgres в серверном логе раскрывает строку с ПДн [x]
- 2026-12-22 · тесты 2766/2766 (2372 без БД, 422 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-202…207) · в лог идут стек, `code`, `constraint` и `table` без `detail`; остальные места → BE-231.
- Зачем: LOW, найдено при ревью BE-144…149. `storageFailure` пишет в лог ошибку pg целиком; её `detail` при нарушении CHECK/UNIQUE содержит строку таблицы (id ученика и оценку, email).
- Где: `src/shared/storageFailure.ts`
- Готово, когда: в лог идут `code`, `constraint`, `table` и текст без `detail`; тест.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: —

## AW-10 Admin-web: показать, сколько оценок уже было импортировано [ ]
- Зачем: найдено при ревью BE-148. Повторный импорт показывает «Успешно импортировано оценок: 0» без объяснения.
- Где: `admin-web/src/components/ImportMeshGradesModal.tsx`
- Готово, когда: выводится `skippedGradesCount` из ответа.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-148

## FL-12 Flutter: срок дедлайна в UTC при отправке и по местному времени при показе [x]
- 2026-12-28 · тесты приложения 680/680 (новые падали на старом коде), `flutter analyze` без ошибок и предупреждений · срок уходит в UTC (`Z`), экраны берут местное время из `Deadline.dueAt`. На устройстве не проверено.
- Зачем: клиентская часть BE-150. Сервер читает строку без смещения как МСК и отвечает в UTC, а экраны показывают `DateTime.parse(dueDate)` без `toLocal()` — время на 3 часа раньше.
- Где: `services/api/deadline_service.dart`, `screens/main/add_deadline_screen.dart`, `deadline_screen.dart`, `widgets/deadline_card.dart`, `widgets/upcoming_deadlines_widget.dart`
- Готово, когда: отправляется `toUtc().toIso8601String()`; все экраны показывают `toLocal()`; тест.
- Размер: small; Риск-флаги: контракт APK; Зависит от: BE-150

## FL-13 Flutter: передавать целевой статус дедлайна [x]
- 2026-12-28 · тесты приложения 680/680 (новые падали на старом коде), `flutter analyze` без ошибок и предупреждений · сервис отправляет `{"status": …}`: повтор запроса ничего не меняет. На устройстве не проверено.
- Зачем: клиентская часть BE-151. Запрос без тела переключает статус, поэтому двойной тап или повтор по таймауту снимает отметку.
- Где: `services/api/deadline_service.dart`, `providers/deadline_provider.dart`
- Готово, когда: `PATCH /deadlines/:id/complete` отправляет `{"status": "COMPLETED" | "PENDING"}`; тест.
- Размер: trivial; Риск-флаги: контракт APK; Зависит от: BE-151

## BE-206 Заявки на выезд: лимит частоты, числа и срока [x]
- 2026-12-22 · тесты 2766/2766 (2372 без БД, 422 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-202…207) · `writeRateLimiter`; не больше 5 непросроченных `PENDING` на ученика (в той же транзакции); выезд до 180 дней, длительность до 100, возвращение в будущем.
- Зачем: MEDIUM, ревью BE-154. У `POST /boarding/leave-request` только общий лимит 100/мин: ученик может подать 100 коротких непересекающихся заявок и вытеснить чужие из списка воспитателя (максимум 100 строк, без `offset`). Возвращение не ограничено сверху (`9999-12-31`): одобренная по невнимательности заявка навсегда даёт «в отъезде».
- Где: `boardingRoutes.ts`, `boardingSchemas.ts`, `PostgresBoardingRepository.createLeaveRequest`
- Готово, когда: есть `writeRateLimiter`; предел активных `PENDING` на ученика проверяется в той же транзакции; ограничены горизонт и длительность; тесты.
- Размер: small; Риск-флаги: security, validation; Зависит от: BE-154

## BE-207 Даты: `T24:00` принимается как полночь следующего дня [x]
- 2026-12-22 · тесты 2766/2766 (2372 без БД, 422 в прогоне `test:pg` на Postgres), tsc и ESLint чистые (общий прогон BE-202…207) · час больше 23 → 400 для дедлайнов и заявок на выезд.
- Зачем: LOW, ревью BE-150. `2026-02-28T24:00` проходит строгий разбор и становится 1 марта.
- Где: `parseSchoolMoment` в `shared/utils/moscowTime.ts`
- Готово, когда: час больше 23 → 400 для дедлайнов и заявок на выезд; тест.
- Размер: trivial; Риск-флаги: validation; Зависит от: —

## BE-208 Нестабильный тест замены учителя по вторникам [x]
- 2026-12-22 · сделано вместе с BE-169 и BE-170: даты расписаний в тесте зафиксированы (`LESSON_DAY`).
- Зачем: LOW, найдено при BE-156 (вторник 2026-12-22). `adminScheduleSubjects.test.ts` создаёт расписание на `new Date()`; в мок-расписании `teacher-2` в этот день недели занят первым уроком, и замена даёт 400 вместо 200.
- Где: `backend/tests/api/adminScheduleSubjects.test.ts`
- Готово, когда: дата теста фиксирована, тест проходит в любой день недели.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-14 Flutter: ошибка начисления баллов Дому не показывается [ ]
- Зачем: LOW, найдено при BE-156. `house_cup_screen.dart` показывает сообщение только при успехе: при 400, 409 (повтор за 60 с) и сбое сети пользователь ничего не видит.
- Где: `flutter/lib/screens/main/house_cup_screen.dart`, `house_provider.dart`
- Готово, когда: неудача показывает понятное сообщение; кнопка недоступна во время отправки.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-156

## BE-209 Заявки: `/requests/assigned` и `/admin/requests` без лимита [x]
- 2026-12-22 · тесты 2781/2781 с Postgres, tsc и ESLint чистые · оба списка принимают `limit` (1…100, по умолчанию 100) и `offset`, неверные → 400; открытые заявки всегда раньше закрытых, закрытые — от новых к старым. Ответ — прежний массив. Дашборд считает показатели по всей истории (`getAll`). Клиенты проверены по коду, не в работе; листание в admin-web → AW-12. `requestOpenFirst.test.ts`; docs: `api_and_interfaces.md`, `endpoint_audit.md`.
- Зачем: LOW, найдено при BE-157. Оба списка отдают всю историю, включая закрытые заявки; сортировка по приоритету, поэтому простой лимит может скрыть открытые заявки за старыми срочными.
- Где: `RequestController.getAssignedRequests`, `AdminController`, `PostgresRequestRepository`
- Готово, когда: открытые заявки всегда идут первыми, есть `limit` ≤ 100 и `offset`; Flutter и admin-web работают; тесты.
- Размер: small; Риск-флаги: ПДн, контракт APK; Зависит от: BE-157

## FL-15 Flutter: открывать из сторис только `https` [ ]
- Зачем: LOW, клиентская часть BE-159. `_launchURL` открывает любую схему (`intent:`, `tel:`); сервер новые такие ссылки не принимает, но записанные раньше остаются.
- Где: `flutter/lib/screens/main/story_viewer_screen.dart`
- Готово, когда: ссылка не `https` не открывается, неразборчивый URL не роняет экран; тест.
- Размер: trivial; Риск-флаги: security; Зависит от: BE-159

## FL-16 Flutter: `null` в статистике профиля показывать как «—» [x]
- Зачем: MEDIUM, клиентская часть BE-165. `UserStats.fromJson` подставляет вместо `null` выдуманные 4.85, 98% и 32, профиль при ошибке загрузки тоже показывает «4.85» и «98%».
- Где: `flutter/lib/models/api_models.dart` (`UserStats`), `flutter/lib/screens/main/profile_screen.dart`
- Готово, когда: `null` и ошибка показываются без чисел (или карточка скрыта); тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-165

## BE-210 Настройки уведомлений: параллельные частичные `PUT` теряют изменение [x]
- 2026-12-22 · тесты 2866/2866 с Postgres, tsc и ESLint чистые · `INotificationRepository.save` заменён на `update(userId, changes)`: один `INSERT … ON CONFLICT DO UPDATE`, непереданные колонки не меняются. Форма ответа прежняя. Docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: LOW, ревью BE-166. Два одновременных `PUT /users/me/notifications` с разными полями читают одно состояние, а запись меняет все колонки. Приложение шлёт все поля сразу, поэтому сейчас не проявляется.
- Где: `UpdateNotificationSettingsUseCase.ts`, `PostgresNotificationPreferencesRepository.save`
- Готово, когда: меняются только переданные поля одним запросом; тест на Postgres.
- Размер: trivial; Риск-флаги: SQL; Зависит от: BE-166

## BE-211 Пересечения уроков: UUID учителя в верхнем регистре обходит проверку [x]
- 2026-12-22 · тесты 2866/2866 с Postgres, tsc и ESLint чистые · `ScheduleCollisionGuard` сравнивает id учителя и исключаемого урока без учёта регистра; урок без учителя ни с кем не пересекается. `ScheduleCollisionTeacherIdCase.test.ts`. Docs не менялись: контракт прежний, исправлен обход уже описанной проверки.
- Зачем: MEDIUM, ревью BE-169 (было и раньше). `ScheduleCollisionGuard` сравнивает `teacherId` с учётом регистра, а Postgres хранит UUID в нижнем: занятого учителя можно назначить второй раз.
- Где: `domain/services/ScheduleCollisionGuard.ts:56`
- Готово, когда: сравнение без учёта регистра; тесты на добавление и замену.
- Размер: trivial; Риск-флаги: validation; Зависит от: BE-169

## BE-212 Уроки: время без ведущего нуля обходит проверку пересечений [x]
- 2026-12-22 · тесты 2866/2866 с Postgres, tsc и ESLint чистые · `TimeSlot.create` приводит время к `HH:MM` и отклоняет неверное; конец не позже начала → 400 при добавлении урока. Уже сохранённые строки читаются как раньше (`TimeSlot.restore`), API отдаёт время без секунд. Тесты `isNow`/`isFinished` больше не зависят от часов. `TimeSlotFormat.test.ts`; docs: `api_and_interfaces.md`.
- Зачем: LOW, ревью BE-169 (было и раньше). `TimeSlot.create` не проверяет формат, а время сравнивается как строки: `9:00` не пересекается с `09:00`.
- Где: `domain/value-objects/TimeSlot.ts`
- Готово, когда: принимается только `HH:MM` или время нормализуется; тесты.
- Размер: trivial; Риск-флаги: validation; Зависит от: —

## BE-213 Замена учителя: комментарий администратора видят ученики [x]
- 2026-12-22 · тесты 2866/2866 с Postgres, tsc и ESLint чистые · комментарий хранится в `lessons.substitution_comment` (миграция `046` переносит старые пометки из ДЗ) и отдаётся полем `substitutionComment` только TEACHER, ADMIN и SUPERADMIN. `substitutionCommentVisibility.test.ts`, `SubstitutionComment.test.ts`; панель → AW-13; docs: `api_and_interfaces.md`, `database.md`, `architecture.md`, `er_diagram.md`.
- Зачем: LOW, ревью BE-170 (было и раньше). Комментарий («болеет») дописывается в `homeworkDescription` и виден всем в расписании и профиле учителя.
- Где: `SubstituteTeacherUseCase.ts`, таблица `lessons`
- Готово, когда: комментарий хранится отдельно и отдаётся только администрации и учителям; тесты.
- Размер: small; Риск-флаги: ПДн, migration; Зависит от: BE-169

## BE-214 Профиль ученика: класс с дефисом и без ищется по-разному [x]
- 2026-12-22 · тесты 2866/2866 с Postgres, tsc и ESLint чистые · сначала ищется класс ровно как в профиле, затем без дефиса, затем по id ученика; проверки доступа не менялись. `UserProfileGroupSchedule.test.ts`; docs: `api_and_interfaces.md`.
- Зачем: LOW, найдено при BE-167. Сначала ищется расписание класса без дефиса (`10А`), затем — по классу из профиля (`10-А`); если есть оба, может показаться не то.
- Где: `GetUserProfileUseCase.ts`
- Готово, когда: класс из профиля имеет приоритет; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-167

## BE-215 Удалить неиспользуемый `IScheduleRepository.update` [x]
- 2026-12-22 · тесты 2892/2892 с Postgres, tsc и ESLint чистые · метод удалён из интерфейса, Postgres-репозитория и мока; docs: блок `IScheduleRepository` в `api_and_interfaces.md` сверен с кодом.
- Зачем: LOW, найдено при BE-169. Метод пересоздаёт все уроки, в `src` его больше никто не вызывает.
- Где: `IScheduleRepository.ts`, `PostgresScheduleRepository.ts`, `MockScheduleRepository.ts`, тесты
- Готово, когда: метода нет, тесты зелёные; блок интерфейса в `api_and_interfaces.md` сверен с кодом.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-169

## BE-216 Сторис: просмотр удалённой записывается в гонке [x]
- 2026-12-22 · тесты 2892/2892 с Postgres, tsc и ESLint чистые · запись просмотра проверяет `deleted_at` под `FOR SHARE`, удалённая в гонке → 404; мок ведёт себя так же; комментарий в `seedDemo.ts` исправлен. `PostgresStoryRepository.test.ts`, `MarkDeletedStoryAsViewed.test.ts`; docs: `database.md`, `api_and_interfaces.md`.
- Зачем: LOW (найдено при BE-179). `markAsViewed` на Postgres не проверяет `deleted_at`: при удалении между чтением и записью просмотр сохранится. Заодно поправить комментарий «без UNIQUE в схеме» в `seedDemo.ts`: после миграции `045` он неверен.
- Где: `PostgresStoryRepository.markAsViewed`, `infrastructure/database/demo/seedDemo.ts`
- Готово, когда: просмотр удалённой сторис не пишется; тест на Postgres.
- Размер: trivial; Риск-флаги: SQL; Зависит от: —

## BE-217 Столовая: добавление блюда в неизвестное меню даёт 400 [x]
- 2026-12-22 · тесты 2892/2892 с Postgres, tsc и ESLint чистые · неизвестное меню → 404 `Menu not found`, в том числе если его удалили между чтением и записью; сбой БД остаётся 500. `adminNotFound.test.ts`, `PostgresCanteenMenuRepository.test.ts`; docs: `api_and_interfaces.md`, `endpoint_audit.md`.
- Зачем: LOW (ревью BE-173). `POST /admin/canteen/items` с неизвестным `menuId` отвечает 400, а `PUT` — 404.
- Где: `AdminController.ts` (добавление блюда)
- Готово, когда: 404 `Menu not found`; API-тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-218 Аудит: удаление урока без `entityId` [x]
- 2026-12-22 · тесты 2892/2892 с Postgres, tsc и ESLint чистые · `entityId` при удалении урока — `lessonId` из URL, остальные маршруты не изменились. `auditCreatedEntityId.test.ts`; docs: `database.md`, `file_catalog.md`.
- Зачем: LOW (ревью BE-181). `DELETE /admin/schedules/:scheduleId/lessons/:lessonId` пишется с пустым `entityId`: id урока есть только в `details.params`, поиск по `entity_id` удаление не находит.
- Где: `presentation/middleware/auditMiddleware.ts` (список параметров URL)
- Готово, когда: `entityId` — `lessonId`; API-тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-219 Пансион: закрывать просроченные `PENDING` [x]
- 2026-12-22 · тесты 2892/2892 с Postgres, tsc и ESLint чистые · одобрение просроченной → 400; `LeaveRequestExpiryWorker` при старте и каждые 15 минут отклоняет просроченные `PENDING` с записью в аудит; список читает `PENDING` страницами, без миграции. `LeaveRequestExpiryWorker.test.ts`, `leaveRequestDecision.test.ts`, `PostgresBoardingRepository.test.ts`; docs: `api_and_interfaces.md`, `SERVER_UPDATE_GUIDE.md`, `file_catalog.md`.
- Зачем: LOW (ревью BE-183). Заявку с прошедшей датой возвращения всё ещё можно одобрить через `PATCH`. Просроченные `PENDING` ничем не закрываются, а список без `status` каждый раз читает все `PENDING` без лимита, поэтому выборка растёт.
- Где: `UpdateLeaveRequestStatusUseCase.ts`, `PostgresBoardingRepository.getLeaveRequests`, фоновый воркер
- Готово, когда: одобрение просроченной → 400; просроченные закрываются автоматически; тест на Postgres с фиксированным временем.
- Размер: small; Риск-флаги: background job, SQL; Зависит от: BE-183

## BE-220 Заявки: `PATCH /requests/:id/status` отвечает 404 до проверки роли [x]
- 2026-12-22 · тесты 2929 с Postgres: 2928 прошли, `SeedDemo` упал по таймауту при параллельном прогоне, отдельно 11/11 (→ BE-235); tsc и ESLint чистые · роль проверяется до разбора ввода и поиска заявки (`managersOnly` в роуте и первая проверка в `UpdateRequestStatusUseCase`): STUDENT и TEACHER получают один и тот же 403, есть заявка или нет. `requestStatusRoleFirst.test.ts`; docs: `api_and_interfaces.md`, `endpoint_audit.md`.
- Зачем: LOW (security-ревью BE-187). Ученик по ответу 404 или 403 узнаёт, существует ли заявка с таким id. После BE-187 право зависит только от роли, поэтому саму заявку для проверки читать не нужно.
- Где: `requestRoutes.ts` (`managersOnly` на PATCH) или `UpdateRequestStatusUseCase.ts` (роль до `getById`)
- Готово, когда: STUDENT и TEACHER получают 403 и для несуществующей заявки; API-тест.
- Размер: trivial; Риск-флаги: RBAC; Зависит от: BE-187

## BE-221 Импорт МЭШ: ненайденный ученик дважды при разном написании класса [x]
- 2026-12-22 · тесты 2929 с Postgres: 2928 прошли, `SeedDemo` упал по таймауту при параллельном прогоне, отдельно 11/11 (→ BE-235); tsc и ESLint чистые · дубли убираются по нормализованным классу и ФИО, в отчёте остаётся первое написание из файла. `GradeImportUnmatched.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: LOW (найдено в BE-186). `unmatchedStudents` собирается по исходному написанию класса: `10А - X` и `10-А - X` — две записи об одном ученике.
- Где: `AdminImportMeshGradesUseCase.ts`
- Готово, когда: один ученик — одна запись; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-186

## BE-222 Санитайзер: нет предела вложенности JSON [x]
- 2026-12-22 · тесты 2929 с Postgres: 2928 прошли, `SeedDemo` упал по таймауту при параллельном прогоне, отдельно 11/11 (→ BE-235); tsc и ESLint чистые · тело глубже 20 уровней (`MAX_BODY_DEPTH`) → 400 `BODY_TOO_DEEP` без стека в логе; самые глубокие схемы роутов — 4 уровня. `sanitizationDepth.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: LOW (ревью BE-193). `sanitizeObject` рекурсивен без предела: тело с вложенностью около 5000 (10 КБ, без авторизации) даёт `RangeError` — 500 и стек в логе, процесс не падает.
- Где: `sanitizationMiddleware.ts`
- Готово, когда: слишком глубокое тело — 400; тест.
- Размер: trivial; Риск-флаги: security; Зависит от: —

## BE-223 CORS: запрещённый Origin получает 500 [x]
- 2026-12-22 · тесты 2929 с Postgres: 2928 прошли, `SeedDemo` упал по таймауту при параллельном прогоне, отдельно 11/11 (→ BE-235); tsc и ESLint чистые · запрещённый `Origin` (и preflight) → 403 `CORS_FORBIDDEN` без стека в логе и без `Access-Control-Allow-Origin`; разрешённые адреса и запросы без `Origin` работают как раньше. `cors.test.ts`; docs: `api_and_interfaces.md`, `file_catalog.md`.
- Зачем: LOW (ревью BE-196). Отказ CORS идёт как необработанная ошибка: 500 вместо 403 и стек в логе.
- Где: `backend/src/infrastructure/config/cors.ts`, `errorHandlerMiddleware.ts`
- Готово, когда: ответ 403 без стека в логе; API-тест.
- Размер: trivial; Риск-флаги: security; Зависит от: —

## BE-224 Моки пользователей и оценок: остальные расхождения с Postgres [x]
- 2026-12-22 · тесты 2929 с Postgres: 2928 прошли, `SeedDemo` упал по таймауту при параллельном прогоне, отдельно 11/11 (→ BE-235); tsc и ESLint чистые · `findAll` ищет только по имени, фамилии и email (каждое поле отдельно, `%` и `_` буквально), `findByRole` сортирует по `last_name, first_name`, `findByStudentAndPeriod` — по `date DESC`. `MockUserRepository.test.ts`, `MockGradeRepository.test.ts`; docs не нужны: поведение API не изменилось.
- Зачем: найдено при BE-194 и BE-195. `MockUserRepository.findAll` ищет ещё по классу, телефону и telegram (Postgres — по имени, фамилии и email); `findByRole` не сортирует по `last_name, first_name`; `MockGradeRepository.findByStudentAndPeriod` не сортирует по `date DESC`.
- Где: `backend/src/infrastructure/database/memory/MockUserRepository.ts`, `MockGradeRepository.ts`
- Готово, когда: поиск и порядок совпадают с Postgres; unit-тесты.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-194, BE-195

## BE-225 Раннер миграций: соединение самой миграции [x]
- 2026-12-22 · тесты 2964/2964 (2509 без БД, 455 на Postgres), tsc и ESLint чистые · `migrationRunner.ts`: обработчик `error` на соединении миграции, сломанное соединение (или с неудачным ROLLBACK) уничтожается, `SET LOCAL statement_timeout`; `LOCK TABLE migrations` и повторная проверка имени закрывают гонку на COMMIT; тесты с настоящим обрывом (`pg_terminate_backend`) и с чужим незавершённым COMMIT; `database.md`. Ревью: `code-reviewer`, `database-reviewer` APPROVE; `query_timeout` пула → BE-236.
- Зачем: LOW, ревью BE-198. У `migrationClient` нет обработчика `error`, а `release()` после сбоя возвращает его в пул; `SET statement_timeout` (5 минут) остаётся на соединении после миграций; обрыв блокировки между проверкой и концом COMMIT не ловится.
- Где: `backend/src/infrastructure/database/migrations/migrationRunner.ts`
- Готово, когда: обрыв не роняет процесс, сломанное соединение уничтожается, таймаут задан через `SET LOCAL`; тесты.
- Размер: small; Риск-флаги: migration; Зависит от: BE-198

## BE-226 Аудит: дождаться записей при остановке сервера [x]
- 2026-12-22 · тесты 2955/2955 (2500 unit и API, 455 integration с Postgres), tsc и ESLint чистые · новый `gracefulShutdown.ts`: воркеры и HTTP → изменяющие запросы и записи аудита → пул, предел 8 с; `stop()` ждёт тик у `LeaveRequestExpiryWorker`, `ServiceDeskSLAWorker` и `BoardingCurfewWorker` (у двух последних та же потеря записей); `trackPendingMutations` учитывает и заявки с выездами, где аудит пишет use case; `SERVER_UPDATE_GUIDE.md`, `features.md`, `file_catalog.md`. Ревью: `code-reviewer`, `security-reviewer` — CRITICAL и HIGH нет, MEDIUM исправлены (повторного круга не было); остаток → BE-237, BE-238.
- Зачем: LOW, ревью BE-199. Запись идёт в фоне после ответа: если в этот момент `shutdown` закрывает пул, действие совершено, а записи нет. Если обработчик завис и не завершил ответ, записи тоже нет.
- Дополнение (MEDIUM, ревью BE-219): `LeaveRequestExpiryWorker.stop()` не ждёт идущий тик. Если остановка попала между закрытием пачки заявок и записью в аудит, до 100 отклонений останутся без записи.
- Где: `auditMiddleware.ts`, `LeaveRequestExpiryWorker.ts`, `main.ts` (`shutdown`)
- Готово, когда: `shutdown` ждёт незавершённые записи аудита и идущий тик воркера до закрытия пула; тест.
- Размер: small; Риск-флаги: security; Зависит от: BE-199

## BE-227 Лог 403: отказ после раннего обрыва не виден [x]
- 2026-12-22 · тесты 2531/2531 (unit и API; 427 тестов на Postgres не запускались — SQL не менялся), tsc и ESLint чистые · `accessDeniedLogger` пишет отказ один раз: при завершении ответа (`onResponseEnded`, вынесен из `auditMiddleware.ts` в отдельный файл) или по `close`; тесты с настоящим обрывом соединения; `api_and_interfaces.md`, `file_catalog.md`. Ревью: `security-reviewer` APPROVE.
- Зачем: LOW, найдено при BE-199. `accessDeniedLogger` читает статус на `close`: если клиент оборвал соединение раньше, чем обработчик поставил 403, отказ в лог не попадёт.
- Где: `backend/src/presentation/middleware/accessDeniedLogger.ts`
- Готово, когда: такой отказ пишется один раз; тест с обрывом соединения.
- Размер: trivial; Риск-флаги: security; Зависит от: BE-199

## BE-228 Вход: время последнего входа не сохраняется [x]
- 2026-12-22 · тесты 2530/2530 (unit и API; 427 тестов на Postgres не запускались — SQL не менялся), tsc и ESLint чистые · удалены `User.updateLastLogin()`, его вызов в `AuthService.login` и тест: время входа нигде не хранится и не читается, вход больше не подменяет `updatedAt` в ответе; `tests/integration/AuthService.test.ts` теперь закрепляет это. Документы: менять нечего, метод и `updatedAt` при входе в них не описаны. Ревью: `security-reviewer` APPROVE.
- Зачем: найдено при BE-201. `AuthService.login` вызывает `user.updateLastLogin()`, но в БД ничего не пишет; тест проходит, потому что мок отдаёт тот же объект.
- Где: `AuthService.ts`, `User.ts`
- Готово, когда: метод удалён вместе с тестом (или время входа сохраняется, если оно нужно).
- Размер: trivial; Риск-флаги: auth; Зависит от: —

## BE-229 Вход: тест, что обрыв соединения не обходит лимит [x]
- 2026-12-22 · тесты без БД 2536/2536 (427 на Postgres пропущены: SQL не менялся), tsc и ESLint чистые · `authAbortedLogin.test.ts`: клиент рвёт сокет, пока сервер ищет учётку; 10 оборванных неудач закрывают учётку с этого IP, 60 — сам IP, на одну меньше порога учётки вход открыт. Код приложения не менялся: поведение было верным. Тест проверен мутацией — возврат попытки при обрыве (`skipFailedRequests`) он ловит. Ревью: сам (trivial). docs: `file_catalog.md`.
- Зачем: LOW, ревью BE-201. Неверный пароль с обрывом до ответа должен оставаться засчитанной попыткой; по ревью это так, но тестом не закреплено.
- Где: `backend/tests/api`
- Готово, когда: тест на настоящем HTTP-сервере с обрывом сокета.
- Размер: trivial; Риск-флаги: auth; Зависит от: BE-201

## BE-230 Заявки: смена приоритета не меняет срок SLA [x]
- 2026-12-22 · тесты 2975/2975 (2519 unit и API, 456 integration с Postgres), tsc и ESLint чистые · `UpdateRequestStatusUseCase` при смене приоритета незакрытой заявки пишет `slaDeadlineAt` от `createdAt` тем же UPDATE; закрытая и закрываемая тем же запросом сохраняют срок; `slaBreached` не снимается; `updateSla` получил `expectedPriority`, чтобы воркер с устаревшей копией не вернул старый срок; `RequestPrioritySla.test.ts` (+11), тест на Postgres (+1). Заявки, у которых приоритет сменили до этой правки, не пересчитываются. Ревью: `code-reviewer` APPROVE, 1 LOW исправлен. Пропущены: BE-39 и BE-47 (зависимости), BE-131 и BE-204 (нужно решение владельца).
- Зачем: найдено при BE-200. `ServiceDeskSLAWorker` берёт уже сохранённый `slaDeadlineAt`, поэтому повышение до URGENT не ускоряет срок.
- Где: `ServiceDeskSLAWorker.ts`, `UpdateRequestStatusUseCase.ts`
- Готово, когда: при смене приоритета срок пересчитывается от создания заявки; тесты.
- Размер: small; Риск-флаги: —; Зависит от: BE-200

## AW-11 Admin-web: форма заявки затирает чужую правку [ ]
- 2026-12-29 · сверка с кодом: исполнитель отправляется, только если его меняли; `status` и `notes` — всегда.
- Зачем: MEDIUM, ревью BE-200. Форма шлёт `status`, `notes` и `assigneeId` целиком: если заявку переназначили, пока форма была открыта, сохранение вернёт старого исполнителя.
- Где: `admin-web/src/App.tsx`, `RequestsView.tsx`
- Готово, когда: отправляются только изменённые в форме поля; `npm run build` и lint чистые.
- Размер: small; Риск-флаги: —; Зависит от: BE-200

## BE-231 Лог: ошибка Postgres с ПДн вне `storageFailure` [x]
- 2026-12-22 · тесты 2987/2987 (unit+api 2531, Postgres 456), tsc и ESLint чистые · новый `shared/describeError.ts` (стек, `code`, `constraint`, `table`, вложенные `cause`/`errors`; без `detail` и `where`); через него пишут ошибку репозитории, воркеры, use case, middleware, раннер миграций, `processErrorHandlers`, `gracefulShutdown`, `scripts/migrate.ts`; ESLint запрещает передавать пойманную ошибку в `console` напрямую (инъецированный `log()` и `logger` правило не видит). `file_catalog.md`. Ревью: `code-reviewer` и `privacy-reviewer` — CRITICAL и HIGH нет, MEDIUM исправлены; остаток → BE-239.
- Зачем: LOW, ревью BE-205. Репозитории (`PostgresUserRepository.ts` и другие), `GetLeaveRequestsUseCase`, `GetBoardingRosterUseCase`, `AwardHousePointsUseCase` и `errorHandlerMiddleware` пишут ошибку pg целиком: `detail` содержит строку таблицы с email и телефоном.
- Где: `src/infrastructure/database/postgres/*`, `errorHandlerMiddleware.ts`, `shared/storageFailure.ts` (`describeCause`)
- Готово, когда: все эти места пишут причину через общую функцию без `detail`; тест.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-205

## BE-232 Заявки на выезд: микрозаявки и общий счётчик частоты [x]
- 2026-12-22 · тесты 2995/2995 (вместе с Postgres), tsc и ESLint чистые · заявка должна длиться не меньше 60 минут от выезда, а если он уже начался — от момента подачи (одной минимальной длительности мало: «с 00:00 до через секунду» её проходит); `writeRateLimiter` считает по `userId` на всех роутах, счётчик между ними общий; `leaveRequestLimits.test.ts` (+8). docs: `api_and_interfaces.md`, `architecture.md`, `file_catalog.md`. Ревью: `code-reviewer` и `security-reviewer` APPROVE; остаток → BE-240. Пропущены: BE-39 и BE-47 (зависимости), BE-129 (клиенты).
- Зачем: LOW, ревью BE-206. Минимальной длительности нет: заявки на миллисекунды сразу истекают и не входят в лимит 5 `PENDING`, занимая список `?status=PENDING`. `writeRateLimiter` считает по IP и общий для всех роутов: за школьным NAT один ученик может вызвать 429 у остальных.
- Где: `CreateWeekendLeaveRequestUseCase.ts`, `rateLimiter.ts`
- Готово, когда: есть минимальная длительность или лимит заявок за сутки; лимит записи считается по `userId`; тесты.
- Размер: small; Риск-флаги: security, validation; Зависит от: BE-206

## AW-12 Admin-web: листание списка заявок [ ]
- Зачем: LOW, ревью BE-209. `/admin/requests` отдаёт не больше 100 заявок за раз, а панель запрашивает одну страницу: старые закрытые заявки (и открытые сверх 100) не видны, «Всего заявок» и счётчики по статусам считаются только по полученным.
- Где: `admin-web/src/App.tsx` (`loadRequestsData`), `admin-web/src/pages/RequestsView.tsx`; для счётчиков нужен общий итог от backend
- Готово, когда: можно загрузить следующие страницы (`offset`); счётчики не выдают страницу за всю историю.
- Размер: small; Риск-флаги: —; Зависит от: BE-209

## AW-13 Admin-web: показывать комментарий к замене из `substitutionComment` [ ]
- Зачем: LOW, найдено при BE-213. Панель сама дописывает `[Замена: …]` к описанию ДЗ на экране, а сервер теперь хранит комментарий отдельно: после перезагрузки страницы он пропадает.
- Где: `admin-web/src/App.tsx` (обработчик замены), `admin-web/src/pages/ScheduleView.tsx`
- Готово, когда: комментарий берётся из `substitutionComment` и виден после перезагрузки; описание ДЗ не меняется.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-213

## BE-233 Заявки на выезд: индекс для `PENDING` и ранний выход воркера [x]
- 2026-12-22 · тесты 2568/2568 без БД (+430 skipped), на Postgres 458/458 (первый прогон 457: проверка плана в новом тесте была слишком строгой, после правки файл прогнан отдельно — 65/65), tsc и ESLint чистые · миграция `047_AddPendingLeaveIndex.sql` (частичный индекс `idx_weekend_leave_pending_created`); `findPending` читает индекс с границы страницы; `closeEndedPendingLeaves` отдаёт `{ closedIds, skippedIds }`, воркер не берёт пропущенные повторно в том же тике и продолжает с остальными; `database.md` (заодно исправлены имена индексов таблицы), `file_catalog.md`. Ревью: `code-reviewer` и `database-reviewer` — APPROVE, остаток LOW → BE-241.
- Зачем: MEDIUM, ревью BE-219. Страницы `PENDING` без ученика читаются полным просмотром таблицы: индекс есть только по `student_id`. LOW: если `SKIP LOCKED` пропустил строку из полной пачки, воркер заканчивает тик, и остальные просроченные ждут 15 минут.
- Где: новая миграция (частичный индекс `(created_at DESC, id) WHERE status = 'PENDING'`), `PostgresBoardingRepository.ts` (`findPending`, `closeEndedPendingLeaves`), `LeaveRequestExpiryWorker.ts`
- Готово, когда: `EXPLAIN` на большой таблице показывает индекс; пропущенная строка не прерывает тик; тесты на Postgres.
- Размер: small; Риск-флаги: migration, SQL; Зависит от: BE-219

## BE-234 Docs: интерфейсы дедлайнов и отзывов по коду [x]
- 2026-12-22 · тесты не запускались (код не менялся), сигнатуры сверены с `domain/repositories` скриптом: 5/5 и 7/7 · блоки `IDeadlineRepository` и `IRatingRepository` в `api_and_interfaces.md` переписаны по коду (`Result`, `update`, `getPendingDeadlines`, `deleteOlderThan`, коды ошибок); `IUserRepository` и `IScheduleRepository` расхождений не имеют.
- Зачем: LOW, найдено при BE-215. Блоки `IDeadlineRepository` и `IRatingRepository` в `api_and_interfaces.md`, похоже, устарели; с кодом не сверялись.
- Где: `docs/api_and_interfaces.md`, раздел 3.1
- Готово, когда: сигнатуры совпадают с `domain/repositories`.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-235 Тесты: `SeedDemo` падает по таймауту при параллельном прогоне [x]
- 2026-12-22 · тесты 2998/2998 с Postgres, пять полных параллельных прогонов подряд зелёные; tsc и ESLint чистые · причина — `DROP DATABASE`: под нагрузкой до ~9 с вместо ~20 мс, в `SeedDemo` он шёл в теле теста с лимитом 15 с. Создание и удаление баз вынесено в хуки с лимитом 180 с; тот же лимит у всех `afterAll`, удаляющих базу (25 наборов: на промежуточном прогоне по этой же причине упал `MigrationsCleanDatabase`). Проверки и общий `testTimeout` не менялись. Ревью — сам (trivial).
- Зачем: найдено при BE-220…224. Полный `npx jest` с `MIGRATION_TEST_DATABASE_URL` запускает наборы параллельно, и тест «без DEMO_MODE падает, а БД остаётся пустой» не укладывается в 15 с; отдельно и в `test:pg` (`--runInBand`) нагрузки нет.
- Где: `backend/tests/integration/SeedDemo.test.ts`
- Готово, когда: полный параллельный прогон с Postgres зелёный несколько раз подряд.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-236 Раннер миграций: `query_timeout` пула короче таймаута миграции [x]
- 2026-12-22 · тесты 3000/3000 (unit+api 2541, Postgres 459), tsc и ESLint чистые · подтверждено тестом: клиент обрывал миграцию по `query_timeout` пула (`Query read timeout`), несмотря на `SET LOCAL statement_timeout`. `migrationRunner.ts`: `LOCK TABLE`, операторы файла и `COMMIT` идут со своим `query_timeout` 310 с — чуть больше серверных 300 с, поэтому долгий запрос отменяет сервер. `database.ts` не менялся: у остальных запросов пула прежние 2 минуты. Ревью `database-reviewer`: CRITICAL, HIGH и MEDIUM нет; LOW (запас по времени в новом тесте) исправлен.
- Зачем: найдено при BE-225. Пул создаётся с `query_timeout: 120000`, поэтому клиент прерывает запрос миграции через 2 минуты, и 5 минут из `SET LOCAL statement_timeout`, похоже, не действуют (ревью: MEDIUM, было и раньше); тестом не проверялось. Ошибка `Query read timeout` не повторяется, а запрос на сервере может продолжаться.
- Где: `backend/src/infrastructure/config/database.ts`, `migrationRunner.ts`
- Готово, когда: запрос миграции может идти до 5 минут при пуле приложения; тест на Postgres с уменьшенными таймаутами.
- Размер: trivial; Риск-флаги: migration; Зависит от: BE-225

## BE-237 Уведомления о дедлайнах: остановка посреди тика [x]
- 2026-12-22 · тесты 3002/3002 с Postgres (+2), tsc и ESLint чистые · `DeadlineNotificationWorker.stop()` ждёт идущий тик, а use case через `shouldStop` не начинает следующий дедлайн — их возьмёт следующий запуск. Расхождение с описанием: после BE-152 порог занимается до отправки, поэтому обрыв грозил не дублем, а потерей напоминания (неудачная отправка не освобождала порог). `SERVER_UPDATE_GUIDE.md`. Ревью — сам (trivial).
- Зачем: LOW, ревью BE-226. `DeadlineNotificationWorker.stop()` не ждёт тик: пуш может уйти, а отметка об отправке — не сохраниться, и после перезапуска придёт дубль (сейчас отправка на моке).
- Где: `backend/src/application/deadline/DeadlineNotificationWorker.ts`
- Готово, когда: `stop()` ждёт идущий тик, как в `ServiceDeskSLAWorker`; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-226

## BE-238 Импорт учёток: аудит при остановке дольше 8 секунд [x]
- 2026-12-22 · тесты 3005/3005 с Postgres (+3), tsc и ESLint чистые · замер 200 учёток на Postgres: импорт 4–5 с, при одном потоке bcrypt 16–20 с (дольше срока), 201 запись аудита ~0,4 с. Запись об учётке пишется сразу после её создания (`onUserCreated` → `recordAuditCreated`), итоговая — после ответа, как раньше; срок остановки не менялся. Остаётся окно между созданием учётки и её записью (до 4 учёток при принудительном завершении). Ревью `code-reviewer` и `security-reviewer`: CRITICAL, HIGH и MEDIUM нет; LOW (исключение в одной строке пачки: соседние учётки записывались как `FAILED`) исправлен, второй LOW → BE-243. docs: `SERVER_UPDATE_GUIDE.md`, `api_and_interfaces.md`, `features.md`, `file_catalog.md`.
- Зачем: LOW, ревью BE-226. Импорт до 200 учёток пишет аудит в конце; если остановка сервера попала на него и он не уложился в 8 с, учётки созданы, а записей нет или только часть. Время импорта не замерялось.
- Где: `AdminBatchImportUsersUseCase.ts`, `auditMiddleware.ts`, `gracefulShutdown.ts`
- Готово, когда: замерен импорт 200 учёток; если он дольше срока — аудит пишется по мере создания или срок остановки увеличен согласованно (`stop_grace_period`, `processErrorHandlers`).
- Размер: small; Риск-флаги: security; Зависит от: BE-226

## BE-239 Лог: значения из запроса и строк таблицы в тексте ошибки Postgres [x]
- 2026-12-22 · тесты 3020/3020 с Postgres (+15), tsc и ESLint чистые · `describeError.ts`: у ошибок pg класса `22` всё от первой кавычки до последней заменено на `"…"` в тексте и в стеке (кавычки внутри значения Postgres не экранирует); новый `describeMessage()` — его же используют раннер миграций и `DataRetentionWorker` (писал сырой `err.message`, в бэклоге не был назван). Значения без кавычек не скрываются (`date field value out of range: 2026-13-45` у `make_date`). Ревью — сам (trivial). Ручные скрипты → BE-244. docs: `file_catalog.md`. BE-39 и BE-47 пропущены: зависят от BE-01 и BE-44.
- Зачем: LOW, ревью BE-231. Сам текст ошибки pg бывает со значением: `invalid input syntax for type uuid: "…"`, `invalid input value for enum`; при конвертации в миграции — значение из строки. Конкретный маршрут, где так утекают ПДн, не искали.
- Где: `src/shared/describeError.ts`, `migrationRunner.ts` (`errorMessage(stmtError)`)
- Готово, когда: для ошибок pg класса `22` значение в кавычках в логе скрыто, причина понятна; тест.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: BE-231

## BE-240 Общий лимит 100/мин на IP: один ученик закрывает API всей школе [x]
- 2026-12-22 · тесты 3028/3028 (вместе с Postgres), tsc и ESLint чистые · с действительным токеном (подпись и срок, без БД) — 100/мин на `userId` и версию пароля, без токена или с неверным — 300/мин на IP; лимит перенесён из `rateLimiter.ts` в `presentation/middleware/generalRateLimiter.ts` (нужен общий разбор заголовка); `generalRateLimit.test.ts` (+8). docs: `api_and_interfaces.md`, `architecture.md`, `file_catalog.md`. Ревью: `code-reviewer` и `security-reviewer` APPROVE; LOW (украденный токен расходовал лимит владельца после смены пароля) исправлен, остаток → BE-245. Пропущены: BE-39 и BE-47 (зависимости), BE-129 (клиенты).
- Зачем: MEDIUM, ревью BE-232 (было и раньше). `generalRateLimiter` стоит до аутентификации и считает по IP: за школьным NAT больше 100 запросов в минуту от одного ученика (или обычная работа класса) дают 429 всем.
- Где: `backend/src/main.ts`, `backend/src/infrastructure/config/rateLimiter.ts`
- Готово, когда: запросы с действительным токеном считаются по `userId`, без токена или с неверным — по IP; порог по IP учитывает школьный NAT; тесты.
- Размер: small; Риск-флаги: security, auth; Зависит от: BE-232

## BE-241 Заявки на выезд: курсор страниц зависит от `DateStyle` [x]
- 2026-12-23 · тесты 3030/3030 (вместе с Postgres), tsc и ESLint чистые · курсор `findPending` — ISO-текст в UTC с микросекундами (`to_char`) вместо `created_at::text`; тест на Postgres с `German` + `Asia/Kolkata` (до правки чтение зацикливалось) и unit-тест `stop()` при полностью пропущенной пачке (+2). Docs не менялись: API, схема и поведение при `ISO` прежние. Ревью — сам (trivial). Пропущены: BE-39 и BE-47 (зависимости), BE-49, BE-91 и BE-129 (клиенты).
- Зачем: LOW, ревью BE-233 (было и раньше). Курсор `findPending` — `created_at::text`; при нестандартном `DateStyle` сервера (проверено: `German` + `Asia/Kolkata`) время разбирается обратно неверно, и чтение страниц зацикливается. При `ISO` по умолчанию проблемы нет.
- Где: `backend/src/infrastructure/database/postgres/PostgresBoardingRepository.ts` (`findPending`)
- Готово, когда: курсор не зависит от настроек сессии и сохраняет микросекунды; тест на Postgres с другим `DateStyle`. Заодно тест: `stop()` прерывает тик, в котором все заявки пачки пропущены (`LeaveRequestExpiryWorker`).
- Размер: trivial; Риск-флаги: SQL; Зависит от: BE-233

## BE-242 Тесты: `authRateLimit` близко к таймауту при параллельном прогоне [x]
- 2026-12-23 · тесты 3030/3030 с Postgres (без новых), tsc и ESLint изменённого файла чистые · причина подтверждена замером: одно сравнение bcrypt — ~55 мс, в тесте их до 100+ подряд. Последовательные циклы запоминают настоящий результат bcrypt для пары «хеш + пароль»; параллельные тесты идут на полном bcrypt, проверки не менялись. Самый долгий тест набора в полном прогоне — 1,4 с. docs не нужны: изменён только тест. Ревью — сам (trivial).
- Зачем: LOW, найдено при BE-235. В полном параллельном прогоне отдельные тесты идут 7–13 с при лимите 15 с; падений не было. Вероятная причина — много последовательных bcrypt-проверок, не замерялось.
- Где: `backend/tests/api/authRateLimit.test.ts`
- Готово, когда: в полном прогоне самый долгий тест набора укладывается в ~5 с без ослабления проверок.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-243 Создание учётки: неизвестный исход INSERT остаётся без записи в аудите [x]
- 2026-12-23 · тесты 3036/3036 с Postgres (+6), tsc и ESLint чистые · воспроизведено на Postgres: `query_timeout` клиента сработал, INSERT зафиксировался позже. Если `save` вернул ошибку (кроме занятого email), id сразу пишется в серверный лог и записью `UNCONFIRMED_CREATE_USER` в журнал — для одиночного создания и импорта; ответы API не менялись. Такая запись возможна и без учётки (БД отвергла INSERT): проверять по id. Остаётся окно, если процесс убит между фиксацией и записью в лог. `api_and_interfaces.md`, `features.md`, `file_catalog.md`. Ревью: `code-reviewer` — замечаний к коду нет; `security-reviewer` — CRITICAL и HIGH нет, MEDIUM (id попадал в лог только после журнала) исправлен через тест; остаток → BE-246.
- Зачем: LOW, ревью BE-238 (было и раньше). Если соединение оборвалось или сработал `query_timeout` уже после фиксации в БД, `save` возвращает ошибку: учётка есть, а записи с её id нет — только итоговая запись запроса. Тестом не воспроизводилось.
- Где: `backend/src/infrastructure/database/postgres/PostgresUserRepository.ts` (`save`), `AdminCreateUserUseCase.ts`
- Готово, когда: запись аудита создаётся в одной транзакции с учёткой либо id учётки с неизвестным исходом попадает в журнал; тест на Postgres.
- Размер: small; Риск-флаги: security; Зависит от: BE-238

## BE-244 Ручные скрипты печатают ошибку pg целиком и ПДн [x]
- 2026-12-23 · тесты 3042/3042 с Postgres (+6), tsc и ESLint чистые · `check-db` показывает число учёток по ролям и наличие демо-учётки, без email и хеша; ошибки в `check-db.ts` и `force-migrate` — через `describeError`, при сбое код выхода 1 (раньше 0). Так же исправлены скомпилированные копии `.js`: `check-db.js` запускается без ts-node и печатает только код ошибки. `file_catalog.md`. Ревью — сам (trivial). Остальные скрипты → BE-247. Пропущены: BE-39 и BE-47 (зависимости), BE-49, BE-91 и BE-129 (клиенты).
- Зачем: LOW, найдено при BE-239. `force-migrate.ts` и `check-db.ts` выводят `error.message` и всю ошибку через `.catch(console.error)` — вместе с `detail`; `check-db.ts` ещё печатает email всех учёток и начало хеша пароля. ESLint `scripts/` не проверяет.
- Где: `backend/scripts/force-migrate.ts`, `backend/scripts/check-db.ts`
- Готово, когда: ошибки идут через `describeError`; email и хеш не печатаются (или скрипты удалены вместе с BE-44).
- Размер: trivial; Риск-флаги: ПДн; Зависит от: BE-239

## BE-245 Вход: один ученик за школьным NAT закрывает вход всей школе [x]
- 2026-12-23 · тесты 3097/3097 с Postgres (общий прогон BE-245…247), tsc и ESLint чистые · учётки, в которые с этого адреса уже входили (30 дней), не закрываются лимитом 60 неудач на IP: у них отдельный порог 300 / 5 мин; пороги 10 на пару и 50 на email прежние. `POST /auth/login` без токена с несжатым телом до 4 КБ выведен из общего лимита 300/мин на IP, взамен — 100 любых входов в минуту на пару email + IP. Остаётся: первый вход с адреса при исчерпанном лимите закрыт; 300 неудач за 5 минут по 30+ доверенным учёткам закрывают вход и доверенным; перезапуск забывает доверенные адреса. `loginTrustedAddress.test.ts`, `generalRateLimit.test.ts`; `api_and_interfaces.md`, `architecture.md`, `file_catalog.md`. Ревью: `security-reviewer` и `code-reviewer` — две HIGH (gzip обходил предел тела; отказы 429 по одной учётке расходовали порог 300) исправлены через тесты, повторного ревью не было; остаток → BE-248. После коммита автоматическая проверка нашла ещё одно (MEDIUM): запросы без пароля с доверенным email расходовали порог 300 — исправлено отдельным коммитом с тестом.
- Зачем: LOW, ревью BE-240 (было и раньше). 60 неудачных входов за 5 минут с одного IP (`createLoginIpLimiter`) или 300 запросов в минуту без токена дают 429 на вход всем за этим адресом. Уже вошедших не задевает.
- Где: `backend/src/infrastructure/config/rateLimiter.ts`, `backend/src/presentation/middleware/generalRateLimiter.ts`
- Готово, когда: исчерпанный лимит по IP не закрывает вход в учётки, в которые с этого адреса уже входили (как `TrustedLoginStore`, BE-202), либо риск письменно принят; подбор по-прежнему ограничен; тесты.
- Размер: small; Риск-флаги: security, auth; Зависит от: BE-240

## BE-246 Аудит: при сбое записи в логе нет действия и id [x]
- 2026-12-23 · тесты 3097/3097 с Postgres (общий прогон BE-245…247), tsc и ESLint чистые · строка о сбое: `action=… entityId=…` и ошибка через `describeError`; email, IP и детали не пишутся. `AuditLogging.test.ts` (+5). Docs не менялись: лог там не описан. Ревью: `code-reviewer` — замечаний нет.
- Зачем: LOW, ревью BE-243 (было и раньше). Если запись в журнал не удалась, в серверный лог идёт только текст ошибки. При импорте id созданной учётки тогда не остаётся нигде: в ответе только email и пароль.
- Где: `backend/src/presentation/middleware/auditMiddleware.ts` (`recordEntry`)
- Готово, когда: строка лога о сбое содержит `action` и `entityId` (без ПДн); тест.
- Размер: trivial; Риск-флаги: security; Зависит от: BE-243

## BE-247 Остальные ручные скрипты печатают ошибку pg целиком [x]
- 2026-12-23 · тесты 3097/3097 с Postgres (общий прогон BE-245…247), tsc и ESLint чистые · в `.ts` — `describeError`, в `.js` — только код; у всех скриптов `scripts/` обработаны отказ точки входа и событие `error` пула, при сбое код выхода 1. Новый `ManualScriptsErrorOutput.test.ts` проверяет текст всех скриптов; `run-single-migration` и `test-connection` запускаются на временной БД. `force-unlock`, `unlock-migrations` и три `.js` с зашитым адресом БД не запускались (адрес и пароль по умолчанию — BE-44). Docs не менялись. Ревью — сам (trivial).
- Зачем: LOW, найдено при BE-244. `force-unlock.ts`, `run-single-migration.ts`, `test-connection.ts` и `unlock-migrations.ts` передают в `console.error` всю ошибку вместе с `detail`; `add-user-id-column.js`, `create-new-tables.js` и `seed-schedules.js` печатают `error.message`.
- Где: `backend/scripts/*.ts`, `backend/scripts/*.js`
- Готово, когда: ошибки в `.ts` идут через `describeError`, в `.js` печатается только код (или скрипты удалены вместе с BE-44); тест.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: BE-244

## BE-248 Вход: запасной потолок запросов на IP [x]
- 2026-12-23 · тесты 3110/3110 с Postgres, tsc и ESLint чистые · короткий `POST /auth/login` без токена — до 3000 в минуту на IP до разбора тела; неудачи — не больше чем в 100 разных доверенных учёток за 5 минут с одного IP (`LoginProbeStore`), сверх предела учётка идёт по обычному лимиту 60, в логе одна строка `[LOGIN_PROBE_LIMIT]` за окно. Первая версия считала любые email, и 300 выдуманных закрывали вход всем за адресом — исправлено вторым коммитом; третий (`55d5cb8`) убрал заголовки `RateLimit-*`, выдававшие доверие. Остаётся: 100 учёток за окно по-прежнему различимы (401 или 429) — перебор замедлен, а не исключён; полностью закрывает только токен устройства (правки клиентов). `loginProbeLimits.test.ts`, `LoginProbeStore.test.ts`; `api_and_interfaces.md`, `architecture.md`, `file_catalog.md`. Ревью: `security-reviewer` и `code-reviewer` — CRITICAL и HIGH нет, замечания исправлены. Пропущены: BE-49, BE-91, BE-129, FL-*, AW-* (клиенты).
- Зачем: MEDIUM, ревью BE-245. Короткий битый JSON на `/api/auth/login` отклоняет парсер до лимитов входа, отказы 429 тоже не ограничены: растёт лог. Верные входы ограничены только парой email + IP: k известных учёток дают 100·k проверок bcrypt в минуту с одного адреса. Ещё (MEDIUM, проверка коммита BE-245): при исчерпанном лимите по IP ответ 401 вместо 429 выдаёт, что с этого адреса в учётку уже входили, и число таких проб по разным email не ограничено.
- Где: `backend/src/presentation/middleware/generalRateLimiter.ts` (или `limit_req` в nginx)
- Готово, когда: у входа есть высокий потолок на IP до разбора тела (например, 3000/мин); пробы разных email с одного адреса ограничены или ответы не различаются (для этого доверие нужно не по IP, а по подписанному токену устройства — понадобятся правки клиентов); тест.
- Размер: small; Риск-флаги: security, auth; Зависит от: BE-245

## BE-249 README: нет файлов скриншотов [x]
- 2026-12-23 · только документация, тесты не нужны · раздел со скриншотами убран из `README.md`; список нужных кадров остался в `docs/screenshots/README.md`. Ревью: `code-reviewer` — битых ссылок на раздел нет.
- Зачем: LOW, найдено при BE-47. `README.md` показывает 9 картинок из `docs/screenshots/`, которых там нет: на GitHub видны битые изображения.
- Где: `README.md`, `docs/screenshots/`
- Готово, когда: скриншоты добавлены (без ПДн) или раздел убран.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-250 Дашборд показывает выдуманные значения [x]
- 2026-12-24 · тесты 3632/3632 с Postgres, tsc и ESLint чистые · DAU — по сессиям за сегодня; CSI, SLA и пансион без данных — `null`; посещаемость, столовая, МЭШ, задержка, аптайм и график недели не измеряются — `null`. Источник и период — в `sources`.
- Аудит W3 (P1) · Для GET /admin/dashboard согласовать определения DAU, посещаемости, заказов и доступности сервисов. Заменить константы и доли от числа учеников фактическими агрегатами. Отдавать источник, период и признак доступности каждой серии. При недоступности возвращать null, сохранять фактический ноль. Проверить контракт на пустых данных, нуле и отказе репозитория.
- Зачем: MEDIUM, ревью BE-116. Без данных подставляются CSI 4.88, посещаемость 96.4, пансион 98.6; синхронизация МЭШ и задержка API тоже не измеряются. Администратор принимает их за настоящие.
- Где: `AdminGetDashboardStatsUseCase.ts`, карточки дашборда в admin-web
- Готово, когда: значения без источника приходят как `null` и не выдумываются; проверено, что admin-web на `null` не падает; тест.
- Размер: small; Риск-флаги: контракт admin-web; Зависит от: —

## BE-251 Push-уведомления [ ] — ждёт решения
- Зачем: владелец хочет push, сервис выберет позже (BE-176). Сейчас отправка идёт в `MockPushNotificationService`.
- Где: `IPushNotificationService`, Flutter
- Готово, когда: владелец выбрал сервис (FCM, RuStore или другой); токены устройств хранятся и удаляются вместе с сессией; отправка настоящая.
- Размер: large; Риск-флаги: ПДн, внешняя интеграция; Зависит от: BE-176, решение владельца

## BE-252 Ученик видит, кто исполняет его заявку [x]
- 2026-12-24 · решение владельца: скрыть · `GET /api/requests` не отдаёт `assigneeId` автору без прав персонала; `requestAssigneeHidden.test.ts`.
- Зачем: MEDIUM, privacy-ревью BE-131. `GET /api/requests` отдаёт автору заявки `assigneeId`, а справочник по нему — имя и email сотрудника.
- Где: `RequestController.ts`, `PostgresRequestRepository.ts`
- Готово, когда: владелец решил, должен ли ученик знать исполнителя; если нет — поле скрыто, API-тест.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: решение владельца

## BE-253 Пансион: выборки растут вместе с историей [x]
- 2026-12-24 · тесты 3634/3634 с Postgres, tsc и ESLint чистые · миграция `057`: индекс `(student_id, check_in_time DESC)` вместо `(student_id)` и частичный индекс одобренных выездов по дню возвращения; прошедшие выезды из базы не читаются.
- Зачем: LOW, ревью БД BE-137. У `boarding_checkins` нет индекса `(student_id, check_in_time DESC)`; реестр при каждом открытии читает все одобренные выезды за всё время.
- Где: новая миграция, `PostgresBoardingRepository.ts:43-50, 245-278`
- Готово, когда: последняя отметка ученика читается по индексу, выборка выездов ограничена по времени; тест на Postgres.
- Размер: small; Риск-флаги: migration; Зависит от: —

## BE-254 Фото профиля целиком в списках пользователей [x]
- 2026-12-24 · тесты 3626/3626 с Postgres, tsc и ESLint чистые · списки, `findByRole` и проверка сессии не читают `avatar_url`, отдают `hasAvatar`; картинка — `GET /users/:id/avatar`. Старые APK в списке показывают инициалы.
- Зачем: MEDIUM, ревью безопасности BE-184. Справочник отдаёт до 100 записей с фото до 200 000 символов — до 20 МБ на ответ любому вошедшему; `/admin/users` — до 500 записей. `findByRole` грузит фото всех учеников при импорте оценок.
- Где: `SearchUsersDirectoryUseCase.ts:8,98`, `PostgresUserRepository.ts:120`
- Готово, когда: списки и `findByRole` не читают `avatar_url`, фото отдаёт отдельный маршрут с кешем; старые APK без фото в списке не падают.
- Размер: small; Риск-флаги: контракт APK, ПДн; Зависит от: BE-184

## BE-255 Фото профиля: проверять содержимое файла [x]
- 2026-12-24 · тесты 3612/3612 с Postgres, tsc и ESLint чистые · сигнатура PNG, JPEG, WebP и GIF сверяется с типом, стороны до 4096 пикселей (`avatarImage.ts`). Уже сохранённые фото не перепроверяются.
- Зачем: LOW, ревью безопасности BE-184. Под `image/png` проходят любые байты, в том числе картинка с огромными размерами.
- Где: `domain/validation/userSchemas.ts`
- Готово, когда: сигнатура файла совпадает с типом, размеры из заголовка ограничены; тесты.
- Размер: small; Риск-флаги: validation; Зависит от: BE-184

## BE-256 Урок: нет маршрута правки ДЗ [x]
- 2026-12-24 · тесты 3661/3661 с Postgres, tsc и ESLint чистые · `PATCH /admin/schedules/lessons/:id/homework`; добавление и удаление урока пересчитывают срок предыдущего ДЗ; отметка ученика пишет только статус; после сбоя достаточно повторить PATCH (`deadlines: null`).
- Зачем: MEDIUM, найдено при BE-153. ДЗ задаётся только при создании урока (`POST /api/admin/schedules/lessons`): исправить или убрать его нельзя, поэтому обновление дедлайнов готово, но недостижимо. Срок не пересчитывается, если следующий урок добавили позже.
- Где: `adminRoutes.ts`, `IScheduleRepository`, `AutoHomeworkSyncUseCase.ts` (после записи вызвать `execute(lessonId)`)
- Готово, когда: есть `PATCH` ДЗ урока с проверкой ролей и аудитом; дедлайны обновляются и удаляются; добавление и удаление урока пересчитывают сроки предыдущего ДЗ этого предмета; смена статуса учеником пишет только статус, а не весь дедлайн (`PostgresDeadlineRepository.ts:119`, иначе откатит правку); сбой синхронизации можно повторить; тесты.
- Размер: small; Риск-флаги: RBAC, новый маршрут; Зависит от: BE-153

## BE-257 Мелкие остатки ревью сессий и уведомлений [x]
- 2026-12-24 · тесты 3645/3645 с Postgres, tsc и ESLint чистые · сессия пишется, только если пароль и роль те же, иначе вход проверяется заново; порог напоминания занимается вместе с проверкой срока; миграция `058`: решения по выезду без уведомления досылает `LeaveRequestExpiryWorker`. Уведомления о смене учителя не повторяются.
- Зачем: LOW, ревью BE-164 и BE-176. Вход одновременно со сменой пароля оставляет в списке мёртвую сессию (доступа она не даёт). Перенос срока дедлайна во время тика воркера может потерять одно напоминание. Уведомление о выезде или смене учителя после сбоя БД не повторяется.
- Где: `PostgresSessionRepository.ts` (`insertSession`), `ProcessDeadlineNotificationsUseCase.ts`, `LeaveRequestExpiryWorker.ts`
- Готово, когда: сессия создаётся, только если пароль и роль не изменились; порог напоминания занимается вместе с проверкой срока; решения по выезду без уведомления досылаются; тесты на Postgres.
- Размер: small; Риск-флаги: auth, background job; Зависит от: BE-164, BE-176

## BE-258 Пансион: в заявлениях на выезд нет имени ученика [x]
- 2026-12-23 · тесты 3567/3567 с Postgres, tsc и ESLint чистые · `GET /boarding/admin/leave-requests` отдаёт `studentName`; имена читаются одним запросом, у удалённой учётки поля нет.
- Зачем: HIGH, найдено в браузере. Панель ждёт `studentName` и без него показывает id ученика: понять, кому одобряют выезд, нельзя.
- Где: `GetLeaveRequestsUseCase.ts`, `PostgresBoardingRepository.ts`
- Размер: trivial; Риск-флаги: ПДн (только персонал пансиона); Зависит от: —

## BE-260 Старая схема сервера ломает запросы [x]
- 2026-12-23 · тесты 3574/3574 с Postgres (+7), tsc и ESLint чистые · миграция `056`, порядок приёмов пищи сравнивается как текст (`PostgresCanteenMenuRepository.getByDate`).
- Зачем: HIGH, найдено сверкой колонок сервера с чистой базой. На сервере падали: `seed:demo` и сторис без картинки (`stories.image_url NOT NULL`), просмотр сторис (`story_views.id` без значения по умолчанию), меню на день (`meal_type` — enum), объявление без полного текста, стирание автора сторис.
- Где: `056_AlignServerSchema.sql`, `tests/integration/postgres/ServerSchemaDrift.test.ts`
- Оставлено: `announcements.date` на сервере — DATE (время публикации дня не хранится), `lessons.room_id` и `schedules.user_id` не используются.
- Размер: small; Риск-флаги: миграция; Зависит от: —

## BE-259 Признак проживания в пансионе не работает [x]
- 2026-12-24 · тесты 3588/3588 с Postgres, tsc и ESLint чистые · признак читается всеми выборками `PostgresUserRepository`, принимается при создании, правке и импорте только для STUDENT, снимается при смене роли, виден в аудите. Галочка в панели — AW-28.
- Зачем: HIGH, найдено при разборе аудита интерфейса. `isBoarding` есть в базе и в ответе API, но `PostgresUserRepository` его не читает: API всегда отвечает `false`, и карточка отметки на главной не видна никому. Поставить признак тоже негде: создание, правка и импорт учёток его не принимают. Если скрыть «Пансион» по нему сейчас, раздел пропадёт у всех.
- Где: `PostgresUserRepository.ts` (`mapRowToUser`), `domain/validation/userSchemas.ts`, создание и правка пользователя в `application/admin`; admin-web — флажок в форме пользователя
- Готово, когда: API отдаёт признак из базы; ADMIN и SUPERADMIN меняют его только у STUDENT, изменение пишется в аудит; сам ученик изменить его не может; тесты.
- Размер: small; Риск-флаги: RBAC, ПДн; Зависит от: —

## AW-28 Admin-web: галочка «Живёт в пансионе» [x]
- 2026-12-24 · «Живёт в пансионе» в формах создания и правки только при роли STUDENT, прежнее значение читается из списка; panel.browser.mjs.
- Зачем: HIGH, BE-259. Backend принимает `isBoarding` в `POST`, `PUT` и `PATCH /admin/users` и в импорте, поставить его в панели негде.
- Где: форма создания и правки пользователя, `types.ts`
- Готово, когда: галочка видна только при роли STUDENT, отправляет `isBoarding`, прежнее значение читается из списка; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-259

## AW-29 Admin-web: фото в списке пользователей [x]
- 2026-12-24 · видимые строки грузят GET /users/:id/avatar через apiClient, object URL освобождаются, сбой — инициалы без всплывающей ошибки; panel.browser.mjs.
- Зачем: MEDIUM, BE-254. `GET /admin/users` больше не отдаёт `avatarUrl`: в таблице вместо фото инициалы.
- Где: `UsersView.tsx:251`, `types.ts`
- Готово, когда: при `hasAvatar` видимые строки загружают `GET /users/:id/avatar` через `apiClient` (токен нужен, прямой `<img src>` не подойдёт), object URL освобождаются; тест.
- Размер: small; Риск-флаги: —; Зависит от: BE-254

## FL-34 Flutter: фото в справочнике [x]
- 2026-12-24 · признак hasAvatar, фото загружается для видимых строк и хранится в памяти 5 минут, при ошибке инициалы
- Зачем: MEDIUM, BE-254. `GET /users/directory` больше не отдаёт `avatarUrl`: в списке инициалы, в карточке фото есть (`/profile`).
- Где: `people_directory_screen.dart`, `profile_avatar.dart`, модель пользователя
- Готово, когда: при `hasAvatar` видимые строки загружают `GET /users/:id/avatar` через общий Dio с кешем в памяти; ошибка — инициалы; тест.
- Размер: small; Риск-флаги: —; Зависит от: BE-254

## AW-30 Admin-web: подпись «Расчётные показатели» неверна [x]
- 2026-12-24 · «Активных сегодня» с долей, SLA, средняя оценка, пансион; null — «нет данных», несобираемое перечислено по sources; panel.browser.mjs.
- Зачем: MEDIUM, BE-250. DAU теперь считается по сессиям, заказов столовой нет (`null`), а панель пишет «Оценка по числу учеников — 88% и 74%».
- Где: `DashboardView.tsx:83-88`, `DashboardMetrics` в `types.ts` (поля стали `number | null`)
- Готово, когда: подпись «Активных сегодня» с долей из `dauPercentage`, строка о заказах убрана, `null` показывается как «нет данных» по `sources`; тест.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-250

## AW-31 Admin-web: правка ДЗ урока [x]
- 2026-12-24 · «Изменить ДЗ» и «Добавить ДЗ» у урока, «Убрать ДЗ»; при deadlines: null окно остаётся с кнопкой «Повторить»; panel.browser.mjs.
- Зачем: MEDIUM, BE-256. Маршрут `PATCH /admin/schedules/lessons/:id/homework` готов, формы в панели нет.
- Где: экран расписания, `src/api/client.ts`
- Готово, когда: ДЗ урока можно изменить и убрать; при `deadlines: null` видно, что дедлайны не обновились, и есть повтор; тест.
- Размер: small; Риск-флаги: —; Зависит от: BE-256

## BE-261 Возврат выполненного дедлайна не подтягивает новое ДЗ [ ]
- Зачем: LOW, ревью BE-256. Ученик выполнил ДЗ, затем текст или срок изменили, ученик снял отметку: у него старый текст и срок до следующей правки урока.
- Где: `DeadlineService.setCompletion`, `AutoHomeworkSyncUseCase.ts`
- Готово, когда: возврат в `PENDING` дедлайна из ДЗ запускает `syncLessonHomework` этого урока; тест на Postgres.
- Размер: small; Риск-флаги: —; Зависит от: BE-256

## BE-262 Профиль отдаёт непроверенные старые фото [ ]
- Зачем: LOW, ревью BE-255. `GET /users/:id/profile` и `/users/me` отдают фото, сохранённые до проверки размеров; `/users/:id/avatar` такие уже скрывает.
- Где: `GetUserProfileUseCase.ts`, `User.toJSON`
- Готово, когда: небезопасное сохранённое фото не отдаётся ни одним маршрутом; данные без решения владельца не удаляются; тест.
- Размер: small; Риск-флаги: —; Зависит от: BE-255

## AW-14 Admin-web: просмотры сторис из `viewCount` [x]
- 2026-12-23 · Панель и демоданные перешли на `viewCount`. Тест рендера проверяет 42 и 0 при одном ID в обоих ответах. Прошли 6 тестов и сборка.
- Зачем: HIGH, BE-97. Панель считает `viewedBy.length` и с новым backend покажет 0 или 1.
- Где: `StoriesView.tsx:237`, `types.ts:199`
- Готово, когда: показывается `viewCount ?? 0`; в типе есть `viewed` и `viewCount`, нет `author`. Выкладывать вместе с backend.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-97

## AW-15 Admin-web: автор отзыва только для SUPERADMIN [ ]
- Зачем: LOW, BE-57. Для ADMIN `userId` не приходит, в колонке «Аноним».
- Где: `RatingsView.tsx:33-39,177`, `types.ts:96`
- Готово, когда: `userId` необязателен, для ADMIN колонки нет; после этого подпись «Аноним» можно убрать из backend.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-57

## AW-16 Admin-web: история комментариев заявки [ ]
- Зачем: MEDIUM, BE-131. Панель показывает только последний комментарий.
- Где: `RequestsView.tsx:188`
- Готово, когда: карточка заявки читает `GET /requests/:id/comments`, есть загрузка и ошибка.
- Размер: small; Риск-флаги: —; Зависит от: BE-131

## AW-17 Admin-web: помета «вне кампуса» в реестре пансиона [ ]
- Зачем: MEDIUM, BE-137.
- Где: `types.ts:221`, `BoardingView.tsx:219`
- Готово, когда: `campusPresence` показан у отметки, `UNKNOWN` не выглядит нарушением.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-137

## AW-18 Admin-web: предпросмотр импорта МЭШ и удалённые оценки [ ]
- Зачем: MEDIUM, BE-204. Предпросмотр выбирает разделитель построчно и расходится с сервером; число удалённых оценок не показано. Фото `data:image` в карточке пользователя тоже проверить (BE-184).
- Где: `ImportMeshGradesModal.tsx:67,89,150`
- Готово, когда: разделитель один на файл, показан `removedGradesCount`, есть предупреждение, что импорт заменяет оценки.
- Размер: small; Риск-флаги: —; Зависит от: BE-204

## FL-17 Flutter: не показывать блок ДЗ сотрудникам STAFF [ ]
- Зачем: LOW, BE-96. Без полей ДЗ экраны пишут, что задания нет, — это неверно.
- Где: `schedule_screen.dart:536` (экран урока исправлен в FL-53)
- Готово, когда: у STAFF блока ДЗ нет.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-96

## FL-18 Flutter: обещание анонимности отзывов [x]
- 2026-12-24 · текст утвердил владелец: «Учителя и другие ученики не увидят, кто написал отзыв», RU и EN
- Зачем: MEDIUM, BE-57. Экран обещает полную анонимность, но SUPERADMIN видит автора.
- Где: `teacher_ratings_screen.dart:350`, `app_localizations.dart:185`
- Готово, когда: владелец утвердил формулировку, тексты RU и EN исправлены.
- Размер: trivial; Риск-флаги: ПДн; Зависит от: решение владельца

## FL-19 Flutter: просмотр сторис из `viewed` [x]
- 2026-12-26 · тесты приложения 500/500 · `Story.viewed` вместо `viewedBy`; кольцо сереет сразу после просмотра, серый цвет заметнее, состояние читает экранный диктор. На устройстве не проверено.
- Зачем: LOW, BE-97. `story_provider.dart:66` добавляет `'current_user'`, а главный экран ищет настоящий `userId`.
- Где: `api_models.dart:338`, `home_screen.dart:617`, `story_card.dart:20`
- Готово, когда: читается `viewed`, `viewedBy` — запасной вариант.
- Размер: small; Риск-флаги: —; Зависит от: BE-97

## FL-20 Flutter: отправлять координаты отметки в пансионе [ ]
- Зачем: HIGH, BE-137. Координаты не передаются, все отметки получают `UNKNOWN`.
- Где: `boarding_provider.dart:25`, `boarding_screen.dart:226`
- Готово, когда: разрешение запрашивается с объяснением; отказ не мешает отметиться.
- Размер: small; Риск-флаги: ПДн, разрешения; Зависит от: BE-137

## FL-21 Flutter: выбор фото профиля с телефона [x]
- 2026-12-23 · Выбор из галереи, предпросмотр, сохранение и удаление. JPEG без EXIF до 200 000 символов вместе с префиксом. Прошли 106 тестов Flutter, включая 6 тестов фото. Системный выбор фото на телефоне не проверялся.
- Зачем: HIGH, BE-184. Поле ссылки и готовые фото с Unsplash теперь дают 400.
- Где: `profile_screen.dart:147-349,1557`, `people_directory_screen.dart:309`, `user_profile_detail_screen.dart:191`
- Готово, когда: фото сжимается до `data:image` не длиннее 200 000 символов; показ через `Image.memory`. Делать вместе с FL-10.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-184, FL-10

## FL-22 Flutter: история комментариев заявки [x]
- Зачем: MEDIUM, BE-131.
- Где: `request_service.dart`, экран заявки
- Готово, когда: история читается из `GET /requests/:id/comments`, есть загрузка, пустое состояние и ошибка.
- Размер: small; Риск-флаги: —; Зависит от: BE-131

## AW-19 Admin-web: выход закрывает сессию на сервере [ ]
- Зачем: MEDIUM, BE-164. Выход только стирает токен, сессия живёт до 7 дней.
- Где: `App.tsx:196`
- Готово, когда: при выходе вызывается `DELETE /users/me/sessions/<id текущей>`, ошибка сети выход не блокирует.
- Размер: trivial; Риск-флаги: auth; Зависит от: BE-164

## FL-23 Flutter: уведомления с сервера [x]
- 2026-12-28 · тесты приложения 680/680 (новые падали на старом коде), `flutter analyze` без ошибок и предупреждений · список, счётчик и отметки — через `/api/notifications` (`notification_service.dart`), страницы по 50, обновление жестом и при возврате в приложение, ошибка с повтором; «Очистить все» убрано. Если сервер не принял отметку, она откатывается. Решение по выезду открывает «Пансион». Убрана ложная подпись «остался 1 час до закрытия». На устройстве не проверено.
- Зачем: HIGH, BE-176. Экран показывает зашитые в код уведомления.
- Где: `notification_provider.dart` (`_initSampleData`), `notification_center_screen.dart:98`
- Готово, когда: список, счётчик и отметки идут через `/api/notifications`; `shouldDisplayNotification` к серверному списку не применяется (скрывает всё при выключенном push); кнопки «очистить» нет — такого маршрута нет.
- Размер: small; Риск-флаги: —; Зависит от: BE-176

## FL-24 Flutter: сессии и выход [ ]
- Зачем: MEDIUM, BE-164. Выход только локальный, в списке устройств остаётся пустое «место • IP».
- Где: `auth_provider.dart:259`, `profile_screen.dart:2389`, `ApiConfig`
- Готово, когда: выход вызывает `DELETE /users/me/sessions/<id текущей>`; строка места и IP убрана; свой User-Agent со словом `Android` или `iPhone`, чтобы была видна платформа.
- Размер: small; Риск-флаги: auth; Зависит от: BE-164

## FL-25 Flutter: перезапуск сбрасывает вход [x]
- 2026-12-24 · сценарий «Перезапуск: вход сохраняется» проходит на локальном стенде
- Зачем: HIGH, найдено в браузере (`docs/ui_routes.md`). Настройки уведомлений запрашиваются до восстановления токена, ответ 401 вызывает `logout()` и стирает сохранённый вход.
- Где: `ui_provider.dart:76`, `api_config.dart` (`onError`)
- Готово, когда: после перезапуска открывается главная; 401 на запрос без токена не вызывает выход; тест. В ветке `fix/frontend-audit-completion` проверка токена уже есть — подтвердить сценарием «Перезапуск» из `e2e/`.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-26 Flutter: выдуманные данные в профиле [x]
- Зачем: HIGH, найдено в браузере (`docs/ui_routes.md`). Новый ученик видит дату рождения 2010-04-12 и телефон +7 (999) 123-45-67; форма правки подставляет их, и сохранение запишет чужие данные в базу.
- Где: `profile_screen.dart:764-767`, `edit_profile_screen.dart:29-30`; балл и посещаемость — FL-16
- Готово, когда: пустые поля показываются как «Не указано», в форме они пустые; тест.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-27 Flutter: «Мои заявки» и ответы на них [x]
- Зачем: HIGH, найдено в браузере (`docs/ui_routes.md`). После отправки заявка пропадает: статус и ответ администратора увидеть негде, хотя `GET /api/requests` и комментарии готовы.
- Где: `create_request_screen.dart`, `request_provider.dart`
- Готово, когда: «Заявки» открывает список своих заявок со статусом и ответом, создание — кнопкой с него; загрузка, пусто, ошибка; тесты. Делать вместе с FL-22.
- Размер: small; Риск-флаги: —; Зависит от: FL-22

## FL-28 Flutter: понятные ошибки вместо исключений [x]
- Зачем: MEDIUM, найдено в браузере (`docs/ui_routes.md`). После удаления учётки «Объявления» показывают текст DioException, экран входа не открывается; 429 в «Столовой» выдаётся за офлайн-режим.
- Где: `announcements_screen.dart`, `canteen_provider.dart`, `main.dart`
- Готово, когда: текст исключения не виден нигде; 401 закрывает открытые экраны и ведёт на вход; 429 — «Слишком много запросов, подождите минуту»; тесты.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-29 Flutter: противоречия на главной [x]
- 2026-12-23 · Исправлены расчёт дня, пустые задания, новости и выбор источника изображения. Отдельно в демоданных 011_SeedStories.sql внешнее фото Unsplash photo-1523050854058-8df90110c9f1 возвращает 404. При ошибке отображается значок. Ссылку в данных нужно заменить.
- Зачем: MEDIUM, найдено в браузере (`docs/ui_routes.md`). Вечером «Следующий урок 08:30» рядом с «Уроки окончены»; «Все сдано вовремя» при 0%; баланс 1 450 ₽ и блюдо одинаковы у всех; у сторис без картинки запрашиваются несуществующие файлы.
- Где: `home_screen.dart:1255`, карточки главной, `story_card.dart`
- Готово, когда: карточки не противоречат друг другу; данных нет в API — нет и на экране; нет ответов 404 на картинки сторис; тесты.
- Размер: small; Риск-флаги: —; Зависит от: —

## AW-20 Admin-web: пример оценок в импорте МЭШ [x]
- Зачем: HIGH, найдено в браузере (`docs/ui_routes.md`). Поле заполнено строками с реальными классами и ФИО: нажатие «Импортировать» отправит их на сервер.
- Где: `ImportMeshGradesModal.tsx:30`
- Готово, когда: поле пустое, пример — в подсказке или файле-шаблоне; пустой импорт недоступен.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## AW-21 Admin-web: зашитые числа на дашборде [x]
- Зачем: MEDIUM, найдено в браузере (`docs/ui_routes.md`). «142/142 в кампусе • Нарушений нет» и «2 подтверждённые замены» не зависят от данных.
- Где: `DashboardView.tsx`
- Готово, когда: числа берутся из API или блок убран; вместе с BE-250.
- Размер: trivial; Риск-флаги: —; Зависит от: BE-250

## AW-22 Admin-web: «Расписание» шире экрана телефона [x]
- 2026-12-24 · страница не шире экрана на 320, 360, 390 и 1024 во всех режимах и вкладках, RU и EN; шахматка прокручивается внутри себя; layout.browser.mjs.
- Зачем: LOW, найдено в браузере (`docs/ui_routes.md`). При ширине 390 страница прокручивается вбок на 253 px.
- Где: `ScheduleView.tsx`
- Готово, когда: при 320 и 390 страница не шире экрана, таблица прокручивается внутри себя.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-35 Flutter: выдуманные данные при ошибке [ ]
Найдено 2026-12-24. `UserService.getTeachers` при сбое отдаёт 8 несуществующих учителей; профиль без данных показывает «Иван Петров», «10-А класс». Нужны ошибка с повтором и пустое значение.

## FL-36 Flutter: «Показать на карте» только показывает сообщение [x]
- 2026-12-26 · уже исправлено раньше: `rooms_list_screen.dart` удалён, кабинеты открываются в карте
Найдено 2026-12-24, `rooms_list_screen.dart`. Убрать кнопку или открыть схему этажа.

## FL-37 Flutter: русский текст в английском интерфейсе, склонения [ ]
Найдено 2026-12-24. Строки в коде «Столовой», «Кубка Домов», «Пансиона»; «1 активных задачи»; «До первого урока 410 мин» вместо часов; подпись «ACADEMIC CURATOR SYSTEM V2.4»; список классов справочника зашит в код.

## AW-33 Admin-web: русский текст в английском интерфейсе [ ]
Найдено 2026-12-24. Заявки, расписание и подтверждения содержат строки в коде.

## AW-34 Admin-web: «сегодня» в расписании по UTC [x]
- 2026-12-24 · «сегодня» считается по Москве (schoolDate) в расписании, профиле и именах файлов; panel.browser.mjs и сценарий «Расписание» ночью
Найдено 2026-12-24. С 00:00 до 03:00 по Москве открывается вчерашний день.

## AW-35 Admin-web: фильтр класса ищет только на текущей странице [ ]
Найдено 2026-12-24, раздел «Пользователи». Отправлять класс на сервер.

## BE-263 Доля заявок в срок завышена [ ]
Найдено 2026-12-24, `AdminGetDashboardStatsUseCase`. В знаменателе и новые заявки, срок которых ещё не наступил, период — всё время. Считать по заявкам, чей срок наступил за 30 дней.

## BE-275 Объявления: кто видит и до какого числа [x]
- Зачем: задача владельца «Объявления: кто видит и до какого числа».
- Где: `application/announcement`, `announcementRoutes.ts`, `adminRoutes.ts`, миграция 064, `admin-web/src/features/announcements`
- Готово, когда: при создании выбираются роли, классы и дата окончания; сервер не отдаёт чужие и истёкшие; в панели истёкшее помечено и удаляется.
- Размер: large; Риск-флаги: RBAC, миграция, контракт API; Зависит от: —
- 2026-12-28 · backend 3382/3382 и на Postgres 661/661, приложение 620/620, панель 57/57 и 43/43 в браузере · аудитория и срок на сервере, `GET /api/admin/announcements`, выбор и пометка «Истекло» в панели; старые APK получают уже отфильтрованный список той же формы. Заодно исправлена дата публикации в панели (`Invalid Date`: брала поле, которого сервер не отдавал). По ревью: истёкшее убрано из недавних на дашборде, список в приложении сбрасывается при смене учётки.

## BE-276 Объявления: английский язык [x]
- 2026-12-28 · backend 3388 без провалов (634 без БД пропущены), Postgres 662/662, приложение 623/623, панель 57/57 и 45/45 в браузере · миграция `065`, `titleEn`/`contentEn` в API; поля перевода в форме и окне правки панели (макет в Figma обновлён); приложение показывает перевод при английском языке, без него — русский. Перевод необязателен.
- Зачем: задача владельца «Объявления: английский язык» — в панели можно было ввести только русский текст.
- Где: `application/announcement`, миграция 065, `AnnouncementsView.tsx`, `announcements_screen.dart`, `news_card.dart`
- Готово, когда: в панели вводятся английские заголовок и текст; приложение показывает их при английском языке.
- Размер: large; Риск-флаги: миграция, контракт API (только новые поля); Зависит от: BE-275

## FL-64 Flutter: экран «Объявления» без английского языка [ ]
- Зачем: заголовок экрана и пустое состояние зашиты по-русски.
- Где: `flutter/lib/screens/announcements_screen.dart`
- Готово, когда: при английском языке на экране нет русских подписей; есть тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## AW-38 Объявления: аудит смены аудитории и срока; одновременная правка [ ]
- Зачем: в журнале не видно, что аудиторию расширили; правка записывает все колонки, и параллельная смена заголовка может вернуть прежнюю аудиторию.
- Где: `auditMiddleware.ts`, `UpdateAnnouncementUseCase.ts`
- Готово, когда: в журнале есть `audienceRoles` и `expiresOn`; правка пишет только переданные поля.
- Размер: small; Риск-флаги: ПДн; Зависит от: —

## BE-283 «Мысль дня»: два языка и импорт из Excel [x]
- 2026-12-28 · тесты backend 4092 с Postgres (4 упали в общем прогоне под нагрузкой, отдельно 74/74), приложения 628/628, панели 58/58 и 49/49 в браузере; ревью `code-reviewer`, `security-reviewer` — CRITICAL и HIGH нет · миграция `066`, поля `textEn`, `authorEn`; `/api/quotes/import*`; приложение показывает текст по языку интерфейса. Общая часть импорта вынесена в `SheetImport` и `addImportRoutes`. Макет — Figma, страница 08, узел `72:6949`. На устройстве и в Excel не проверено.
- Зачем: список владельца — у цитаты русский и английский текст, список загружается из Excel.
- Где: `application/quote/`, `application/import/SheetImport.ts`, `routes/excelImport.ts`, `features/quotes/`, `home/quote_card.dart`
- Готово, когда: оба языка вводятся в панели и видны в приложении; импорт идёт по общему правилу.
- Размер: large; Риск-флаги: миграция, контракт API (только новые поля), загрузка файлов; Зависит от: BE-279

## BE-284 Импорт из Excel: Лига домов [x]
- 2026-12-28 · тесты backend 4111/4111 с Postgres, панели 58/58 и 1/1 в браузере, tsc, ESLint и сборка проходят · шаблон, предпросмотр с ошибками по строкам, подтверждение, повтор без дублей; только администрация. Ревью `code-reviewer` (HIGH: на Postgres не читался Дом ученика — исправлено, тест на настоящей БД), `security-reviewer` — CRITICAL и HIGH нет. Дата принимается с 2000 года: баллы задним числом не видны в ленте из 20 записей, нижнюю границу (например, начало учебного года) решает владелец. Макет — Figma, страница 08, узел `73:229`. В Excel и на настоящем сервере не проверено.
- Зачем: список владельца — загружать данные Лиги из Excel.
- Где: `application/house/houseImport*.ts`, `routes/houseRoutes.ts`, `HousesView.tsx`
- Готово, когда: баллы загружаются по общему правилу импорта.
- Размер: small; Риск-флаги: эндпоинты, загрузка файлов; Зависит от: BE-279

## BE-303 Лига домов: основание начисления на двух языках [ ]
- Прежний номер BE-285 совпадал с историей отметок пансиона.
- Зачем: общее правило владельца «тексты из панели — на русском и английском»; у `reason` есть только одно поле, поэтому и в шаблоне импорта одно.
- Где: миграция, `houseSchemas.ts`, `houseImportSheet.ts`, `HousesView.tsx`, экран Лиги в приложении
- Готово, когда: английское основание вводится в панели и в файле и показывается в английском интерфейсе.
- Размер: large; Риск-флаги: миграция, контракт API; Зависит от: BE-284

## BE-285 Пансион: история отметок и выгрузка в Excel [x]
- 2026-12-28 · backend 3506/3506 (641 без Postgres пропущены) и 669/669 на Postgres, панель 59/59 и сценарий в браузере, tsc, ESLint и сборка проходят · отметки только добавляются; вкладка истории и выгрузка. Ревью (код, безопасность, БД): без CRITICAL/HIGH; срок хранения — BE-286.
- Зачем: список владельца — записывать, кто и когда уехал или не уехал и кто поставил отметку; изменения не затирают прошлые записи; фильтры и Excel в панели.
- Где: миграция `067`, `/api/boarding/admin/departures[/export]`, `BoardingView`, `components/boarding/`; макет — Figma, страница 08, узел `74:6966`
- Готово, когда: персонал отмечает отъезд в перекличке; история фильтруется по датам и классу и выгружается в Excel.
- Размер: large; Риск-флаги: RBAC, эндпоинты, ПДн, миграция; Зависит от: —

## BE-286 Пансион: срок хранения истории отметок и выездов [ ]
- Зачем: ревью BE-285 — отметки отъезда, чекины и заявки на выезд (данные о перемещениях несовершеннолетних) не удаляются по сроку; ждёт решения владельца о сроке.
- Где: `DataRetentionWorker`, переменные окружения
- Готово, когда: записи старше срока удаляются фоновой задачей.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-285

## BE-287 Нестабильные тесты импорта Лиги при нагрузке [ ]
- Зачем: при BE-285 один полный прогон дал сбои в `tests/api/houseImport.test.ts` (предпросмотр без `data`), повтор прошёл; вероятно, предел 5 с на разбор файла.
- Где: `tests/api/houseImport.test.ts`, `readSheetIsolated.ts`
- Готово, когда: полный прогон стабилен под нагрузкой.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-288 Журнал аудита: читаемые записи, фильтры и Excel [x]
- 2026-12-28 · backend 3507/3507 и 672/672 на Postgres (при полном прогоне всеми процессами сразу тесты Postgres падают от нагрузки, каждый раз разные), панель 59/59 и 2/2 в браузере (журнал и пансион), tsc, ESLint и сборка проходят · кто, что сделал, над чем и что изменилось — словами RU/EN, без ID; фильтры по датам, пользователю, действию и разделу на сервере; выгрузка в Excel до 5000 строк. Ревью: `code-reviewer` (HIGH: нарушение комендантского часа было без подписи — исправлено), `security-reviewer` — CRITICAL и HIGH нет. Бронирований в коде нет: ученика показывают записи пансиона (выезд, отъезд). Макет — Figma, страница 08, узел `76:6799`. На настоящем сервере и в Excel не проверено.
- Зачем: список владельца — вместо технических значений и ID показывать по-человечески, добавить фильтры и выгрузку.
- Где: `application/audit/`, `AuditLogController.ts`, `PostgresAuditRepository.ts`, `AuditLogView.tsx`
- Готово, когда: запись читается без знания кодов; фильтры действуют на список и на файл; доступ только у ADMIN и SUPERADMIN.
- Размер: large; Риск-флаги: эндпоинты, ПДн; Зависит от: —

## BE-289 Журнал аудита: название удалённой записи [ ]
- Зачем: имя объекта ищется по id при чтении, поэтому после удаления видно только «История (запись удалена)», а не какая именно.
- Где: `auditMiddleware.ts`, `describeAudit.ts`
- Готово, когда: у записи об удалении видно, что удалено; ПДн в журнал при этом не копируются.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-288

## BE-290 Столовая: список блюд с фото [x]
- 2026-12-28 · backend 3583/3583 без БД и 686/686 тестов `tests/integration` с Postgres, панель 59/59 и в браузере 7/7 (столовая), 9/9 (вёрстка), 31/31, Flutter 630/630; tsc, ESLint и сборка проходят; путь «фото → блюдо → готовое меню → недели → меню в приложении» пройден на локальном сервере с временной базой; сквозной сценарий `e2e/tests/links.spec.mjs` переписан, но не запускался · блюда добавляются, правятся и убираются в панели, фото загружается файлом; новое блюдо сразу доступно при составлении меню; английские название и состав показываются в приложении. Макет — Figma, страница 08, узел `78:338`. Ревью субагентами не запускалось: только своя проверка.
- Где: `068_CreateDishes.sql`, `application/canteen/`, `features/canteen/`, `canteen_menu_screen.dart`
- Размер: large; Риск-флаги: миграция, эндпоинты, загрузка файлов; Зависит от: —

## BE-291 Столовая: готовые меню на неделю [x]
- 2026-12-28 · проверки — в BE-290 · неделя → день → приём пищи → блюда из списка; правка доходит до будущих недель, но не до прошедших дней и недель, изменённых вручную.
- Где: `069_CreateMenuPresets.sql`, `ManageMenuPresetsUseCase.ts`, `PresetsTab.tsx`
- Размер: large; Риск-флаги: миграция, эндпоинты; Зависит от: BE-290

## BE-292 Столовая: календарь недель [x]
- 2026-12-28 · проверки — в BE-290 · главный экран — таблица недели; готовые меню ставятся вручную или по очереди на период; правка недели не меняет готовое меню. Кнопка «Копировать неделю» убрана: её заменяют готовые меню.
- Где: `ManageCanteenWeeksUseCase.ts`, `PostgresCanteenPlanRepository.ts`, `CalendarTab.tsx`, `AssignDialog.tsx`
- Размер: large; Риск-флаги: эндпоинты; Зависит от: BE-291

## BE-293 Столовая: импорт меню из Excel [x]
- 2026-12-28 · проверки — в BE-290 · общее правило импорта; незнакомые блюда видны в предпросмотре и попадают в список только после подтверждения. С файлом, сохранённым в самом Excel, не проверено.
- Где: `menuImport.ts`, `menuImportSheet.ts`
- Размер: large; Риск-флаги: эндпоинты, загрузка файлов; Зависит от: BE-292

## BE-294 Столовая: убрать прежние маршруты меню [ ]
- Зачем: `/api/admin/canteen/menu`, `/items` и `/copy-week` панель больше не вызывает.
- Где: `adminRoutes.ts`, `application/admin/canteen/`, тесты этих маршрутов
- Готово, когда: маршрутов, их сценариев и тестов нет; новая панель выложена и старая не используется.
- Размер: small; Риск-флаги: контракт API; Зависит от: BE-292

## BE-295 СОП: анкеты и прохождение [x]
- 2026-12-28 · backend 3605/3605 без БД и 692/692 с Postgres, панель 59/59 и в браузере 3/3 (СОП), 9/9 (вёрстка), Flutter 650/650; путь «опрос → анкеты → результаты → открытие учителю → Excel» пройден на локальном сервере с временной базой; tsc, ESLint и сборка проходят · анкета на каждого учителя класса, базовый набор вопросов RU/EN, «затрудняюсь ответить», открытые вопросы. Макет — Figma, страница 08, узел `81:681`. Ревью субагентами не запускалось: только своя проверка.
- Отдельной связи «учитель — класс» в БД нет: учителя берутся из расписания класса. У учеников с индивидуальным планом в анкете все учителя класса, даже если на часть уроков они не ходят.
- Где: `070_CreateTeachingSurveys.sql`, `application/survey/`, `features/survey/`, `screens/survey/`
- Размер: large; Риск-флаги: миграция, эндпоинты, ПДн; Зависит от: —

## BE-296 СОП: результаты [x]
- 2026-12-28 · проверки — в BE-295 · средние и число ответов, порог 5 анкет и 5 оценок, скрытие комментариев, выгрузка в Excel. Учитель видит свои результаты в приложении: входа в панель у него нет. После закрытия опроса администрация открывает результаты кнопкой — так она успевает скрыть комментарии. СОП живёт рядом с рейтингом.
- Где: `SurveyResultsUseCase.ts`, `SurveyResultsPage.tsx`, `survey_results_screen.dart`
- Размер: large; Риск-флаги: эндпоинты, RBAC, ПДн; Зависит от: BE-295

## BE-297 Дашборд 1/2: показатели школы и учителя [x]
- 2026-12-28 · проверки — в BE-298 · заявки, заходы учеников по дням (новая таблица), работа учителей; учителю — свои уроки и СОП в приложении. Объявления учителей не показаны: их публикует только администрация.
- Где: `071_CreateUserActivityDays.sql`, `application/statistics/`, `features/dashboard/`, `screens/statistics/`; макет — Figma, страница 08, `83:650`
- Размер: large; Риск-флаги: эндпоинты, RBAC, ПДн

## BE-298 Дашборд 2/2: фильтры и выгрузка [x]
- 2026-12-28 · backend 3621/3621 без БД и 696/696 с Postgres, панель 61/61 и в браузере все наборы, Flutter 659/659, debug APK собирается; собранный сервер проверен на временной базе: вход записывает день, Excel и PDF отдаются администратору и учителю, чужой роли — 403.
- Где: `statisticsRoutes.ts`, `PdfReport.ts`
- Размер: medium; Риск-флаги: эндпоинты, RBAC, зависимости (`pdfkit`, `share_plus`); Зависит от: BE-297

## BE-299 Журнал посещаемости уроков [ ]
- Зачем: в базе нет отметок о присутствии на уроках, поэтому на дашборде нет доли посещаемости, частых пропусков и «учитель отметил посещаемость». Нужно решение владельца: кто и где отмечает (учитель в приложении или загрузка из МЭШ).
- Размер: large; Риск-флаги: ПДн, RBAC, миграция

## Перед выкладкой
- [ ] FL-73: прогнать e2e (`screens`, `links`, `map`): плитки «Сервисов» стоят в другом порядке, «Заявки» и «Объявления» теперь внизу списка.
- [ ] FL-71: на настоящем планшете открыть расписание стоя и лёжа, на телефоне — воскресенье.
- [ ] FL-70: на настоящем планшете открыть главную стоя и лёжа, проверить плитки и поворот.
- FL-68: в новой сборке APK проверить на телефоне: при открытии «Сервисов» в тёмной теме вспышки нет, карточки без теней хорошо отделены от фона.
- BE-302, FL-66: миграция `073`; сначала backend, потом новая сборка APK. Старая сборка не разбирает дедлайн без срока: у того, кто создал его в новой версии и открыл старую, список не загрузится.
- BE-295, BE-296: выкладывать backend вместе с admin-web; миграция `070`. Анкеты в приложении появятся после новой сборки APK. Перед опросом у класса должно быть заполнено расписание.
- BE-297, BE-298: миграция `071`; backend вместе с admin-web, в приложении — новая сборка APK. Заходы копятся со дня выкладки. Новая зависимость backend — `pdfkit`.
- BE-283: выкладывать backend вместе с admin-web: прежняя панель при правке цитаты стирает перевод. Старые APK показывают русский текст. Повторный импорт того же текста не добавляет перевод к уже существующей цитате — его вписывают в окне правки.

- BE-268: задать в `backend/.env` `PUBLIC_BASE_URL` (https, например с портом 9443) и проверить загрузку трека через nginx; без переменной работает только ссылка.
- BE-290…BE-293: выкладывать backend вместе с admin-web; миграции `068` и `069` заводят блюда из существующих меню. Фото блюд работают после `PUBLIC_BASE_URL` и обновления конфигурации nginx (новый маршрут до 5 МБ).

### Обязательно (без этого не выкладывать)

На 2026-12-17 на сервере только демонстрационные данные (подтвердил владелец): необратимые изменения миграций `037`, `038`, `040` допустимы, отдельная копия и подсчёты перед ними не нужны. `deploy.sh` всё равно делает дамп сам. До появления реальных пользователей это пересмотреть.

- [ ] Пересобрать admin-web вместе с backend и проверить вход под STAFF и ADMIN.
- [ ] Карта (FL-56, FL-63): на стенде выполнить `npm run seed:demo` — без этого новых планов в базе не будет. Без `DEMO_MODE=true` планы не отдаются вовсе: для настоящей школы нужен пакет с `approval`.
- [ ] Карта (FL-56): получить согласие гимназии показывать планировку и номера кабинетов корпуса B, пройти маршруты на месте.
- [ ] Учётки STAFF выдавать только после раздачи нового APK и пересборки admin-web.
- [ ] Задать на сервере `CAMPUS_LATITUDE`, `CAMPUS_LONGITUDE`, `CAMPUS_RADIUS_METERS` (BE-137): без них все отметки `UNKNOWN`.
- [ ] Предупредить воспитанников: отметка раньше 20:00 после 21:30 не засчитывается (BE-137).
- [ ] Выложить AW-14 вместе с backend (BE-97) и новый APK с FL-21 (BE-184): в старых APK смена фото даёт 400.

### Остальное

- BE-39: первая выкладка пересоздаст все контейнеры (включая `postgres` и `nginx`): короткий перерыв в работе, старые логи контейнеров удалятся. Нужные логи сохранить заранее. После неё проверить `docker inspect -f '{{.HostConfig.LogConfig}}' primakov-backend`.
- Не выкладывать `033` (BE-06), пока хотя бы у одного ADMIN на сервере не свой пароль: иначе в админку не войдёт никто. На демо-сервере после выкладки — `DEMO_MODE=true` и `docker compose -f docker-compose.prod.yml exec backend npm run seed:demo` (BE-07a).
- BE-59: после выкладки backend не стартует, если у неудалённой учётки пароль `password123` с любой солью; такие учётки сменить или удалить заранее (на демо — `DEMO_MODE=true`).
- Сменить пароль БД на сервере, если он совпадает с указанным по умолчанию в старых скриптах корня `backend/`: он остаётся в истории git и после удаления файлов (BE-59, BE-44).
- BE-52: до выкладки проверить, что `JWT_SECRET` на сервере не равен заглушке из `.env.example`, `.env.server.example` или `docs/README.md`, иначе backend не стартует. Замена секрета (`openssl rand -hex 32`) разлогинит всех пользователей.
- `DEMO_MODE` на сервере: не задан, `true` или `false`; другое значение остановит старт (BE-03).
- `seed:demo` (BE-07a) защищён только `DEMO_MODE=true`; на production-сервере убедиться, что `DEMO_MODE` не задан.
- Первый старт после выкладки BE-12 сразу и окончательно удалит записи `audit_logs` старше 365 дней. Если они нужны (проверка, разбор инцидента) — сделать бэкап или задать больший `AUDIT_RETENTION_DAYS` до выкладки.
- Первый старт после выкладки BE-14 сразу удалит отзывы, созданные больше 730 дней назад (`REVIEW_RETENTION_DAYS`). Бэкапы БД хранят удалённые отзывы до своей ротации — убедиться, что срок хранения бэкапов не дольше сроков retention.
- Первый старт после выкладки BE-13 сразу и окончательно сотрёт учётки, удалённые больше 30 дней назад (`DELETED_USER_RETENTION_DAYS`), вместе с их оценками, дедлайнами, чекинами, отзывами, созданными заявками и объявлениями (CASCADE). Перед выкладкой — бэкап и проверка `SELECT id, role, deleted_at FROM users WHERE deleted_at < NOW() - INTERVAL '30 days'`; если кого-то нужно восстановить — сделать это до выкладки.
- BE-32: после выкладки `GET /api/announcements` без токена отвечает 401. Проверить, что установленные APK загружают объявления только после входа: в текущем коде это так, старые сборки — проверить под учёткой на сервере.
- BE-34: после выкладки меню столовой, аудитории и `GET /api/stories` без токена отвечают 401. Проверить под учёткой на локальном backend: Flutter (`flutter run --dart-define=API_BASE_URL=http://localhost:3000/api`) — главная со сторис, меню столовой, список аудиторий; admin-web (`npm run dev`) — страницы столовой и сторис без 401. Старые APK — проверить, что эти экраны грузятся только после входа.
- BE-35: после выкладки nginx отклоняет тела больше 1 МБ (ответ 413 — HTML-страница nginx, не JSON). Самое крупное, что шлют клиенты, — фото профиля data URL (до 200 000 символов) и CSV импорта оценок; после выкладки сменить фото профиля и импортировать CSV на сервере. Конфиг применить через `nginx -t` и `nginx -s reload` (или перезапуск контейнера); `conf.d/app-ssl.conf` на сервере — копия, сделанная `scripts/server/init-ssl.sh`, сама не обновится: скопировать заново.
- BE-41: после выкладки открыть админку на сервере (через IP:3000 и через nginx) и проверить консоль браузера: нарушений CSP быть не должно. Если в `localStorage` сохранён `primakov_api_url` другого origin, запросы к API блокируются — очистить его (до AW-01).
- BE-51: перед выкладкой проверить на сервере, что в `.env` нет `NODE_ENV=development`; если прод запускается не из Docker и `NODE_ENV` не задан, нужен `ALLOWED_ORIGINS`.
- BE-61: в реестре пансиона и у воркера отметка действует с 07:00 МСК текущих суток. Подтвердить у воспитателей, что ученик, отметившийся утром или днём и ушедший, может считаться присутствующим вечером; если нет — задать более позднюю границу в `rosterCheckInCutoff`.
- BE-64: миграция `037` при старте окончательно удаляет `details.body` из записей аудита по отзывам. Тела запросов по другим сущностям, записанные раньше, остаются до конца срока аудита (BE-122).
- BE-69: миграция `038` при старте необратимо обнуляет `lessons.teacher_id`, указывающие на несуществующих пользователей. До выкладки — бэкап БД и подсчёт: `SELECT count(*) FROM lessons l WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = l.teacher_id);`.
- BE-71: миграция `040` при старте необратимо обнуляет ссылки на несуществующих пользователей в `house_point_transactions.awarded_by/student_id` и `stories.author_id`. До выкладки — бэкап БД (BE-69 требует его же).
- BE-74: учётки STAFF выдавать после раздачи нового APK (старые сборки показывают сотруднику экраны ученика) и пересобрать admin-web.
- BE-75: закрытые (`COMPLETED`/`CANCELLED`) заявки больше не переоткрываются, в том числе администратором. Подтвердить у службы поддержки, что переоткрытие не нужно; admin-web пересобрать вместе с backend.
- BE-133: `docker-compose.prod.yml` задаёт сети `primakov_network` подсеть `172.30.0.0/24` и nginx адрес `172.30.0.10`. Существующую сеть compose не меняет: перед `up` выполнить `docker compose -f docker-compose.prod.yml down` (без `-v`), чтобы сеть пересоздалась. Сначала проверить, что подсеть свободна: `ip route | grep 172.30.` и `docker network inspect $(docker network ls -q) | grep Subnet` не показывают пересечений с `172.30.0.0/24` (иначе поменять подсеть, адрес nginx и `TRUST_PROXY_IPS` вместе). Если nginx на сервере не из этого compose (другой адрес) — прописать его IP в `TRUST_PROXY_IPS`, иначе все запросы через nginx получат один `req.ip` и общий лимит 100/мин на всех. После выкладки: в журнале аудита у входа через `https://…:9443` — реальный IP клиента, а не `172.30.0.10`.
- BE-76: пересобрать admin-web и войти в панель под STAFF и под ADMIN — в браузере вход не проверялся. STAFF видит только активные заявки (выполненные пропадают из его списка).
- BE-78: в старых APK у TEACHER и ADMIN остаётся экран пансиона, но отметка и заявка на выезд теперь завершаются ошибкой (403); новый APK этот экран им не показывает.
- BE-79: решение по заявке на выезд больше нельзя изменить (ошибочно одобренную — отклонить). Подтвердить у воспитателей, что исправление решения не нужно; иначе завести отдельную задачу на отзыв разрешения.
- BE-81: пересобрать admin-web. Воспитатели теперь видят решённые заявки на выезд только за 30 дней с подачи (все нерешённые — как раньше); подтвердить, что этого хватает: одобренная заявка, поданная раньше, из списка пропадает, даже если выезд ещё впереди.
- BE-82: отъезд действует только между указанными в заявке выездом и возвращением. До нового APK (FL-09) форма сама подставляет даты (+2 и +4 дня, время подачи): предупредить воспитателей, что для таких заявок возможны ложные нарушения комендантского часа.
- BE-87: старые APK при каждом сохранении профиля шлют все заполненные контакты. Если в БД есть телефон или telegram не по новому формату, такой пользователь получит 400 даже при смене имени. Проверить: `SELECT id, phone, telegram FROM users WHERE (phone <> '' AND (phone !~ '^\+?[0-9 ().-]+$' OR length(regexp_replace(phone, '[^0-9]', '', 'g')) NOT BETWEEN 7 AND 15)) OR (telegram <> '' AND telegram !~ '^@?[A-Za-z0-9_][A-Za-z0-9_.+-]*$');` и исправить найденное в админке.
- BE-88: импорт МЭШ больше не находит учеников без класса и по неполному имени. Перед импортом проверить, что у всех учеников заполнен класс, а имена в базе полные («Иван», не «Ваня»).
- BE-99: если в БД есть сторис с картинкой не по `https://`, их нельзя сохранить в админке, пока ссылка не заменена (форма шлёт старую ссылку). Проверка: `SELECT id, title FROM stories WHERE image_url NOT LIKE 'https://%' AND image_url <> '' AND deleted_at IS NULL;`
- BE-105: миграция `041` при старте необратимо заменяет неизвестные значения заявок: `type` → `MAINTENANCE`, `status` → `COMPLETED` при заполненном `completed_at`, иначе `PENDING` (заявка снова попадёт в очередь), `priority` → `MEDIUM`. До выкладки проверить: `SELECT id, type, status, priority FROM requests WHERE type NOT IN ('IT','MAINTENANCE','CLEANING') OR status NOT IN ('PENDING','IN_PROGRESS','COMPLETED','CANCELLED') OR priority NOT IN ('LOW','MEDIUM','HIGH','URGENT');` — если есть строки, решить по ним вручную.
- BE-106: миграция `042` при старте удаляет view `active_requests` и `service_requests`. Перед выкладкой проверить, что их не читают внешние отчёты или ручные запросы на сервере (`SELECT * FROM active_requests` перестанет работать); данные заявок не затрагиваются.
- BE-114: `ALLOWED_ORIGINS` на сервере должен содержать каждый адрес, с которого открывают админку, вместе с портом: `https://primakov.ddns.net:9443`, а пока открыт порт 3000 (до BE-01) — и `http://<IP>:3000`, иначе вход в панель с этого адреса отклоняется.
- BE-138: лимиты входа живут в памяти процесса: перезапуск backend их сбрасывает, при нескольких экземплярах порог умножается. Учётку, заблокированную подбором (50 неудач за 15 минут с разных адресов), раньше срока открывает только перезапуск, но с адресов, откуда в неё входили за 30 дней, вход работает (BE-202); уже вошедшие пользователи продолжают работать.
- BE-148: у оценок, импортированных до этой версии, случайные id: первый повторный импорт старой ведомости добавит её ещё раз. Перед импортом удалить прежние импортированные оценки (в базе только демо-данные).
- BE-148: импорт рассчитан на накопительную ведомость (все оценки периода). Если в файле только новые оценки, такая же оценка (предмет, период, балл, вес), как импортированная раньше, будет пропущена. Подтвердить, что выгрузка МЭШ накопительная; если нет — нужна дата оценки в CSV. Ведомость прошлого учебного года после 1 сентября не импортировать: она добавится как новая.
- BE-144…149: ревью `code-reviewer` и `security-reviewer` (2026-12-22) — CRITICAL и HIGH нет.
- BE-150: до нового APK (FL-12) приложение показывает срок новых дедлайнов на 3 часа раньше выбранного: сервер хранит верный момент, а старый клиент не переводит UTC в местное время. Напоминания приходят вовремя.
- BE-154: ученик не может подать заявку на даты, где уже есть его `PENDING` или `APPROVED`. Отозвать заявку в приложении нельзя: ошибочную `PENDING` должен отклонить воспитатель, а одобренную изменить нельзя (BE-79). Подтвердить, что этого хватает; иначе нужна отмена заявки.
- BE-155: текст `reason` в ленте Домов видят все роли. Предупредить сотрудников: не вписывать туда ФИО учеников.
- BE-150…155: ревью `code-reviewer` и `security-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-206, BE-207.
- BE-161: истёкшую сторис через API нельзя ни продлить, ни удалить (404); строка остаётся в БД. Подтвердить, что этого хватает; иначе разрешить `DELETE` истёкших.
- BE-166: миграция `044` создаёт таблицу настроек уведомлений. Прежние настройки жили в памяти сервера и не переносятся: у всех снова всё включено.
- BE-265: решить, как предупредить учеников, что администрация видит имя, класс и время лайка: подсказка в приложении или пункт в политике обработки ПДн. Панель и приложение выкладывать вместе с backend или после него: на старом сервере лайк отвечает 404.
- BE-266: выложить backend вместе с admin-web: без `media-src` в CSP прослушивание в панели не работает. Музыка звучит только в новом APK. Проверить на Android и iPhone: звук, пауза, звонок, наушники, уход в фон.
- BE-266: решить, откуда брать музыку и у кого права на неё: трек слышат все ученики, а сервер ссылку не проверяет.
- BE-161…166: ревью `code-reviewer`, `security-reviewer`, `database-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-181, BE-210.
- BE-168: внешний мониторинг не должен читать поле `error` из `/health` — его больше нет.
- BE-170: правило действует только на новые назначения. Проверить старые: `SELECT l.id, u.role, u.is_active FROM lessons l JOIN users u ON u.id = l.teacher_id WHERE u.role <> 'TEACHER' OR NOT u.is_active;`
- BE-167…170: ревью `code-reviewer` и `security-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-211…BE-213.
- BE-171: миграция `045` при старте необратимо сливает дубли. До выкладки — бэкап и подсчёт: `SELECT group_id, date, count(*) FROM schedules GROUP BY 1, 2 HAVING count(*) > 1;` и `SELECT date, meal_type, count(*), count(*) FILTER (WHERE is_active) FROM canteen_menu GROUP BY 1, 2 HAVING count(*) > 1;`. После — просмотреть `lessons_archive` и `canteen_menu_archive`. Разовые сиды в корне `backend/` под новые индексы не проверялись (BE-44).
- BE-172…174, 179: ревью `code-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-216, BE-217.
- BE-185: админка шлёт телефон и telegram при каждом сохранении учётки. Контакт не по формату даст 400 даже при смене роли — найти и исправить такие строки запросом из BE-87.
- BE-183: просроченные нерешённые заявки на выезд пропадают из списка в admin-web (он запрашивает без `status`); увидеть их можно только через `?status=PENDING`. Подтвердить у воспитателей, что этого хватает.
- BE-180…183, 185: ревью `code-reviewer` и `security-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-218, BE-219.
- BE-186, 187, 189…191: ревью `code-reviewer` и `security-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-220, BE-221.
- BE-198, 199, 201: ревью `security-reviewer`; BE-200: ревью `code-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-225…BE-227, BE-229, AW-11.
- BE-206: пределы заявок на выезд выбраны без владельца: 5 нерассмотренных на ученика, выезд до 180 дней вперёд, длительность до 100 дней. Подтвердить у воспитателей; менять — константы в `WeekendLeaveRequest.ts` и `CreateWeekendLeaveRequestUseCase.ts`.
- BE-202, 203, 205…207: ревью `code-reviewer` и `security-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-231, BE-232.
- BE-209: ревью `code-reviewer` и `database-reviewer` (2026-12-22) — CRITICAL, HIGH и MEDIUM нет; остаток → AW-12. До AW-12 панель показывает администратору не больше 100 заявок, открытые первыми.
- BE-212: перед выкладкой найти на сервере уроки с неверным временем — они читаются, но проверка пересечений и порядок для них ненадёжны: `SELECT id, start_time, end_time FROM lessons WHERE start_time::text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]' OR end_time::text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]' OR end_time <= start_time;`
- BE-213: миграция `046` при старте необратимо переносит пометки `[Замена: …]` из ДЗ в отдельную колонку: из нескольких замен урока остаётся последний комментарий, длиннее 1000 символов — обрезается. Нужен бэкап БД. До AW-13 панель теряет комментарий с экрана после перезагрузки.
- BE-210…214: ревью `code-reviewer`, миграция и SQL — `database-reviewer` (2026-12-22) — CRITICAL, HIGH и MEDIUM нет; остаток → AW-13.
- BE-219: первый старт после выкладки сразу отклонит все накопленные нерешённые заявки на выезд с прошедшей датой возвращения. Вернуть их нельзя: решение окончательное.
- BE-215…219: ревью `code-reviewer`, SQL — `database-reviewer` (2026-12-22) — CRITICAL и HIGH нет; остаток → BE-226, BE-233, BE-234.
- BE-220…223: ревью `security-reviewer` (2026-12-22) — находок нет; BE-224 (только моки) проверена без агента.
- BE-223: адрес самой admin-web должен быть в `ALLOWED_ORIGINS`, даже если её раздаёт backend: браузер шлёт `Origin` и на свой адрес, без записи вход получит 403 (раньше 500).
- BE-177: после выкладки `docker ps` на сервере не должен показывать `[::]:` у портов `primakov-backend` и `primakov-nginx`. По IPv6 сервер перестанет отвечать; у домена AAAA-записи нет, клиентов по домену это не касается.
- BE-232: минимальная длительность выезда (60 минут) выбрана без владельца. Заявку датами «на сегодня» после 23:00 МСК подать нельзя: до конца дня меньше часа. Подтвердить у воспитателей; менять — `MIN_LEAVE_DURATION_MINUTES` в `CreateWeekendLeaveRequestUseCase.ts`.
- BE-240: порог 300 запросов в минуту на IP без токена выбран без замеров. Если в логах nginx при массовом входе видны 429, поднять `IP_MAX_PER_MINUTE` в `generalRateLimiter.ts`.
- BE-248: пределы входа (3000 запросов в минуту и 100 доверенных учёток с неудачным входом за 5 минут на IP) выбраны без владельца. Если в логе есть `[LOGIN_PROBE_LIMIT]`, а подбора не было, поднять `PROBE_MAX_ACCOUNTS` в `rateLimiter.ts`.
- BE-122, BE-184: миграции `048` и `051` при старте необратимо удаляют тела запросов из старого аудита и внешние ссылки на фото (подтвердил владелец, данные демонстрационные).
- BE-57, 83, 96, 97, 116, 122, 131, 137, 184, 204: ревью `code-reviewer`, `security-reviewer`, `privacy-reviewer`, `database-reviewer` (2026-12-23) — CRITICAL нет, один HIGH (BE-204) исправлен; остаток → BE-250, BE-252…BE-255.
- BE-204: период в ведомости должен содержать слово («1 триместр»); просто «1» — ошибка строки.
- BE-204: повторный импорт удаляет оценки, которых нет в новой ведомости. Предупредить тех, кто загружает файлы: частичная ведомость по предмету и периоду сотрёт остальные оценки этой тройки.
- BE-68: миграция `052` необратимо убирает имена и заголовки из старых записей аудита; первое стирание после выкладки обезличит заявки всех учёток, удалённых больше 30 дней назад.
- BE-68, 153, 164, 176: ревью `security-reviewer`, `privacy-reviewer`, `database-reviewer` (2026-12-23) — CRITICAL и HIGH нет, MEDIUM исправлены; остаток → BE-256, BE-257.
- BE-164: после выкладки старые токены без `jti` нельзя отозвать по одному ещё 7 дней; смена пароля и блокировка на них действуют.
- BE-250, 253–257, 259: ревью `code-reviewer`, `security-reviewer`, `database-reviewer` (2026-12-24) — CRITICAL и HIGH нет, MEDIUM (обход размера фото через JPEG) исправлен; остаток → BE-261, BE-262.
- FL-54: демо-сид не меняет уже созданные меню: составы появятся только в днях, которых ещё нет в базе. Проверить на планшете, что состав читается, а внизу списка горит «Перекус».
- BE-270: миграция `062` добавляет одну цитату — прежнюю из приложения. Пока она одна, у всех учеников «Мысль дня» одинаковая: заполнить список в панели (на демо-стенде `npm run seed:demo` добавит шесть пословиц).
- BE-270: сначала сервер, потом новый APK: со старым сервером карточки «Мысль дня» в новом приложении не будет. Прежние APK показывают зашитую цитату.

## Дополнения к UI_AUDIT после сверки с main

AW-22 также проверить при 360 и 1024, включая режимы, дату и прокрутку матрицы. FL-25 проверить без запроса настроек до входа. FL-28 включает повтор после 503 во всех провайдерах. FL-29 включает изображения в ленте и просмотрщике.

## AW-23 Admin-web: ширина шапки и очереди [x]
- 2026-12-24 · шапка, пользователи и импорт МЭШ помещаются на 320–390, «Выполнено» на 1024 видно ADMIN и STAFF; layout.browser.mjs.
Проверить обновлённую шапку на 320–390 и «Выполнено» у ADMIN и STAFF на 1024. На 320 при открытом импорте МЭШ измерено переполнение документа на 6 px RU и 10 px EN.
## AW-24 Admin-web: доступ к отзывам и пользователям [x]
- 2026-12-24 · уже 1024 px строка таблицы отзывов и пользователей — карточка, действия видны без прокрутки; имя пользователя — кнопка профиля; layout.browser.mjs.
На телефоне и 1024 доступны отзыв и действия, имя и переход в профиль видны без наведения.
## AW-25 Admin-web: доступность общих компонентов [x]
- 2026-12-24 · подписи связаны с полями и кнопки названы во всех шести разделах и окнах, цели 48 px уже 1024 px и на сенсорных экранах, высокие окна прокручиваются; axe WCAG A/AA — 0 нарушений на 390 и 1440; layout.browser.mjs.
Поля связаны с подписями во всех шести разделах аудита, кнопки имеют имена, фокус виден, цели от 48 px, контраст текста от 4,5 к 1. Проверить вход при малой высоте.
## AW-26 Admin-web: охват объявления [x]
Перед отправкой понятна общая аудитория.
## FL-30 Flutter: доступность команд [x]
- 2026-12-24 · имена, выбранное состояние и фокус у команд, цели от 48 dp, контраст от 4,5 в обеих темах; общий виджет TapTarget; исправлен белый заголовок на белом в 6 экранах; тесты обходят 19 экранов
Имена, выбранное состояние и фокус в столовой, рейтингах и навигации, цели от 48 dp включая возврат, ДЗ и календарь, контраст от 4,5 к 1.
## FL-31 Flutter: ширина уроков и сервисов [x]
- 2026-12-24 · название урока в две строки, на 320 слова не рвутся, главная и расписание до 760, плитки сервисов в 2–4 колонки
Название урока в две строки, сетка сервисов на 320, ограничение ширины главной и расписания на планшете и ПК, включая STAFF.
## FL-32 Flutter: клавиатура [x]
- 2026-12-24 · вход: переход к паролю и отправка с клавиатуры, кнопка над клавиатурой; в заявке кнопка закреплена. На устройстве не проверено
Проверить на устройстве доступ к полю и следующей команде входа и заявки.
## FL-38 Flutter: карта территории кампуса (F-02, этап 1) [x]
Карта с корпусами, поиском и карточками вместо списка кабинетов на плитке «Карта». Третья итерация (2026-12-24): плитки вместо одного снимка, раскладка подписей, возврат камеры, поиск по синонимам, светлая палитра. Не проверено на настоящем телефоне. Дальше: проверить дорожки и входы на месте, получить у гимназии список кабинетов по корпусам и согласие на использование схемы.

## FL-33 Flutter: доступ к рейтингам и оценкам [x]
- 2026-12-24 · рейтинги видят ученик и администрация, кнопка в уроке только у ученика, личные оценки скрыты у учителя и сотрудника
Скрыть рейтинги у учителя и сотрудника включая урок, личные оценки у учителя.
## AW-32 Admin-web: «+» в шахматке добавлял урок не тому классу [x]
- 2026-12-24 · класс и звонок берутся из ячейки, расписание ищется при сохранении; `panel.browser.mjs`.
HIGH, найдено при AW-27: окно брало расписание класса из фильтра, а если дня у класса не было — расписание, открытое до этого.

## AW-27 Admin-web: форма урока до загрузки учителей [x]
- 2026-12-24 · учитель и предмет выбираются явно («Выберите учителя»), пустой выбор не отправляется; так же в замене, назначениях и режиме учителей; panel.browser.mjs.
Форма, открытая сразу после загрузки «Расписания», показывает первого учителя выбранным, но отправляет пустой `teacherId`: сервер отвечает 400, на экране «Request failed with status code 400». Где: `ScheduleView.tsx`, `handleOpenAddLessonModal`. Готово, когда: до загрузки списков кнопка недоступна или в списке стоит «Выберите учителя»; тест.

## FL-39 Чувствительные данные в логах [x]
- 2026-12-25 · приложение пишет только через `AppLog` (тип сбоя, статус, маршрут без id), панель — через `logFailure` (раньше в консоль попадал токен администратора из ошибки axios), журнал запросов сервера — через `maskPath`. Повтор ловят `app_log_test.dart`, `avoid_print: error`, `no-console` в oxlint.
Зачем: 81 `print` писал в системный лог адреса запросов и расписание целиком, в том числе в release. Правила — [logging.md](engineering/logging.md).

## FL-40 Flutter: размер картинок сюжетов и меню [x]
- 2026-12-25 · `sizedImage` ограничивает декодирование размером показа; кэш картинок «Главной» 92,7 → 4 МБ. Замеры — [аудит](engineering/performance-audit-2026-12.md).
- Зачем: `story_card`, `story_image` и `canteen_menu_screen` декодируют сетевые картинки в полном размере.
- Готово, когда: декодирование ограничено размером показа с учётом плотности; память «Главной» измерена до и после.

## FL-41 Flutter: размытие под нижней панелью [x]
- 2026-12-25 · размытие стоило около 60 МиБ; панель непрозрачна, вид сверен на планшете в светлой теме. Замеры — [аудит](engineering/performance-audit-2026-12.md).
- Зачем: `BackdropFilter` в `main.dart` работает на каждом кадре всех вкладок; «Главная» держит 137 МиБ GL.
- Готово, когда: вклад измерен отключением; если он больше шума, размытие заменено без заметной разницы вида.

## FL-42 Flutter: вкладки строятся при первом открытии [x]
- 2026-12-25 · вкладка строится при первом открытии и сохраняется; запросов при входе 11 → 6. Замеры — [аудит](engineering/performance-audit-2026-12.md).
- Зачем: `IndexedStack` в `main.dart` сразу строит четыре вкладки и запускает их запросы.
- Готово, когда: при входе уходят запросы только «Главной»; состояние открытых вкладок сохраняется.

## FL-43 Flutter: пакет `image` [x]
- 2026-12-25 · декодирует движок, из `image` остался кодировщик JPEG; APK −0,98 МБ. Замеры — [аудит](engineering/performance-audit-2026-12.md).
- Зачем: 0,94 МБ кода ради сжатия фото профиля.
- Готово, когда: фото сжимает `image_picker` или системный кодек, `test/directory_avatar_test.dart` и тесты кодировщика зелёные, APK меньше; либо записано, почему пакет нужен. EXIF и ограничения BE-255 сохранены.

## FL-44 Flutter: открытие карты за 0,5 с [x]
- 2026-12-25 · полная чёткость через 0,41 с (`mapSharpMs`), загрузка идёт во время перехода. Замеры — [аудит](engineering/performance-audit-2026-12.md).
- Зачем: от нажатия до полной чёткости 0,68 с; карта начинает рисоваться после перехода, первый кадр UI — 40–55 мс.
- Готово, когда: `mapOpenMs` ≤ 500 без роста пропусков кадров в переходе.

## FL-45 Flutter: замеры на бюджетном Android и iPhone [ ]
- Зачем: цели памяти рассчитаны на телефон, а измерен только планшет.
- Готово, когда: `device.mjs` пройден на Android с 3–4 ГБ памяти, iOS измерен в Instruments; baseline записан в `performance.md`.

## FL-46 Flutter: медленный кадр при закрытии карты [ ]
- Уточнено 2026-12-25 (10 прогонов): к маршруту и FL-44 кадр не относится. Первый кадр обратного перехода рисует обе страницы: 19–33 мс после маршрута, 18–34 мс без него, прогрев картой не помогает. Значения 41–43 мс не повторились.
- Зачем: на закрытии теряется 1–2 кадра.
- Готово, когда: первый кадр закрытия (`slow` в `device.mjs map frames`) ≤ 16,7 мс без отказа от перехода; проверить переход без прозрачности.

## FL-47 Flutter: память карты [ ]
- Зачем: пик 800–840 МиБ в здании при цели 550, после закрытия остаётся около 100 МиБ при цели 60. На телефоне с 3–4 ГБ это может закрыть приложение.
- Готово, когда: внутри здания наружная сцена не держит полный набор тайлов, после закрытия остаётся ≤ 60 МиБ, замер на бюджетном Android (FL-45) пройден.

## FL-48 Выпуск: ключ подписи и имя пакета [ ]
- Зачем: релиз подписан отладочным ключом, пакет — `com.example.primakov_app`. В магазин так нельзя, а смена ключа потребует переустановки у всех.
- Готово, когда: владелец создал ключ и хранит его вне git, имя пакета постоянное.

## FL-49 Flutter: токен в защищённом хранилище [ ]
- Зачем: токен входа лежит в `SharedPreferences` открытым текстом. Из резервных копий он исключён.
- Готово, когда: токен в Keystore/Keychain, старый перенесён без повторного входа.

## FL-50 Flutter: «Заявки» открывают форму [x]
- 2026-12-26 · тесты приложения 483/483, сценарий «Заявка» на локальном стенде пройден (до правок по ревью) · плитка открывает форму, «Мои заявки» — вторая вкладка. Подробности необязательны, черновик переживает смену вкладки, загрузка списка не блокирует отправку. На устройстве не проверено.
- Зачем: решение владельца — сначала подача, потом список; кнопка «Новая заявка» внутри списка была неочевидна.
- Где: `flutter/lib/screens/requests/`, `request_provider.dart`
- Размер: small; Риск-флаги: —; Зависит от: FL-27

## FL-51 Flutter: истории без меню, свайп и нажатие [x]
- 2026-12-26 · тесты приложения 500/500 · меню «назад, стоп, вперёд» убрано; свайп за пальцем, нажатие слева и справа, пауза на время удержания. Для экранного диктора — действия «Следующая/Предыдущая история» и без автолистания, для клавиатуры — стрелки и Esc. На устройстве не проверено.
- Зачем: решение владельца — меню мешает, переход жестами.
- Где: `story_viewer_screen.dart`, `test/stories_test.dart`
- Размер: small; Риск-флаги: —; Зависит от: FL-19

## BE-265 Лайки историй [x]
- 2026-12-26 · тесты backend 3934/3934 с Postgres (6 наборов упали по таймауту под параллельной нагрузкой и прошли при повторе), приложения 510/510, панели 47/47 и 35/35 в браузере · миграция `060`; `PUT` и `DELETE /stories/:id/like`, `GET /stories/:id/likes`. Число лайков видят ещё и учителя, как число просмотров. На устройстве не проверено. Ревью: CRITICAL и HIGH нет; остаток → BE-267, FL-52.
- Зачем: просьба владельца — ученик ставит лайк в истории, админка показывает число лайков и кто их поставил.
- Где: новая миграция (`story_likes`), `application/story/`, `storyRoutes.ts`, `story_viewer_screen.dart`, `StoriesView.tsx`
- Готово, когда: лайк ставится и снимается, повторный не удваивается; ученик видит только свой лайк; список поставивших доступен только администрации.
- Размер: large; Риск-флаги: миграция, эндпоинты, ПДн; Зависит от: FL-51

## BE-266 Музыка в историях [x]
- 2026-12-26 · тесты backend 3945/3945 с Postgres, приложения 522/522, панели 47/47 и 36/36 в браузере · трек задаётся https-ссылкой: миграция `061`, поле `musicUrl`, прослушивание в форме панели, `audioplayers` в приложении. История с музыкой идёт 15 секунд вместо 6. Сборки Android (debug) и web проходят из пути без кириллицы; из рабочей папки обе падают из-за самого пути. Звук на устройстве не проверен. Ревью: CRITICAL и HIGH нет; загрузка файла с компьютера → BE-268, найдено рядом → AW-36.
- Зачем: просьба владельца — при просмотре истории звучит музыка, трек добавляют в админке.
- Где: новая миграция, `storySchemas.ts`, `StoriesView.tsx`, `story_viewer_screen.dart`
- Готово, когда: трек звучит при просмотре, замолкает на паузе, при переходе и закрытии; есть кнопка «без звука»; ошибка загрузки не мешает истории.
- Размер: large; Риск-флаги: миграция, контракт API, загрузка файлов, зависимость (плеер), права на музыку; Зависит от: FL-51

## BE-268 Загрузка файлов музыки и обложек из панели [x]
- 2026-12-28 · тесты backend 3421/3421 (634 без Postgres пропущены), панель 57/57, браузер 46/46 · сделана музыка: выбор файла (MP3/M4A до 10 МБ), проверка по содержимому, квота 500 МБ, раздача `/media/stories`, суточная очистка, том Docker, nginx, бэкап файлов; макет — Figma, страница 08, узел `68:567`. Загрузка обложек вынесена в BE-277. На устройстве и на настоящем nginx не проверено.
- Зачем: BE-266 принимает только ссылку. Если файла нет в интернете, его сначала нужно где-то разместить; для обложек то же самое.
- Где: новый эндпоинт загрузки, `client_max_body_size` nginx (сейчас 1 МБ), том Docker и бэкап, `StoriesView.tsx`
- Готово, когда: файл выбирают с компьютера; тип проверяется по содержимому, размер ограничен; файл удалённой истории стирается.
- Размер: large; Риск-флаги: загрузка файлов, деплой, место на диске; Зависит от: BE-266

## BE-277 Загрузка обложек историй файлом из панели [ ]
- Зачем: остаток BE-268: обложку по-прежнему задают ссылкой.
- Где: `storyMusicUpload.ts` и `FileMediaStorage` как образец, `StoriesView.tsx`; сначала макет
- Готово, когда: картинку выбирают с компьютера; тип проверяется по содержимому, размер ограничен, EXIF убирается.
- Размер: small; Риск-флаги: загрузка файлов, ПДн; Зависит от: BE-268

## BE-278 Загрузка файлов: пределы на скачивание и квоту [ ]
- Зачем: ревью BE-268 (MEDIUM, LOW). На `/media` только 1500 запросов в минуту с IP: по одной ссылке можно забить канал. Квота 500 МБ проверяется не атомарно, и одна учётка может занять её целиком на сутки.
- Где: `mediaRoutes.ts`, nginx (`limit_conn`), порт 3000 открыт и мимо nginx; `UploadStoryMusicUseCase.ts`
- Готово, когда: ограничены одновременные скачивания с адреса; проверка квоты и запись идут по очереди.
- Размер: small; Риск-флаги: деплой; Зависит от: BE-268

## AW-36 Admin-web: у истории нельзя убрать обложку и ссылку [ ]
- Зачем: форма шлёт `undefined` вместо пустой строки, и сервер оставляет прежние `imageUrl`, `linkUrl` и `linkText`, хотя панель пишет «обновлена».
- Где: `admin-web/src/pages/StoriesView.tsx`, `handleSubmit` (для `musicUrl` исправлено в BE-266)
- Готово, когда: очищенное поле очищается и на сервере; есть браузерный тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-267 Срок хранения просмотров и лайков историй [ ]
- Зачем: ревью BE-265 (MEDIUM). История удаляется только мягко, поэтому `story_views` и `story_likes` хранят связь «ученик — история — время», пока существует учётка.
- Где: `DataRetentionWorker`, `PostgresStoryRepository.ts`
- Готово, когда: просмотры и лайки историй, истёкших или удалённых раньше срока хранения, стираются; срок назвал владелец.
- Размер: small; Риск-флаги: ПДн, необратимое удаление; Зависит от: BE-265, решение владельца

## FL-52 Flutter: сброс историй при смене учётки [ ]
- Зачем: ревью BE-265 (LOW). `storyProvider` не сбрасывается при выходе: до загрузки ленты следующий пользователь видит чужие отметки, а лайк, который ещё отправлялся, может уйти с его токеном.
- Где: `flutter/lib/providers/story_provider.dart`; проверить тот же случай в остальных провайдерах
- Готово, когда: после выхода и входа под другой учёткой прежних отметок нет, очередь лайков очищена; есть тест.
- Размер: small; Риск-флаги: ПДн; Зависит от: BE-265

## BE-264 Планы: индексы и журнал [ ]
- Зачем: у `schedules(date)` и `lessons(room_building, room_number)` нет индексов под расписание кабинета; команды `npm run indoor` не пишут в журнал аудита, а откат не записывает `allowReopen`.
- Готово, когда: `EXPLAIN` на школьном объёме данных показал, нужны ли индексы; действия из консоли и подтверждение `allowReopen` видны в журнале.

## WEB-01 Веб-карта: перечень объектов для гостей [ ]
- Зачем: набор в `web-map/data/allowlist.json` демонстрационный, публиковать сборку нельзя.
- Готово, когда: гимназия утвердила объекты и тексты, `npm run data:review` подтверждён владельцем, надпись «Демо» снята.

## WEB-02 Веб-карта: Safari, iPhone и бюджетный Android [ ]
- Зачем: проверены только Chrome на Windows и на Galaxy Tab S9+.
- Готово, когда: открытие, жесты и вид проверены на iPhone и на Android с 3–4 ГБ памяти; время до интерактивности ≤ 2 с на настоящей сети.

## WEB-03 Веб-карта: ровные 60 кадров в полётах камеры [ ]
- 2026-12-25 · частично: на планшете доля пропусков в полётах упала вдвое (приближение 12,2 → 5,6%, выбор 4,6 → 1,2%, общий вид 3,8 → 1,2%; холодные тайлы, 5 повторов). Свечение готовится один раз, невидимые уровни тайлов не рисуются, в движении заказывается один тайл. Полный запрет заказов в движении даёт 1,6%, но чёткость приходит на 0,4–1 с позже — не принят.
- Зачем: при приближении ещё пропускается около 5% кадров (P99 66 мс), смена темы не улучшена.
- Готово, когда: в `web-map/scripts/device.mjs` P99 всех шагов ≤ 16,8 мс.

## FL-53 Flutter: экран урока без лишнего, переходы к кабинету и преподавателю [x]
- 2026-12-26 · тесты приложения 536/536, `flutter analyze` без ошибок · «Напомнить за 10 минут» ничего не делала и убрана; кнопки «в дедлайны» нет: задания попадают туда сами (`AutoHomeworkSyncUseCase`). Профиль больше не хранится в памяти после закрытия: раньше контакты мог увидеть следующий пользователь. Backend не менялся. Ревью: один HIGH и MEDIUM исправлены. На устройстве не проверено.
- Зачем: просьба владельца — на экране много лишнего, а нужного нет: маршрута до кабинета, его расписания, расписания преподавателя.
- Где: `lesson_detail_screen.dart`, `user_profile_detail_screen.dart`, `campus_map_screen.dart`, `room_schedule_screen.dart`, `test/lesson_detail_test.dart`
- Готово, когда: кабинет — просто текст, маршрут и расписание кабинета открываются кнопками; профиль преподавателя показывает его уроки и кабинеты по дням; кнопок, которые ничего не делают, нет.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-54 Flutter: вкладка «Перекус» и состав блюда на планшете [x]
- 2026-12-27 · тесты приложения 548/548, демо-сид 18/18 на Postgres, `flutter analyze` без ошибок · в самом низу списка горит последняя секция; нажатая вкладка держится до ручной прокрутки; экран открывается на приёме пищи по московскому времени (раньше после загрузки всегда был завтрак). От 600 dp в карточке полный состав, БЖУ и аллергены, на телефоне карточка прежняя. В демо-меню добавлены составы. Backend API не менялся. На устройстве не проверено. Ревью: CRITICAL и HIGH нет, MEDIUM исправлен; остаток (LOW): при прокрутке клавишами на ПК вкладка не следует за списком, обновление возвращает к началу секции.
- Зачем: просьба владельца — до «Перекуса» вкладка не доходила; на планшете есть место для состава.
- Где: `canteen_menu_screen.dart`, `demoContent.ts`, `test/canteen_menu_test.dart`
- Готово, когда: внизу списка горит «Перекус»; на планшете виден состав целиком.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-269 Отзывы на блюда столовой [ ]
- Зачем: просьба владельца, отложена им самим: «добавить возможность оставить отзыв на блюдо в следующий раз».
- Где: новая миграция, `application/canteen/`, `canteenRoutes.ts`, `canteen_menu_screen.dart`, `CanteenView.tsx`
- Учесть: блюдо в меню — отдельная строка на каждый день (`menu_items`), поэтому отзывы об одном блюде за разные дни сами не сложатся; автора отзыва видит только SUPERADMIN, как у отзывов об учителях.
- Готово, когда: ученик ставит оценку блюду и пишет комментарий, повторный отзыв заменяет прежний; в панели видны средняя оценка и тексты; отзывы удаляются по сроку хранения.
- Размер: large; Риск-флаги: миграция, эндпоинты, ПДн; Зависит от: —

## FL-55 Flutter: расчёт оценки — оценки 2–5 и коэффициент 1–3 [x]
- 2026-12-27 · тесты приложения 565/565, `flutter analyze` без ошибок · вместо пяти готовых кнопок — выбор коэффициента 1/2/3 и кнопки 2, 3, 4, 5. Вместо «Выходит 5? НЕТ (4)» показана итоговая оценка, округлённая как на сервере. Лист прокручивается, переведён на английский, работает на 320 dp и с крупным шрифтом; вынесен в `grade_calculator_sheet.dart`. Backend не менялся. На устройстве не проверено. Ревью: CRITICAL и HIGH нет, MEDIUM и LOW исправлены.
- Зачем: просьба владельца — не было двойки, тройки с коэффициентом 2 и коэффициента 3.
- Где: `grades_screen.dart`, `grades/grade_calculator_sheet.dart`, `models/grades.dart`, `test/grade_calculator_test.dart`
- Готово, когда: любую оценку 2–5 можно добавить с коэффициентом 1, 2 или 3.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-56 Карта: корпус B, маршруты между корпусами и этажами [x]
- 2026-12-27 · тесты приложения 583/583, backend на Postgres: SeedDemo 19/19, полный прогон 3943/3946 (3 таймаута пансиона под нагрузкой, отдельно 71/71), tsc, ESLint и `flutter analyze` без ошибок · демо-планы собраны заново: корпус B по указателю и схемам (3 этажа), спортивный блок, корпус A, внутренние переходы между ними. Между помещениями маршрут предпочитает переход улице; «Маршрут» у столовой и сцены ведёт в само место; кабинет находится по «B120». Повторный `seed:demo` обновляет прежние демо-занятия на месте. API и схема БД не менялись. На устройстве не проверено. `new_building_1floor.jpg` на самом деле 2 этаж (лектории 240–241), 1 этаж — `305702.jpg`. Ревью: два HIGH (дубли занятий при повторном сиде, путь с улицы сквозь здания) исправлены
- Зачем: просьба владельца — ученикам недоступна навигация. Причина не в роли: у корпуса 8–11 не было плана, а кнопка «Маршрут» есть только там, где план есть; между корпусами вёл лишь путь по улице.
- Где: `flutter/tool/campus_map/`, `demoIndoor.json`, `demoContent.ts`, `domain/routing.dart`, `domain/map_point.dart`, `rendering/floor_labels.dart`
- Готово, когда: ученик строит маршрут между любыми открытыми помещениями корпусов A и B и спортивного блока, в том числе между этажами и без лестниц, не выходя на улицу.
- Размер: large; Риск-флаги: —; Зависит от: —

## FL-57 Карта: настоящие номера корпуса A и этаж −1 [ ]
- Зачем: на `old_building_scheme.jpg` номера не читаются, поэтому кабинеты корпуса A условные; гардеробов (этаж −1) на схемах нет.
- Готово, когда: есть список кабинетов корпуса A или схема в хорошем качестве, и номера в приложении совпадают с дверями.
- Размер: small; Риск-флаги: —; Зависит от: схемы от владельца

## FL-58 Flutter: новости на главной — листание нажатием, «Читать полностью» по необходимости [x]
- 2026-12-27 · тесты приложения 593/593, `flutter analyze` без ошибок · «Читать полностью» и «Свернуть» есть только у текста, который не поместился в пять строк (было три) при текущей ширине и шрифте. Нажатие на левую или правую половину текста и горизонтальный свайп листают новости; следующая открывается свёрнутой. Вертикальный свайп по карточке теперь прокручивает главную, а не листает новости. Точки убраны: есть счётчик и стрелки. Карточка вынесена в `news_card.dart`. Backend не менялся. На устройстве не проверено. Ревью: CRITICAL и HIGH нет, MEDIUM (после обновления ленты показывалась другая новость) и LOW исправлены; остаток (LOW): при увеличенном межбуквенном интервале из настроек системы кнопка может не появиться.
- Зачем: просьба владельца — кнопки были и у коротких новостей, листать можно было только стрелками, свайпом и точками.
- Где: `home_screen.dart`, `home/news_card.dart`, `test/news_card_test.dart`
- Готово, когда: у короткой новости нет «Читать полностью»; нажатия слева и справа листают новости.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-59 Flutter: подставные тексты новостей [x]
- 2026-12-28 · тесты приложения 680/680 (новые падали на старом коде), `flutter analyze` без ошибок и предупреждений · `_sanitizeNewsContent` удалена, показан текст сервера; обрезанных текстов в демо-данных нет. На устройстве не проверено.
- Зачем: `_sanitizeNewsContent` заменяет текст новости, который кончается на «...», выдуманным: по слову в заголовке («лагерь», «шахмат», «ии») показывает чужие даты и кабинеты вместо написанного администрацией.
- Где: `flutter/lib/screens/main/home/news_card.dart`; полные тексты перенести в демо-данные, если там есть обрезанные
- Готово, когда: приложение показывает ровно то, что пришло с сервера; есть тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-60 Flutter: карточка столовой на главной не вмещает крупный шрифт [x]
- 2026-12-28 · тесты приложения 680/680 (новые падали на старом коде), `flutter analyze` без ошибок и предупреждений · карточки «Дедлайны» и «Столовая» растут вместе с текстом и равны по высоте; поправлены ещё две строки главной. Роли STUDENT, TEACHER, STAFF при 1, 1,5 и 2. На устройстве не проверено.
- Зачем: на 320 dp при масштабе шрифта 1,5 содержимое карточки выше её на 65 px и обрезается.
- Где: `flutter/lib/screens/main/home/cards.dart` (карточка со входом в меню столовой, около строки 346)
- Готово, когда: на 320 dp при масштабах 1,5 и 2 переполнений на главной нет; есть тест.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-270 «Мысль дня»: список цитат из панели [x]
- 2026-12-27 · тесты backend 3980/3980 с Postgres (в общем прогоне SeedDemo упал один раз под нагрузкой, отдельно 20/20), приложения 601/601, панели 47/47 и 39/39 в браузере; на локальном сервере проверены выбор цитаты, права и аудит · миграция `062`, `/api/quotes`, раздел «Мысль дня» в панели. Каждый день (по Москве) у пользователя следующая цитата списка, у разных пользователей — разный сдвиг. Без цитаты карточка в приложении скрыта. На устройстве не проверено. Ревью `code-reviewer`, `security-reviewer`, `database-reviewer`: CRITICAL, HIGH и MEDIUM нет; два LOW исправлены, оставлены: список читается целиком при каждом открытии главной, повторный демо-сид возвращает удалённые демо-цитаты.
- Зачем: просьба владельца — цитаты управляются из админки, меняются и разные у всех учеников; раньше в приложении была одна зашитая.
- Где: `application/quote/`, `quoteRoutes.ts`, `admin-web/src/features/quotes/`, `home/quote_card.dart`, `quote_provider.dart`
- Готово, когда: администратор ведёт список; цитата меняется каждый день; у разных учеников в один день цитаты разные.
- Размер: large; Риск-флаги: миграция, эндпоинты; Зависит от: —

## BE-271 Заявки: по умолчанию невыполненные и категория «Другое» [x]
- 2026-12-28 · тесты backend 3353 без провалов (630 без БД пропущены), Postgres 658/658, приложения 614/614, панели 48/48 и 39/39 в браузере · в приложении и панели по умолчанию только новые и в работе, остальные — фильтром; категория `OTHER` (миграция `063`); `GET /api/requests` отдаёт открытые первыми, иначе старая открытая заявка не попадала на первую страницу. На устройстве не проверено. Старые APK показывают `OTHER` как «Техника». Ревью `code-reviewer`, `database-reviewer`: один HIGH (порядок своих заявок) исправлен.
- Зачем: просьба владельца — выполненные заявки лежат вместе с остальными и мешают; не хватает категории.
- Где: `requestSchemas.ts`, миграция `063`, `flutter/lib/screens/requests/`, `admin-web/src/pages/RequestsView.tsx`
- Готово, когда: по умолчанию видны новые и взятые в работу, остальные — через фильтр; категория «Другое» / «Other» создаётся из приложения и видна в панели.
- Размер: small; Риск-флаги: миграция, контракт API; Зависит от: —

## FL-61 Flutter: экран входа на планшете [x]
- 2026-12-27 · тесты приложения 607/607 · форма по центру, не шире 420; надпись на кнопке больше не обрезается, в том числе при крупном шрифте
- Зачем: просьба владельца — на планшете поля и кнопка растянуты на весь экран, у «Sign In» срезан низ буквы «g».
- Где: `flutter/lib/screens/auth/login_screen.dart`, `test/adaptive_layout_test.dart`
- Готово, когда: на ширине 800 и 1400 форма по центру; надпись помещается при масштабах 1 и 2.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-62 Flutter: обрезанные надписи на кнопках высотой 48 [x]
- 2026-12-28 · тесты приложения 680/680 (новые падали на старом коде), `flutter analyze` без ошибок и предупреждений · свои отступы у трёх кнопок; форма выезда прокручивается, её строки переносятся. На устройстве не проверено.
- Зачем: отступы темы (16 сверху и снизу) оставляют тексту 16 px, буквы срезаются — та же причина, что в FL-61.
- Где: `boarding_screen.dart` («Подать заявление на выезд», «Самоотметка»), `settings_screen.dart` («Выйти из аккаунта»)
- Готово, когда: надписи помещаются целиком при масштабах 1 и 2; есть тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-63 Карта: крытый переход между корпусами A и B, дорожка вокруг гимназии [x]
- 2026-12-27 · тесты приложения 612/612, веб-карта 26/26, планы и кампус на backend 192 (37 тестов на Postgres пропущены) · переход виден на карте и на плане 1 этажа; дорожка — одна непрерывная лента вместо обрывков; убрана красная полоса вдоль забора, которой нет на схемах. В веб-карте для гостей переход не публикуется, пока владелец не решит иначе. На устройстве не проверено.
- Зачем: просьба владельца — корпуса на карте не соединялись, дорожка у гимназии была неточной.
- Где: `flutter/tool/campus_map/`, `campus_map.json`, `demoIndoor.json`, `campus_palette.dart`, `web-map/contract`, `web-map/data/allowlist.json`
- Готово, когда: переход касается обоих корпусов; дорожка непрерывна, не заходит на здания и за ограду.
- Размер: small; Риск-флаги: —; Зависит от: FL-56

## AW-37 Admin-web: значок раздела «Рейтинги учителей» — обычная звезда [x]
- Зачем: значок-розетка (`badge`) непонятен и похож на значок мишленовского гида (список владельца).
- Где: `admin-web/src/app/sections.ts`; в Figma — `Sidebar` и экраны панели (`admin-icon/star`). В приложении звезда уже стояла.
- Готово, когда: в меню панели у раздела обычная звёздочка, макет совпадает с кодом.
- Размер: trivial; Риск-флаги: —; Зависит от: —
- 2026-12-28 · тесты панели 49/49, lint и build проходят · `badge` → `star` в разделах панели, так же в макете

## BE-272 Заявки: новые карточки — статус, категория, описание, автор, исполнитель [x]
- 2026-12-28 · тесты backend 3358 без провалов (632 без БД пропущены), Postgres 660/660, приложения 615/615, панели 53/53 и 39/39 в браузере · API отдаёт `creatorName`/`assigneeName`; карточки в панели и список в приложении по новому макету; подписи статуса, приоритета и категории в панели RU/EN. Студент исполнителя не видит (BE-252). На устройстве не проверено.
- Зачем: просьба владельца — дизайн заявок не нравится.
- Где: `PostgresRequestRepository.ts`, `RequestsView.tsx`, `request_list.dart`; в Figma — `RequestCard`, `RequestsView`, «Мои заявки — список»
- Готово, когда: в карточке сразу видны статус, категория, описание, автор и исполнитель.
- Размер: large; Риск-флаги: ПДн, контракт API (только новые поля); Зависит от: BE-271

## BE-273 Рейтинг учителей: новый дизайн [x]
- Зачем: вторая половина задачи владельца «Дизайн заявок и рейтинга учителей»: должно быть понятно, что означает оценка и из скольких ответов она получена.
- Где: `RatingsView.tsx`, экран рейтинга в приложении; сначала Figma
- Готово, когда: у оценки есть пояснение и число ответов в приложении и панели.
- Размер: large; Риск-флаги: ПДн, возможно контракт API; Зависит от: —
- 2026-12-28 · тесты приложения 619/619, панели 57/57 и 40/40 в браузере · API не менялся; в панели карточки учителей «из 5» и число оценок, исправлена шкала «из 10»; в приложении средняя и число оценок у администрации, пояснение шкалы у ученика, строки RU/EN; чужие отзывы не остаются после сбоя загрузки. Макет: `66:11858`, `66:11884`, `7:2908`, `7:18659`

## BE-274 Рейтинг учителей: показывать ли среднюю ученикам [ ]
- Зачем: сейчас цифры видит только администрация (API отдаёт отзывы только ей). Показ ученикам меняет доступ к данным об учителях — ждёт решения владельца; связано с СОП.
- Где: `ratingRoutes.ts`, `teacher_ratings_screen.dart`
- Готово, когда: решение принято; если да — ученик получает только среднюю и число ответов, при малом числе ответов ничего.
- Размер: small; Риск-флаги: RBAC, ПДн, контракт API; Зависит от: решение владельца

## FL-65 Скроллбар в выпадающих меню [x]
- 2026-12-28 · приложение 625/625, панель 58/58 и 46/46 в браузере, lint и build проходят · общая полоса прокрутки в обеих темах приложения и в списке уведомлений панели; макет в Figma на Playground
- Зачем: меню оформлены в стиле приложения, а полоса прокрутки в них стандартная (список владельца).
- Где: `app_theme.dart`, `Header.tsx`, `index.css`; в Figma — «Скроллбар выпадающих меню»
- Готово, когда: полоса оформлена в общем стиле во всех таких меню.
- Размер: trivial; Риск-флаги: —; Зависит от: —
- Не тронуто: списки `<select>` в панели рисует браузер; чтобы оформить и их, нужна замена на своё меню.

## BE-279 Импорт историй из Excel [x]
- 2026-12-28 · тесты backend 3445/3445 (634 без Postgres пропущены), панель 58/58 и 48/48 в браузере, tsc, ESLint и сборка проходят · шаблон, предпросмотр с ошибками по строкам, подтверждение, повтор без дублей. Новые зависимости `read-excel-file`, `write-excel-file` (используется сборка `universal`). Файл разбирается в отдельном процессе с пределом памяти и времени: ревью нашло, что файл на 1 КБ ронял сервер. На настоящем сервере, nginx и в Excel на устройстве не проверено.
- Зачем: список владельца — загружать файл, разбирать его и добавлять истории по общему правилу импорта.
- Где: `application/import/`, `application/story/ImportStoriesUseCase.ts`, `routes/storyImport.ts`, `ExcelImportDialog.tsx`; макет — Figma, страница 08, узел `71:6969`
- Готово, когда: шаблон скачивается; предпросмотр показывает ошибки по строкам и ничего не пишет; подтверждение добавляет истории; повторная загрузка не создаёт дубли.
- Размер: large; Риск-флаги: эндпоинты, загрузка файлов, зависимости; Зависит от: —

## BE-280 Истории: английские заголовок и текст [ ]
- Зачем: общее правило владельца «тексты из панели — на русском и английском»; у историй есть только русские поля, поэтому и в шаблоне импорта их нет.
- Где: миграция, `storySchemas.ts`, `storyImportSheet.ts`, `StoriesView.tsx`, плеер историй в приложении
- Готово, когда: английские тексты вводятся в панели и в файле импорта и показываются в английском интерфейсе.
- Размер: large; Риск-флаги: миграция, контракт API; Зависит от: BE-279

## BE-281 Очередь разбора файлов импорта без предела [ ]
- Зачем: файлы разбираются по одному, каждый не дольше 5 с, но ожидающих может быть сколько угодно.
- Где: `infrastructure/spreadsheet/readSheetIsolated.ts`
- Готово, когда: при длинной очереди сервер отвечает «повторите позже».
- Размер: trivial; Риск-флаги: —; Зависит от: BE-279

## BE-282 Обновить semver (зависимость jsonwebtoken) [ ]
- Зачем: `npm audit` сообщает об одной проблеме средней важности (ReDoS, GHSA-rfgr-cjwv-66j6); была и до BE-279.
- Где: `backend/package-lock.json`
- Готово, когда: `npm audit` без замечаний.
- Размер: trivial; Риск-флаги: зависимости; Зависит от: —
- BE-285: миграция `067` добавляет таблицу отметок; сотрудникам пансиона объяснить, что отметка «уехал / не уехал» ставится в панели. Удалённые (в корзине) ученики остаются в истории до окончательного стирания.
- BE-288: решить, оставлять ли в Excel-файле журнала описания заявок (до 160 символов свободного текста): файл не очищается, когда учётку стирают.

## BE-300 Журнал аудита и календарь меню не работают на базе сервера [x]
- 2026-12-29 · тесты backend 3621/3621 без БД, Postgres 698/698, tsc и ESLint чистые; наборы журнала, меню и блюд — 45/45 и поверх старой схемы · миграция `072`
- Зачем: на сервере `canteen_menu.meal_type` — ENUM из старого init.sql, а код сравнивает и вставляет текст. Журнал отвечал 500 (`UNION types text and meal_type cannot be matched`), заполнение недели меню — ошибкой типов. Тесты шли на чистой базе и этого не видели.
- Где: `072_AlignCanteenMealType.sql`, `tests/integration/MigrationsCleanDatabase.test.ts`
- Готово, когда: журнал читается и неделя меню заполняется на базе, созданной старым init.sql.
- Размер: small; Риск-флаги: миграция; Зависит от: —

## BE-301 Урок с длинным названием предмета на базе сервера [x]
- 2026-12-30 · миграция `077`; причина — короткие VARCHAR в старой схеме `lessons`; тест на обеих схемах
- Зачем: полный набор Postgres-тестов поверх старой схемы показал, что урок с ДЗ и длинным названием предмета там не создаётся, а на чистой базе создаётся.
- Где: `lessons` в `tests/integration/fixtures/legacy-init.sql`, `LessonHomeworkDeadlines.test.ts`
- Готово, когда: причина найдена, и такой урок создаётся на обеих схемах.
- Размер: small; Риск-флаги: миграция; Зависит от: —

## BE-302 Дедлайн без срока [x]
- 2026-12-29 · тесты backend 3626/3626 без БД (наборы, упавшие по таймауту под нагрузкой, прошли при повторе), Postgres 699/699, tsc и ESLint чистые; ревью `code-reviewer`, `database-reviewer` — CRITICAL и HIGH нет · миграция `073`; `dueDate` в `POST /api/deadlines` можно не передавать, в ответе `null`; напоминания такие дедлайны пропускают; название из одних пробелов — `400`
- Зачем: владелец просил, чтобы обязательным было только название, а дедлайн без даты сохранялся и показывался.
- Где: `deadlineSchemas.ts`, `Deadline.ts`, `PostgresDeadlineRepository.ts`, `ProcessDeadlineNotificationsUseCase.ts`
- Готово, когда: дедлайн без срока создаётся, приходит последним в списке и не даёт напоминаний.
- Размер: small; Риск-флаги: миграция, контракт API; Зависит от: —

## FL-66 Flutter: добавление дедлайна не работает, новая форма [x]
- 2026-12-29 · тесты Flutter 690/690 (10 новых), ошибок анализатора нет · макет в Figma, страница 08, секция «Новый дедлайн (FL-66)» (`85:945`)
- Зачем: «Сохранить» ничего не делала: предмет и дата были обязательны, а сообщения об этом и об ошибке сервера показывались под шторкой. Переключатель приоритета никуда не сохранялся — убран вместе с надписью «ACADEMIC CURATOR SYSTEM V2.4».
- Где: `add_deadline_screen.dart`, `deadline_screen.dart`, `deadline_provider.dart`, `deadline_service.dart`, `api_models.dart`
- Готово, когда: дедлайн сохраняется с одним названием; дата, время, предмет и описание — по желанию; ошибка видна в форме.
- Размер: small; Риск-флаги: —; Зависит от: BE-302

## FL-67 Flutter: ошибки на экране «Дедлайны» [x]
- 2026-12-30 · ошибка и «Повторить» при сбое загрузки, карточка возвращается, если отметка не сохранилась; макета в Figma нет
- Зачем: если список не загрузился, экран пишет «Нет активных дедлайнов»; сбой отметки «выполнено» не показывается, а карточка остаётся скрытой после анимации. Виджеты `DeadlineCard` и `UpcomingDeadlinesWidget` нигде не используются — удалить.
- Где: `flutter/lib/screens/main/deadline_screen.dart`, `flutter/lib/widgets/`
- Готово, когда: при сбое видны ошибка и «Повторить», карточка возвращается, неиспользуемые виджеты удалены.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-68 Flutter: без свечений, спокойные анимации [x]
- 2026-12-29 · тесты Flutter 731/731 (44 новых, 3 вместе с `Appear` удалены), ошибок анализатора нет · макет в Figma, страница 08, секция «Без свечений, спокойные анимации (FL-68)» (`86:1250`) · ревью `flutter-reviewer`, `code-reviewer` — CRITICAL и HIGH нет, MEDIUM: рамка полей входа и проверка `elevation` добавлены; шторки, истории и экраны учителя тест не открывает · на устройстве не проверено
- Зачем: просьба владельца — убрать свечения вокруг кнопок и элементов и резкую вспышку при открытии «Сервисов» в тёмной теме. Вероятная причина вспышки — `InkSparkle`: белые искры при нажатии на вкладку, цвет нажатия на них не влияет. Плюс 12 карточек появлялись по одной, а нижняя панель пружинила.
- Где: `app_theme.dart`, `app_colors.dart`, `main.dart`, экраны и виджеты с `boxShadow`, `test/calm_ui_test.dart`
- Готово, когда: у карточек и кнопок нет теней, нажатие — обычная волна, вкладки открываются сразу.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-69 Flutter: удалить неиспользуемые виджеты и пакет flutter_animate [x]
- 2026-12-30 · удалены 3 экрана `*_old`, 7 виджетов без импортов и `flutter_animate`
- Зачем: `today_schedule_widget.dart`, `upcoming_deadlines_widget.dart` и `schedule_screen_old.dart` никто не импортирует; первые два — последние, кому нужен `flutter_animate`.
- Где: `flutter/lib/widgets/`, `flutter/lib/screens/main/`, `flutter/pubspec.yaml`
- Готово, когда: файлов и пакета нет, тесты зелёные.
- Размер: trivial; Риск-флаги: зависимости; Зависит от: —

<!-- Список владельца из NEXT_STEPS.md, по порядку; сверено 2026-12-29 -->

## FL-70 Flutter: главный экран на планшете [x]
- Зачем: отступы слева и справа съедают место: ширина ограничена 760.
- Где: `home_screen.dart`, `widgets/centered_sliver.dart`
- Готово, когда: истории, расписание, дедлайны, столовая, новости, чек-ин и успеваемость разложены плитками на всю ширину; на телефоне вид прежний.
- Размер: small; Риск-флаги: —; Зависит от: —
- 2026-12-30 · тесты Flutter 754/754 (23 новых), ошибок анализатора нет · макет в Figma, страница 08, секция «Главный экран на планшете (FL-70)» (`87:1244`) · две колонки с 720 dp, три с 1100 dp; на телефоне порядок прежний; диктор и Tab проходят колонку целиком; поворот планшета не сбрасывает открытую новость

## FL-71 Flutter: расписание на планшете, воскресенье [x]
- Зачем: огромные отступы; воскресенья в неделе нет.
- Где: `schedule_screen.dart`, `schedule/week_days.dart`, `schedule/rest_day_card.dart`
- Готово, когда: слева дни, справа уроки выбранного дня; воскресенье — короткая фраза и ссылка на дедлайны, в том числе на телефоне.
- Размер: small; Риск-флаги: —; Зависит от: —
- 2026-12-30 · тесты Flutter 780/780 (26 новых), ошибок анализатора нет · макет в Figma, страница 08, секция «Расписание на планшете, воскресенье (FL-71)» (`89:1527`) · дни слева с 720 dp; уроки в воскресенье, если они есть, показываются; заодно подпись кабинета больше не вылезает из карточки при крупном шрифте на 320 dp · на устройстве не проверено

## FL-72 Flutter: статус до урока на главной [x]
- Зачем: «До первого урока 539 минут» бесполезно.
- Где: `home_screen.dart:361`, `app_localizations.dart`
- Готово, когда: поздно вечером — «Уже поздно, пора спать» и время первого урока; меньше часа до урока — обратный отсчёт; тесты с фиксированным временем.
- Размер: small; Риск-флаги: —; Зависит от: —
- 2026-12-30 · тесты Flutter 795/795 (15 новых), ошибок анализатора нет · макет в Figma, страница 08, секция «Главный экран: статус до урока (FL-72)» (`90:2065`) · ночь — с 22:00 до 5:00, вечером время берётся из расписания на завтра; за час и больше — «Первый урок в 09:00», меньше часа — отсчёт в минутах · на устройстве не проверено

## FL-73 Flutter: порядок плиток «Сервисов» [x]
- Зачем: в расположении плиток нет логики.
- Где: `services_screen.dart`
- Готово, когда: плитки сгруппированы по смыслу (учёба, быт, обращения) для каждой роли.
- Размер: small; Риск-флаги: —; Зависит от: —
- 2026-12-30 · тесты Flutter 809/809 (14 новых), ошибок анализатора нет · макет в Figma, страница 08, секция «Сервисы: плитки по смыслу (FL-73)» (`94:1728`) · разделы «Учёба», «Жизнь в школе», «Обращения и новости»; с 720 dp четыре колонки, при крупном шрифте порог выше · обход экранов в `e2e/tests/screens.spec.mjs` ищет каждую плитку с начала списка, e2e не запускались · на устройстве не проверено

## FL-74 Flutter: рейтинг учителей — звёзды и поиск [x]
- 2026-12-30 · подсказки по фамилии, имени и отчеству, залитые звёзды; убран выдуманный список учителей при сбое сети · Figma `99:2035`
- Зачем: не видно, выбрано 4 или 5; учитель выбирается из длинного списка (их около 40).
- Где: `teacher_ratings_screen.dart:269,529`
- Готово, когда: выбранные звёзды залиты; учитель находится по первым буквам.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-304 Отчество преподавателей [x]
- 2026-12-30 · миграция `074`, необязательное `middleName`; `teacherName` теперь «Фамилия Имя Отчество»; отчество ученика видят он сам и администрация · Figma `99:2035`
- Зачем: в базе и API есть только имя и фамилия, владелец просит ФИО.
- Где: миграция, `User.ts`, `/users/teachers`, форма пользователя в панели, экраны приложения
- Готово, когда: отчество вводится в панели и показано везде, где выбирают или называют преподавателя; старые APK работают.
- Размер: large; Риск-флаги: миграция, контракт API, ПДн; Зависит от: —

## BE-305 Оценка преподавания: быстрый запуск и понятная анкета [x]
- 2026-12-30 · миграция `076`; пул вопросов, заготовка, опрос по учителю, предмету и классам; порог 5 ответов сохранён · Figma `99:2444`
- Зачем: после BE-295 и BE-296 непонятно, по кому и какому предмету опрос и кто его видит.
- Где: `features/survey/`, `application/survey/`, `screens/survey/`; начать со сверки, чего не хватает: базовый набор вопросов и выгрузка в Excel уже есть
- Готово, когда: админ выбирает преподавателя (по первым буквам), предмет и кому виден опрос; опрос с заготовкой 1–5 отправляется за пару нажатий; ученик видит, кого и по какому предмету оценивает.
- Размер: large; Риск-флаги: эндпоинты, RBAC, ПДн, возможна миграция; Зависит от: —

## BE-306 Пансион: мои заявки [x]
- 2026-12-30 · миграция `078`, `GET /api/boarding/my-leave-requests`; статусы, включая «Не рассмотрено» · Figma `102:2184`
- Зачем: после подачи заявления не видно, что с ним. Маршрута «мои заявки» для ученика нет, только админский список.
- Где: `boardingRoutes.ts`, `application/boarding/`, `boarding_screen.dart`
- Готово, когда: на экране пансиона на видном месте список своих заявок со статусами; чужие не отдаются.
- Размер: large; Риск-флаги: эндпоинт, RBAC, ПДн; Зависит от: —

## FL-75 Успеваемость и калькулятор: предметы, вибрация, источник оценок [x]
- 2026-12-30 · сначала оценка, потом коэффициент (FL-55 сделал наоборот); сильная вибрация; все предметы класса; экран сверяется с сервером при открытии · Figma `104:2202`
- Зачем: видны только четыре предмета; владелец спрашивает, откуда оценки и совпадают ли они с админкой.
- Где: `grades_screen.dart`, `application/grades/`, демо-данные
- Готово, когда: сначала оценка, потом коэффициент (проверить FL-55); при добавлении — вибрация; есть все предметы ученика; в итоге задачи — ответ про источник, при расхождении — синхронизация.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-76 Flutter: профиль — уведомления, показатели, личные данные [x]
- 2026-12-30 · средний балл и посещаемость убраны, вместо них сводка дедлайнов; владелец выбрал сводку дедлайнов · Figma `101:2059`
- Зачем: блок push выглядит устаревшим, «средний балл» не нужен.
- Где: `profile_screen.dart`
- Готово, когда: среднего балла нет; новый состав показателей предложен в Figma; уведомления и личные данные переоформлены.
- Размер: large; Риск-флаги: —; Зависит от: —

## BE-307 Профиль: показывать ли телефон и Telegram [x]
- 2026-12-30 · миграция `075`, `showPhone` и `showTelegram`, по умолчанию выключены; скрытое сервер не отдаёт; открытые контакты видят все вошедшие — подтвердил владелец · Figma `101:2059`
- Зачем: сейчас контакты видят только сам пользователь и администрация (VIS-01); владелец просит переключатели для других учеников.
- Где: миграция, `contactVisibility.ts`, `UpdateProfileUseCase.ts`, `profile_screen.dart`
- Готово, когда: два переключателя, по умолчанию выключены; скрытое сервер не отдаёт; открытые контакты видят все вошедшие — подтвердил владелец; abuse-тесты.
- Размер: large; Риск-флаги: миграция, контракт API, ПДн; Зависит от: —

## FL-77 Проверка списка владельца на телефоне и планшете [x]
- 2026-12-30 · после слияния, только затронутые наборы: backend 225/225, Postgres и миграции 417/417, Flutter 219/219, панель 64/64 и 22/22 в браузере · сборка всех веток, локальный стенд с демо-данными: экраны ученика на 390 и 1180 px, права через API; на настоящих устройствах, под учителем и в тёмной теме вживую не проверялось
- Зачем: итоговая задача списка владельца.
- Где: все экраны из FL-66…FL-76, BE-304…BE-307
- Готово, когда: короткий отчёт: что сделано, что нет и почему.
- Размер: small; Риск-флаги: —; Зависит от: FL-70…FL-76, BE-304…BE-307

## FL-78 Flutter: успеваемость на главной в тёмной теме [x]
- 2026-12-30 · контраст не ниже 4,5 в обеих темах
- Зачем: значок и «Калькулятор» в карточке тёмно-красные на тёмном фоне, почти не видны.
- Где: `AcademicGpaCard` в `screens/main/home/cards.dart` (`AppColors.primary` без тёмного варианта)
- Готово, когда: контраст надписи не ниже 4,5; случай покрыт в `screens_contrast_test.dart`.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## FL-79 Flutter: пансион — язык и дата выезда [ ]
- Зачем: экран не переведён на английский («Weekend Leave Pass» в русском); даты выезда выбрать нельзя, всегда ближайшие выходные; «Согласие родителей получено» отмечено заранее.
- Где: `boarding_screen.dart`
- Готово, когда: описанного больше нет, есть тест.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-80 Flutter: «Документы» в профиле — заглушки [ ]
- Зачем: скачивание и заказ справки не делают запросов, контакты в «Помощи» зашиты в код.
- Где: `profile_screen.dart`
- Готово, когда: описанного больше нет, есть тест.
- Размер: small; Риск-флаги: —; Зависит от: —

## FL-81 Flutter: мелочи успеваемости [ ]
- Зачем: на планшете на главной обрезан «Текущий средний балл»; у поля поиска предметов двойная рамка; экран всегда открывается на 1 триместре.
- Где: `home/cards.dart`, `grades_screen.dart`
- Готово, когда: описанного больше нет, есть тест.
- Размер: trivial; Риск-флаги: —; Зависит от: —

## BE-308 Оценки: учебный год [ ]
- Зачем: `/api/grades/my` не фильтрует год: со следующего сентября «1 триместр» смешает два года.
- Где: `application/grades/`
- Готово, когда: описанного больше нет, есть тест.
- Размер: small; Риск-флаги: —; Зависит от: —

## BE-309 Опросы: два одинаковых об одном учителе [ ]
- Зачем: сервер их не запрещает, ученик увидит две анкеты.
- Где: `application/survey/`
- Готово, когда: описанного больше нет, есть тест.
- Размер: small; Риск-флаги: —; Зависит от: —
- BE-304: `teacherName` в API теперь «Фамилия Имя Отчество»; старые APK покажут строку как есть. Отчества демо-учителей появятся после `seed:demo`.
