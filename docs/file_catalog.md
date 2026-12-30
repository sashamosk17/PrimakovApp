# Полный каталог файлов проекта (Source Code File Catalog)

В данном документе приведен исчерпывающий реестр всех файлов серверной (`backend/`) и клиентской (`flutter/`) частей проекта **PrimakovApp** с описанием назначения каждого файла, ключевых экспортируемых символов и связей с другими модулями.

---

## 1. Серверная часть (Backend)

Корень каталога: [backend/](../backend)

### 1.1. Точка входа и конфигурация
| Файл | Описание и ответственность | Экспорты / Символы |
| :--- | :--- | :--- |
| [backend/src/main.ts](../backend/src/main.ts) | Точка входа сервера: валидация env, инициализация пула PostgreSQL, запуск SQL-миграций, сборка DI-контейнера репозиториев, подключение роутов и middleware, graceful shutdown. | `startServer()` |
| [backend/src/infrastructure/config/validateEnv.ts](../backend/src/infrastructure/config/validateEnv.ts) | Проверка переменных окружения при старте (JWT_SECRET, DB_*, ALLOWED_ORIGINS при любом NODE_ENV, кроме development и test, — BE-196, DEMO_MODE, MIN_APP_VERSION, BOARDING_EVENING_CHECK_IN_FROM, CAMPUS_*). | `validateEnvironment()`, `isDemoMode()` |
| backend/src/infrastructure/config/nodeEnv.ts | Общее для `validateEnv.ts` и `cors.ts` правило: незаданный или пустой `NODE_ENV` — production, `ALLOWED_ORIGINS` не обязателен только в development и test (BE-196). | `getNodeEnv()`, `isAllowedOriginsRequired()` |
| backend/src/infrastructure/config/boardingConfig.ts | Настройки пансиона из окружения: начало вечернего окна `BOARDING_EVENING_CHECK_IN_FROM` и зона кампуса `CAMPUS_*` (BE-137). | `getBoardingHours()`, `getCampusZone()` |
| backend/src/infrastructure/config/appVersion.ts | Версия сервера из `package.json` и минимальная версия приложения из `MIN_APP_VERSION` (BE-40). | `getAppVersion()`, `getMinAppVersion()`, `isValidAppVersion()` |
| [backend/src/infrastructure/config/processErrorHandlers.ts](../backend/src/infrastructure/config/processErrorHandlers.ts) | Обработчики `uncaughtException`/`unhandledRejection`: лог с типом события и стеком, graceful shutdown с кодом 1, принудительный выход по таймауту. | `registerProcessErrorHandlers()`, `createProcessErrorHandlers()` |
| `backend/src/infrastructure/config/gracefulShutdown.ts` | Штатная остановка: воркеры и HTTP-сервер → записи аудита → пул БД, общий предел 8 секунд (BE-226). | `createGracefulShutdown()` |
| [backend/src/infrastructure/database/demo/seedDemo.ts](../backend/src/infrastructure/database/demo/seedDemo.ts) | Демо-учётки (BE-07a): только при DEMO_MODE=true, миграции + upsert учёток из 007 + восстановление отключённых 033. Идемпотентен. | `seedDemo()`, `DEMO_ACCOUNTS`, `DEMO_PASSWORD_HASH` |
| backend/src/infrastructure/database/demo/demoContent.ts | Демо-меню, расписание и сторис (BE-07b); не трогает даты, на которые данные уже есть. | `seedDemoContent()` |
| backend/src/infrastructure/database/demo/demoDates.ts | Даты демо-данных по Москве. | `moscowDate()`, `addDays()` |
| [backend/src/cli/seedDemo.ts](../backend/src/cli/seedDemo.ts) | CLI `npm run seed:demo` (из `dist`, работает в прод-контейнере); ключ `--use-existing-accounts` берёт прежние демо-учётки с другими id. | — |
| backend/eslint.config.js | ESLint (BE-15): typescript-eslint recommended + `no-floating-promises` (type-aware через `tsconfig.test.json`) для `src/` и `tests/`; разовые скрипты и `dist` игнорируются. С BE-65 все правила — `error` (проверяет `tests/unit/lintConfig.test.ts`). Запуск: `npm run lint`. | — |
| backend/src/shared/storageFailure.ts | Сбой хранилища в use case: причина — в лог через `describeError()`, наружу — `Result.fail(STORAGE_FAILURE)` (BE-140). | `STORAGE_FAILURE`, `storageFailure()`, `repositoryFailure()` — пропускает ожидаемые ошибки репозитория (BE-144) |
| backend/src/shared/describeError.ts | Пойманная ошибка для серверного лога: стек, `code`, `constraint`, `table`, вложенные `cause`/`errors`; без `detail` и `where` с ПДн (BE-205, BE-231). У ошибок pg класса `22` значение в кавычках заменено на `"…"` в тексте и в стеке (BE-239). Передавать ошибку в `console` напрямую запрещает ESLint. | `describeError()`, `describeMessage()` — только текст, без стека |
| backend/src/shared/errorMessage.ts | Текст пойманной ошибки из `unknown` в `catch`; `undefined`, если текста нет (BE-65). | `errorMessage()` |
| backend/tests/integration/helpers/pg.ts | Харнесс тестов Postgres-репозиториев (BE-19): временная БД из `MIGRATION_TEST_DATABASE_URL` с миграциями, очистка таблиц между тестами (кроме `migrations`), удаление БД. Без переменной наборы пропускаются. Запуск: `npm run test:pg`; тесты репозиториев — в `tests/integration/postgres/` (BE-43): `PostgresUserRepository.test.ts` (BE-43a), `PostgresGradeRepository.test.ts` — оценки и предметы (BE-43b), `PostgresScheduleRepository.test.ts` — расписание и уроки (BE-43c), `PostgresBoardingRepository.test.ts` — чекины, заявки на выезд и реестр пансиона (BE-43d), `PostgresRequestRepository.test.ts` — сервисные заявки (BE-43e), `PostgresDeadlineRepository.test.ts` — дедлайны и журнал уведомлений (BE-43f), `PostgresHouseRepository.test.ts` и `PostgresRatingRepository.test.ts` — баллы Домов и отзывы (BE-43g), `PostgresCanteenMenuRepository.test.ts`, `PostgresRoomRepository.test.ts`, `PostgresStoryRepository.test.ts` — меню столовой, аудитории и сторис (BE-43h), `PostgresAuditRepository.test.ts` и `PostgresAnnouncementRepository.test.ts` — журнал аудита и объявления (BE-43i). Наличие индексов на внешних ключах на `users` (BE-70) проверяет `UserForeignKeyIndexes.test.ts` через `helpers/userForeignKeys.ts`. | `createTestDatabase()`, `describeWithDb`, `PgTestDatabase` |
| backend/tests/helpers/freezeTime.ts | Фиксирует `Date`, не трогая таймеры: проверки, зависящие от «сегодня», в API-тестах (BE-150). | `freezeTime()` |
| backend/tests/helpers/uuidIds.ts | UUID вместо коротких id моков для маршрутов, проверяющих id в пути (BE-145). | `withUuidIds()`, `USER_1`, `REQ_1` … |
| backend/tests/api/adminImportTakenEmail.test.ts | BE-172: занятый email при импорте — понятная ошибка в `errors[]`. | — |
| backend/tests/integration/postgres/AdminImportTakenEmail.test.ts | BE-172: то же на Postgres — регистр, удалённая учётка, параллельный импорт. | — |
| backend/tests/api/adminUserContacts.test.ts | BE-185: формат телефона и telegram при правке учётки администратором. | — |
| backend/tests/api/auditCreatedEntityId.test.ts | BE-181: `entityId` в аудите — id созданной сущности, а не `id` из тела. BE-218: при удалении урока — id урока из URL. | — |
| backend/tests/api/userRoleRace.test.ts | BE-180: роль цели сменилась во время блокировки, удаления или сброса пароля. | — |
| backend/tests/integration/postgres/AdminUserRoleRace.test.ts | BE-180: та же гонка на Postgres. | — |
| backend/tests/integration/postgres/ManualScriptsPrivacy.test.ts | BE-244: `check-db` и `force-migrate` не печатают email, хеш и `detail` ошибки pg. | — |
| backend/tests/integration/postgres/UnconfirmedUserCreationAudit.test.ts | BE-243: INSERT зафиксирован после таймаута клиента — id учётки в журнале. | — |
| backend/tests/api/auditAbortedConnection.test.ts | BE-199: одна запись аудита с итоговым статусом при обрыве соединения. | — |
| backend/tests/api/storyMusic.test.ts | BE-266: `musicUrl` — только https, добавление, сохранение при правке и удаление, роли. | — |
| backend/tests/api/storyMusicUpload.test.ts | BE-268: загрузка музыки файлом — формат по содержимому, размер, квота, роли, раздача, журнал. | — |
| backend/tests/unit/PurgeUnusedStoryMusic.test.ts | BE-268: очистка неиспользуемых файлов музыки. | — |
| backend/tests/unit/uploadsConfig.test.ts | BE-268: разбор `PUBLIC_BASE_URL`. | — |
| backend/src/application/story/UploadStoryMusicUseCase.ts, PurgeUnusedStoryMusicUseCase.ts, storyMusicFiles.ts | BE-268: приём и очистка файлов музыки. | — |
| backend/src/domain/storage/IMediaStorage.ts, infrastructure/storage/FileMediaStorage.ts | Хранилище загруженных файлов на диске. | — |
| backend/src/presentation/routes/mediaRoutes.ts, storyMusicUpload.ts | Раздача `/media/stories` и приём файла. | — |
| admin-web/src/components/StoryMusicField.tsx | Поле «Музыка» формы истории: файл или ссылка. | — |
| backend/src/domain/spreadsheet/ISpreadsheet.ts, infrastructure/spreadsheet/XlsxSpreadsheet.ts, readSheetIsolated.ts, repackZip.ts | BE-279: чтение и запись `.xlsx`; разбор — в отдельном процессе с пределом памяти и времени. | — |
| backend/src/application/import/sheetTable.ts | Общий разбор листа импорта: шапка, строки, пределы. | — |
| backend/src/application/import/SheetImport.ts, presentation/routes/excelImport.ts | Общий импорт: предпросмотр, подтверждение, повтор без дублей; маршруты шаблона и загрузки. | `SheetImport`, `addImportRoutes()` |
| backend/src/application/story/storyImport.ts, storyImportSheet.ts | Импорт историй: шаблон, проверка строки, ключ повтора. | `storyImport()` |
| backend/src/application/quote/quoteImport.ts, quoteImportSheet.ts | BE-283: импорт цитат. | `quoteImport()` |
| backend/src/application/house/houseImport.ts, houseImportSheet.ts | BE-284: импорт баллов Лиги домов из Excel. | `houseImport()` |
| backend/src/application/canteen/ManageDishesUseCase.ts, UploadDishPhotoUseCase.ts, PurgeUnusedDishPhotosUseCase.ts | BE-290: список блюд, фото и удаление неиспользуемых фото. | `ManageDishesUseCase` |
| backend/src/application/canteen/ManageMenuPresetsUseCase.ts, ManageCanteenWeeksUseCase.ts, weekDates.ts | BE-291, BE-292: готовые меню и заполнение недель. | `ManageCanteenWeeksUseCase` |
| backend/src/application/survey/ManageSurveysUseCase.ts, TakeSurveyUseCase.ts, SurveyResultsUseCase.ts | BE-295, BE-296: опросы СОП, анкеты учеников, результаты и Excel. | `SurveyResultsUseCase` |
| backend/src/application/statistics/StatisticsUseCase.ts, statisticsSheets.ts | BE-297, BE-298: показатели школы и учителя, таблицы для Excel и PDF. | `StatisticsUseCase` |
| backend/src/infrastructure/report/PdfReport.ts | BE-298: PDF из таблиц выгрузки (`pdfkit`), шрифты с кириллицей — в `fonts/`. | `PdfReport` |
| backend/src/application/canteen/menuImport.ts, menuImportSheet.ts | BE-293: импорт меню из Excel. | `menuImport()` |
| backend/src/application/import/cells.ts | Разбор ячеек импорта: текст, дата, значение перечисления. | `cellDay()`, `cellCode()` |
| backend/src/infrastructure/database/postgres/PostgresDishRepository.ts, PostgresCanteenPlanRepository.ts, linkDish.ts | SQL блюд, готовых меню и недель; `linkDish` находит или заводит блюдо для пункта меню. | `PostgresCanteenPlanRepository` |
| backend/src/presentation/routes/dishRoutes.ts, dishPhotoUpload.ts, canteenPlanRoutes.ts | Маршруты `/api/admin/canteen/{dishes,presets,weeks}`. | `addDishRoutes()` |
| backend/src/application/boarding/MarkDepartureUseCase.ts, GetDepartureHistoryUseCase.ts, departureSheet.ts, recordBoardingAudit.ts | BE-285: отметки отъезда, их история, лист выгрузки, запись в журнал. | `MarkDepartureUseCase`, `GetDepartureHistoryUseCase` |
| backend/src/domain/entities/BoardingDeparture.ts, presentation/controllers/BoardingDepartureController.ts | BE-285: тип отметки и обработчики `/api/boarding/admin/departures`. | `BoardingDepartureController` |
| backend/src/application/audit/describeAudit.ts, ExportAuditLogsUseCase.ts, presentation/controllers/AuditLogController.ts | BE-288: подписи действий и объектов журнала RU/EN, лист выгрузки, обработчики `/api/admin/audit-logs*`. | `describeAudit`, `ExportAuditLogsUseCase`, `AuditLogController` |
| admin-web/src/api/downloadXlsx.ts | Скачивание Excel с сервера с разбором `EXPORT_TOO_LARGE`. | `downloadXlsx` |
| admin-web/src/components/boarding/DepartureMark.tsx, DepartureHistory.tsx | BE-285: кнопки отметки и вкладка истории. | — |
| backend/tests/api/boardingDepartures.test.ts, admin-web/tests/boarding-history.browser.mjs | BE-285: тесты. | — |
| backend/tests/api/quoteBilingual.test.ts, admin-web/tests/quote-import.browser.mjs | BE-283: два языка и импорт цитат. | — |
| admin-web/src/components/ExcelImportDialog.tsx, src/api/importApi.ts | Диалог импорта из Excel. | — |
| backend/tests/api/storyImport.test.ts, admin-web/tests/story-import.browser.mjs | BE-279: проверки импорта. | — |
| backend/tests/api/storyLikes.test.ts | BE-265: лайк только за себя, число и имена по ролям, 401/403/404. | — |
| backend/tests/api/quotes.test.ts | BE-270: цитата дня для всех ролей, список только администрации, 400/401/403/404, аудит. | — |
| backend/tests/unit/GetDailyQuote.test.ts | BE-270: смена цитаты в полночь по Москве, без повторов, разные у пользователей. | — |
| backend/tests/integration/postgres/PostgresQuoteRepository.test.ts | BE-270: SQL цитат на настоящем Postgres. | — |
| backend/tests/api/storyPrivacy.test.ts | BE-97: состав полей сторис по ролям, нет id автора и чужих зрителей. | — |
| backend/tests/integration/postgres/AuditBodyCleanup.test.ts | BE-122: миграция `048` стирает `details.body` старого аудита, кроме меню столовой. | — |
| backend/tests/integration/postgres/AuditSystemRecordCleanup.test.ts | BE-68: миграция `052` убирает имя, класс, комнату и заголовок заявки из старых записей фоновых проверок. | — |
| backend/tests/integration/DeletedUserPurge.test.ts | BE-13, BE-68: окончательное стирание учёток на Postgres — срок, обезличивание, повтор, откат. | — |
| backend/src/infrastructure/config/TrustedLoginStore.ts | Адреса, с которых уже входили в учётку: хеш пары email + IP, 30 дней, до 50 000 записей (BE-202). | `TrustedLoginStore` |
| backend/src/infrastructure/config/LoginProbeStore.ts | Доверенные учётки с неудачным входом с одного IP за 5 минут, до 500 адресов (BE-248). | `LoginProbeStore` |
| backend/tests/api/loginProbeLimits.test.ts, backend/tests/unit/LoginProbeStore.test.ts | BE-248: потолок входа на IP и предел проб доверенных учёток. | — |
| backend/tests/api/loginTrustedAddress.test.ts, backend/tests/unit/TrustedLoginStore.test.ts | BE-202, BE-245: подбор с чужих адресов и исчерпанный лимит по IP не закрывают вход с доверенного. | — |
| backend/tests/api/authStorageFailure.test.ts | BE-201: сбой БД при входе — 500 без текста, лимит попыток не расходуется. | — |
| backend/tests/api/authAbortedLogin.test.ts | BE-229: обрыв соединения до ответа не отменяет неудачную попытку входа (лимиты учётки и IP). | — |
| backend/tests/api/requestPartialUpdate.test.ts | BE-200: параллельные правки заявки не затирают друг друга. | — |
| backend/tests/api/requestComments.test.ts | BE-131: запись истории заметок заявки, доступ к ней и состав ответа по ролям. | — |
| backend/tests/unit/RequestPrioritySla.test.ts | BE-230: смена приоритета пересчитывает срок SLA, воркер не возвращает старый. | — |
| backend/tests/api/adminNotFound.test.ts | BE-173: 404 на неизвестный id предмета, назначения и блюда. | — |
| backend/tests/api/adminAuditSubjectsImport.test.ts | BE-174: аудит предметов и каждой импортированной учётки, без ПДн; BE-243: неизвестный исход создания. | — |
| backend/tests/integration/SeedDemo.test.ts | BE-07, BE-178, BE-235: демо-сид на Postgres; у каждого теста своя копия БД, данные миграций не дублируются; базы создаются и удаляются только в хуках. | — |
| backend/tests/unit/demoDates.test.ts | BE-178: границы суток по Москве, конец месяца и года. | — |
| backend/tests/integration/postgres/ScheduleMenuUniqueness.test.ts | BE-171: слияние дублей миграцией 045, параллельное создание расписаний и меню. | — |
| backend/tests/integration/postgres/RequestComments.test.ts | BE-131: атомарность записи истории, конфликт и гонка, внешние ключи, перенос notes миграцией 050. | — |
| backend/tests/integration/fixtures/legacy-init.sql | Бывший `backend/init.sql` (BE-46): старая схема прод-тома Postgres. Только для `MigrationsCleanDatabase.test.ts`, который накатывает миграции поверх неё; схему задают только миграции. Отсутствие `init.sql` и его монтирования в compose проверяет `tests/unit/SingleSchemaSource.test.ts`. | — |
| [backend/src/infrastructure/config/database.ts](../backend/src/infrastructure/config/database.ts) | Конфигурация и управление пулом соединений `pg.Pool`, обработка дисконнектов. | `createDatabasePool()`, `closeDatabasePool()`, `getDatabasePool()` |
| [backend/src/infrastructure/config/cors.ts](../backend/src/infrastructure/config/cors.ts) | Конфигурация Cross-Origin Resource Sharing; запрещённый `Origin` — 403 `CORS_FORBIDDEN` (BE-223). | `corsConfig` |
| [backend/src/infrastructure/config/rateLimiter.ts](../backend/src/infrastructure/config/rateLimiter.ts) | Ограничители частоты запросов: запись (30/мин на пользователя, BE-232), неудачные входы по IP и по email, неудачная смена пароля (BE-138). | `createLoginLimiters`, `createPasswordChangeLimiter`, `writeRateLimiter` |
| [backend/src/shared/types.ts](../backend/src/shared/types.ts) | Глобальные типы данных: роли пользователей (`Role`), системные привилегии (`Permission`), payload токена (`AuthPayload`). | `Role`, `Permission`, `AuthPayload` |
| [backend/src/shared/constants.ts](../backend/src/shared/constants.ts) | Ролевая матрица доступа: словарь разрешений для каждой роли (RBAC). | `ROLE_PERMISSIONS` |

### 1.2. Слой домена (Domain Layer)
Каталог: [backend/src/domain/](../backend/src/domain)

| Файл | Описание и ответственность | Экспорты / Символы |
| :--- | :--- | :--- |
| `domain/entities/User.ts` | Доменная сущность пользователя: смена пароля, проверка прав `hasPermission`, сериализация. | `class User` |
| `domain/entities/Schedule.ts` | Доменная сущность расписания дня: привязка к пользователю и урокам. | `class Schedule` |
| `domain/entities/Lesson.ts` | Сущность урока: предмет, время, преподаватель, аудитория, домашнее задание. | `class Lesson` |
| `domain/entities/Deadline.ts` | Сущность дедлайна: статус (PENDING/COMPLETED/OVERDUE), отметка выполнения. | `class Deadline` |
| `domain/entities/Rating.ts` | Сущность рейтинга: оценка 1-5, OCC-версия, комментарий, хеш IP. | `class Rating` |
| `domain/entities/Story.ts` | Сущность сторис: медиа-ссылки, срок жизни, внешняя ссылка. | `class Story` |
| `domain/entities/Quote.ts` | Цитата «Мысли дня» (BE-270). | `interface Quote` |
| `domain/entities/Announcement.ts` | Сущность официального объявления с категоризацией. | `class Announcement` |
| `domain/entities/Grade.ts` | Сущность академической оценки (значение 2-5, вес 1 / 1.5 / 2, триместр, дата, тема). | `class Grade`, `interface SubjectGradeSummary` |
| `domain/entities/HousePointTransaction.ts` | Сущность транзакции баллов Лиги Домов (`NORTH`, `SOUTH`, `EAST`, `WEST`). | `class HousePointTransaction` |
| `domain/entities/BoardingCheckIn.ts` | Сущность вечерней переклички воспитанника пансиона (время, статус, помета о кампусе); `PRESENT` и `LATE` — ученик на месте. | `class BoardingCheckIn`, `isOnCampus()` |
| `domain/value-objects/CampusZone.ts` | Зона кампуса: расстояние до центра и помета отметки `ON_CAMPUS` / `OFF_CAMPUS` / `UNKNOWN` (BE-137). | `distanceMeters()`, `campusPresence()` |
| `domain/entities/WeekendLeaveRequest.ts` | Сущность заявления на выезд из пансиона на выходные (статусы PENDING/APPROVED/REJECTED); `isActiveAt()` — действует ли отъезд в заданный момент (BE-82), `conflictsWith()` — пересечение с другой заявкой (BE-154). | `class WeekendLeaveRequest`, `leavePeriod()` |
| `domain/entities/UserNotification.ts` | Уведомление в списке пользователя и его типы (BE-176). | `interface UserNotification`, `NewUserNotification`, `type NotificationType` |
| `domain/value-objects/Email.ts` | Value Object валидного адреса электронной почты с нормализацией. | `class Email` |
| `domain/value-objects/Password.ts` | Value Object пароля: асинхронное хеширование и сравнение bcrypt (10 раундов). | `class Password` |
| `domain/validation/passwordPolicy.ts` | Политика паролей ACC-01: 10–72 символа, заглавная, строчная, цифра. | `passwordPolicySchema` |
| `domain/repositories/IUserRepository.ts` | Контракт интерфейса репозитория пользователей. | `interface IUserRepository` |
| `domain/repositories/IScheduleRepository.ts` | Контракт интерфейса репозитория расписаний; `getLessonsByTeacher` — уроки учителя за день (BE-167). Правки одного урока (BE-169) принимают доменную проверку, которая получает свежие расписания даты. | `interface IScheduleRepository`, `LessonCheck`, `LessonSubstitution` |
| `domain/repositories/IDeadlineRepository.ts` | Контракт интерфейса репозитория дедлайнов; `syncLessonHomework` приводит дедлайны класса к ДЗ урока (BE-153). | `interface IDeadlineRepository`, `LessonHomework`, `HomeworkPlan` |
| `domain/repositories/IRatingRepository.ts` | Контракт интерфейса репозитория оценок и отзывов. | `interface IRatingRepository` |
| `domain/repositories/IStoryRepository.ts` | Контракт интерфейса репозитория историй гимназии. | `interface IStoryRepository` |
| `domain/repositories/IQuoteRepository.ts` | Контракт репозитория цитат. | `interface IQuoteRepository` |
| `domain/repositories/IAnnouncementRepository.ts` | Контракт интерфейса репозитория объявлений. | `interface IAnnouncementRepository` |
| `domain/repositories/IGradeRepository.ts` | Контракт интерфейса репозитория успеваемости (сохранение пачкой, средневзвешенный балл). | `interface IGradeRepository` |
| `domain/repositories/IHouseRepository.ts` | Контракт интерфейса репозитория Лиги Домов (турнирная таблица, запись транзакций). | `interface IHouseRepository` |
| `domain/repositories/IBoardingRepository.ts` | Контракт интерфейса репозитория пансиона (вечерние чек-ины, заявления на выезд, ростер). | `interface IBoardingRepository` |
| `domain/repositories/IUserNotificationRepository.ts` | Контракт списка уведомлений: пачка без дублей, страница с числом непрочитанных, отметка, очистка (BE-176). | `interface IUserNotificationRepository` |
| `domain/services/AuthService.ts` | Доменный сервис аутентификации: сверка bcrypt-паролей, генерация JWT токенов. | `class AuthService` |
| `domain/services/describeDevice.ts` | Подпись устройства и платформа из `User-Agent` (только известные значения). | `describeDevice` |
| `domain/services/indoor/` | Планы этажей: проверка пакета и графа, геометрия, слияние со справочником кабинетов, разбор CSV/JSON. | — |
| `domain/services/ScheduleService.ts` | Доменный сервис выборки расписания с fallback логикой. | `class ScheduleService` |
| `domain/services/DeadlineService.ts` | Доменный сервис управления жизненным циклом дедлайнов. | `class DeadlineService` |
| `domain/services/RatingService.ts` | Доменный сервис анонимного рейтингования с проверкой версий. | `class RatingService` |
| `domain/validation/authSchemas.ts` | Zod-схемы валидации регистрации и входа в систему. | `loginSchema`, `registerSchema` |
| `domain/validation/requestSchemas.ts` | Zod-схемы создания заявки и смены её статуса (меняются только `status` и `notes`), изменения заявки администратором и UUID в `:id`. | `createRequestSchema`, `updateRequestStatusSchema`, `adminUpdateRequestSchema`, `requestIdParamsSchema` |
| `domain/services/gradeReplacement.ts` | Какие оценки добавить и удалить при повторном импорте ведомости (BE-204); нормализация предмета и периода. | `planGradeReplacement()`, `gradeScopeKey()`, `normalizeGradeText()` |
| `domain/services/requestStatusPolicy.ts` | Правила переходов статусов заявки: `COMPLETED` и `CANCELLED` окончательные. | `isStatusTransitionAllowed` |
| `domain/services/requestAccessPolicy.ts` | Кто обрабатывает заявки: STAFF, ADMIN, SUPERADMIN. | `REQUEST_HANDLERS`, `isRequestHandler` |
| `domain/validation/adminUserSchemas.ts` | Zod-схемы учёток в админке: создание, пакетный импорт (≤ 200 строк), изменение (email ≤ 254, имя/фамилия ≤ 100, класс ≤ 50; лишние поля и пустое тело → 400), статус `{ isActive }`. | `createUserSchema`, `importUsersSchema`, `updateUserSchema`, `updateUserStatusSchema` |
| `domain/validation/adminParamsSchemas.ts` | Zod-схемы параметров пути админки (BE-90): все id — UUID (`z.guid`), иначе 400. | `userIdParamsSchema`, `ratingIdParamsSchema`, `teacherSubjectParamsSchema`, `scheduleLessonParamsSchema` и др. |
| `domain/validation/paginationSchemas.ts` | Общие части Zod-схем постраничных списков: целое из строки query, предел `offset` (BE-157). | `integerParam`, `OFFSET_MAX` |
| `domain/validation/adminQuerySchemas.ts` | Zod-схемы query списков пользователей и аудита (BE-146). | `adminUsersQuerySchema`, `auditLogsQuerySchema` |
| `domain/validation/calendarDate.ts` | Zod-тип «календарный день»: строгая существующая `YYYY-MM-DD` (BE-144). | `calendarDate` |
| `domain/validation/readParamsSchemas.ts` | Zod-схемы параметров чтений: дата, id профиля и расписания, этаж (BE-145). | `dateParamsSchema`, `userScheduleParamsSchema`, `profileParamsSchema`, `profileQuerySchema`, `floorParamsSchema` |
| `domain/validation/adminContentSchemas.ts` | Zod-схемы контента админки (BE-31): объявления, предметы, расписание и замены, меню столовой, модерация отзывов. У каждой строки и массива есть `.max()` — по VARCHAR в миграциях, для TEXT потолок (контент объявления ≤ 20 000, URL ≤ 2048, аллергенов ≤ 30 по ≤ 100). Числа — от 0 до предела колонки, для INTEGER только целые (BE-92). Id в телах — UUID (BE-189). | `createAnnouncementSchema`, `updateAnnouncementSchema`, `createSubjectSchema`, `addLessonSchema`, `canteenMenuItemSchema` и др. |
| `domain/validation/storySchemas.ts` | Zod-схемы тела сторис: границы полей, только https в ссылках, лишние поля отклоняются (BE-99, BE-159); `:storyId` — UUID (BE-161). | `createStorySchema`, `updateStorySchema`, `storyIdParamsSchema` |
| `domain/validation/quoteSchemas.ts` | Zod-схемы цитаты и её `:id`. | `quoteSchema`, `quoteIdParamsSchema` |
| `domain/validation/ratingSchemas.ts` | Zod-схема `POST /ratings`: `.strict()`, оценка — целое 1–5, `teacherId` до 100, `comment` до 2000 символов. | `rateTeacherSchema`, `RATING_MIN`, `RATING_MAX` |
| `domain/validation/gradeSchemas.ts` | Zod-схема импорта оценок МЭШ (`POST /admin/grades/import`, `.strict()`): CSV до 100 000 символов и 1000 строк, период непустой до 100, фильтр класса до 50; лимиты строк для use case — длины колонок `grades`, вес, оценок в строке и в импорте, длина ФИО. | `importMeshGradesSchema`, `IMPORT_MAX_ROWS`, `MAX_GRADE_*`, `MIN_GRADE_WEIGHT`, `MAX_GRADES_PER_ROW`, `MAX_GRADES_PER_IMPORT`, `MIN_STUDENT_NAME_LENGTH` |
| `domain/validation/houseSchemas.ts` | Zod-схема `POST /houses/award` (`.strict()`): Дом и категория — как CHECK в БД, баллы — целое 1–500, причина непустая до 500 символов, `studentId` — UUID или `null`. | `awardHousePointsSchema`, `MAX_HOUSE_POINTS` |
| `domain/validation/userSchemas.ts` | Zod-схемы `PUT /users/me` и `PUT /users/me/notifications` (`.strict()` против mass assignment): имя до 50, дата `YYYY-MM-DD` с 1900 года, телефон до 50 (7–15 цифр), telegram до 100 (ник, не ссылка), `""`/`null` очищает контакт, фото до 200 000 символов и только `data:image` в base64 — png, jpeg, webp, gif (BE-184); настройки — только четыре boolean. Роль и query `GET /users/directory` (BE-125). | `roleSchema`, `directoryQuerySchema`, `updateProfileSchema`, `updateNotificationSettingsSchema`, `MAX_AVATAR_URL_LENGTH` |
| `domain/validation/avatarImage.ts` | Фото профиля: разбор data URL, сигнатура и размеры PNG, JPEG, WebP, GIF из заголовка файла (BE-255). | `parseAvatar`, `isSafeAvatar`, `MAX_AVATAR_SIDE` |
| `domain/validation/boardingSchemas.ts` | Zod-схемы пансиона; мутации — `.strict()`: отметка (заметка до 500, координаты в диапазоне, `null` допустим), заявление на выезд (даты — строгий ISO до 50 символов, возврат позже выезда), смена статуса (`APPROVED`/`REJECTED`), `:id` — UUID; query списка заявлений (`status`, `days`, `limit` ≤ 100; BE-81). | `boardingCheckInSchema`, `createLeaveRequestSchema`, `updateLeaveRequestStatusSchema`, `leaveRequestIdParamsSchema`, `leaveRequestsQuerySchema` |
| `domain/validation/notificationSchemas.ts` | Zod-схемы списка уведомлений: `limit` 1–100 (по умолчанию 50), `offset`, UUID в пути (BE-176). | `notificationListQuerySchema`, `notificationIdParamsSchema` |
| `domain/validation/deadlineSchemas.ts` | Zod-схемы создания дедлайна (срок без смещения — МСК, границы дат), статуса выполнения и `:deadlineId`. | `createDeadlineSchema`, `completeDeadlineSchema`, `deadlineIdParamsSchema` |

### 1.3. Слой сценариев (Application Layer / Use Cases)
Каталог: [backend/src/application/](../backend/src/application)

| Файл | Описание и ответственность | Экспорты / Символы |
| :--- | :--- | :--- |
| `application/auth/LoginUseCase.ts` | Сценарий входа пользователя: проверка email, пароля, выдача токена. | `class LoginUseCase` |
| `application/auth/DemoPasswordGuard.ts` | Startup-guard (BE-08): без DEMO_MODE отказ старта, если у неудалённой учётки демо-пароль (любая соль, BE-59); ошибка чтения — тоже отказ. | `checkNoDemoPasswords()` |
| `application/audit/PurgeExpiredAuditLogsUseCase.ts` | Retention (BE-12): удаляет записи `audit_logs` старше `AUDIT_RETENTION_DAYS` вместе с IP. | `class PurgeExpiredAuditLogsUseCase` |
| `application/campus/` | Планы этажей: чтение с учётом роли и DEMO_MODE, импорт, публикация, откат. | — |
| `application/room/GetRoomScheduleUseCase.ts` | Занятия в кабинете за период: ученику — только его класса, видимость кабинета по роли и DEMO_MODE. | — |
| `application/schedule/ResolveLessonRoomsUseCase.ts` | Связь урока с кабинетом на опубликованном плане по корпусу и номеру. | — |
| `cli/indoor.ts` | Команда `npm run indoor`: импорт, публикация и откат планов, список кабинетов. | — |
| `application/audit/DataRetentionWorker.ts` | Фоновый воркер сроков хранения: при старте и раз в сутки выполняет задачи очистки; ошибка одной не останавливает остальные. | `class DataRetentionWorker` |
| `application/user/contactVisibility.ts` | Правила видимости личных контактов (`phone`, `telegram`, `vkId`, `birthDate`): только себе и `ADMIN`/`SUPERADMIN`. | `canSeePrivateContacts`, `applyContactVisibility` |
| `application/user/PurgeDeletedUsersUseCase.ts` | Retention (BE-13): окончательно удаляет учётки с `deleted_at` старше `DELETED_USER_RETENTION_DAYS` дней; общие записи обезличиваются (BE-68). | `class PurgeDeletedUsersUseCase` |
| `application/user/PurgeInactiveSessionsUseCase.ts` | Retention (BE-164): удаляет истёкшие и закрытые сессии. | `class PurgeInactiveSessionsUseCase` |
| `application/notification/CreateNotificationsUseCase.ts` | Пишет пачку уведомлений в списки пользователей с учётом настроек; не бросает, сбой — в лог (BE-176). | `class CreateNotificationsUseCase` |
| `application/notification/NotifySubstitutionUseCase.ts` | Замена учителя → ученикам класса, новому и снятому учителю; прошедшие уроки пропускаются (BE-176). | `class NotifySubstitutionUseCase` |
| `application/notification/NotifyLeaveDecisionUseCase.ts` | Решение по заявке на выезд → ученику, в том числе автоматическое (BE-176). | `class NotifyLeaveDecisionUseCase` |
| `application/notification/GetNotificationsUseCase.ts` | Страница своих уведомлений и число непрочитанных (BE-176). | `class GetNotificationsUseCase` |
| `application/notification/MarkNotificationsReadUseCase.ts` | Отметка одного или всех своих уведомлений прочитанными (BE-176). | `class MarkNotificationsReadUseCase` |
| `application/notification/PurgeExpiredNotificationsUseCase.ts` | Retention (BE-176): удаляет уведомления старше `NOTIFICATION_RETENTION_DAYS` дней. | `class PurgeExpiredNotificationsUseCase` |
| `application/user/GetCurrentUserUseCase.ts` | Сценарий получения профиля текущего пользователя по JWT ID. | `class GetCurrentUserUseCase` |
| `application/user/GetUserAvatarUseCase.ts` | Фото профиля отдельно от списков; заблокированного видит только администрация (BE-254). | `class GetUserAvatarUseCase` |
| `application/user/UpdateProfileUseCase.ts` | Сценарий редактирования личных данных (имя, фамилия). | `class UpdateProfileUseCase` |
| `application/user/ChangePasswordUseCase.ts` | Смена пароля: проверка текущего, политика, снятие `mustChangePassword`, новый токен. | `class ChangePasswordUseCase` |
| `application/user/GetTeachersUseCase.ts` | Сценарий выборки всех преподавателей для рейтинга. | `class GetTeachersUseCase` |
| `application/schedule/GetScheduleByUserIdUseCase.ts` | Сценарий выборки персонального расписания ученика на дату (с проверкой доступа). | `class GetScheduleByUserIdUseCase` |
| `application/schedule/scheduleAccessPolicy.ts` | Правила доступа к персональному расписанию (VIS-01): своё и учителей — всем; расписание ученика — ему, учителям, STAFF и администрации. ДЗ урока — всем, кроме STAFF (BE-96). | `class ScheduleAccessPolicy`, `canViewAnyScheduleOf`, `canViewHomework`, `SCHEDULE_FORBIDDEN` |
| `application/schedule/AutoHomeworkSyncUseCase.ts` | Дедлайны учеников класса по ДЗ урока (BE-153): текст, срок по МСК; сбой — в лог. Вызывается из `AddLessonToScheduleUseCase`. | `class AutoHomeworkSyncUseCase` |
| `application/schedule/GetScheduleUseCase.ts` | Сценарий выборки расписания группы. | `class GetScheduleUseCase` |
| `application/schedule/GetScheduleByDateUseCase.ts` | Сценарий выборки расписания группы на конкретный день. | `class GetScheduleByDateUseCase` |
| `application/request/GetRequestCommentsUseCase.ts` | История заметок заявки: создателю — без имён, обработчикам — с автором, остальным — как несуществующая (BE-131). | `class GetRequestCommentsUseCase` |
| `application/deadline/CreateDeadlineUseCase.ts` | Сценарий создания нового дедлайна. | `class CreateDeadlineUseCase` |
| `application/deadline/GetUserDeadlinesUseCase.ts` | Сценарий выборки списка задач конкретного пользователя. | `class GetUserDeadlinesUseCase` |
| `application/deadline/CompleteDeadlineUseCase.ts` | Сценарий отметки дедлайна выполненным и снятия отметки (повтор не меняет результат). | `class CompleteDeadlineUseCase` |
| `application/rating/RateTeacherUseCase.ts` | Сценарий отправки анонимной оценки преподавателю. | `class RateTeacherUseCase` |
| `application/rating/GetTeacherRatingsUseCase.ts` | Отзывы по учителю; отдаёт только опубликованные (`APPROVED`). | `class GetTeacherRatingsUseCase` |
| `application/rating/ratingAuthorPolicy.ts` | Отзыв для админки: `userId` автора — только `SUPERADMIN`, остальным подпись «Аноним» (BE-57). | `toModeratedRating()` |
| `application/rating/PurgeExpiredRatingsUseCase.ts` | Retention (BE-14): удаляет отзывы `ratings`, созданные раньше `REVIEW_RETENTION_DAYS` дней. | `class PurgeExpiredRatingsUseCase` |
| `application/story/GetStoriesUseCase.ts` | Сценарий выборки актуальных историй гимназии. | `class GetStoriesUseCase` |
| `application/story/storyView.ts` | Состав сторис в ответах API: свой просмотр, счётчик для учителей и администрации, без автора и чужих id (BE-97). | `toStoryView()`, `StoryView` |
| `application/story/SetStoryLikeUseCase.ts` | Поставить или снять свой лайк (BE-265). | `class SetStoryLikeUseCase` |
| `application/story/GetStoryLikesUseCase.ts` | Кто поставил лайк — для администрации (BE-265). | `class GetStoryLikesUseCase` |
| `application/story/MarkStoryAsViewedUseCase.ts` | Сценарий фиксации факта просмотра истории пользователем. | `class MarkStoryAsViewedUseCase` |
| `application/story/CreateStoryUseCase.ts` | Сценарий создания новой истории гимназии с ссылкой и таймером. | `class CreateStoryUseCase` |
| `application/story/UpdateStoryUseCase.ts` | Сценарий обновления параметров истории гимназии. | `class UpdateStoryUseCase` |
| `application/story/DeleteStoryUseCase.ts` | Сценарий мягкого удаления истории гимназии. | `class DeleteStoryUseCase` |
| `application/quote/GetDailyQuoteUseCase.ts` | Цитата пользователя на сегодня (BE-270). | `class GetDailyQuoteUseCase` |
| `application/quote/ManageQuotesUseCase.ts` | Список цитат: просмотр, добавление, правка, удаление. | `class ManageQuotesUseCase` |
| `application/announcement/GetAnnouncementsUseCase.ts` | Сценарий выборки объявлений гимназии. | `class GetAnnouncementsUseCase` |
| `application/announcement/GetAnnouncementByCategoryUseCase.ts` | Сценарий выборки объявлений по категории. | `class GetAnnouncementByCategoryUseCase` |
| `application/announcement/visibleAnnouncements.ts` | Фильтр по аудитории и сроку для маршрутов чтения (BE-275). | `visibleAnnouncements()` |
| `application/announcement/GetAdminAnnouncementsUseCase.ts` | Все объявления с пометкой `expired` и классы для панели (BE-275). | `class GetAdminAnnouncementsUseCase` |
| `application/announcement/UpdateAnnouncementUseCase.ts` | Сценарий редактирования существующего объявления. | `class UpdateAnnouncementUseCase` |
| `application/grades/AdminImportMeshGradesUseCase.ts` | Сценарий парсинга CSV отчетов МЭШ, сопоставления учеников и замены оценок троек «ученик, предмет, период» из файла (BE-204). | `class AdminImportMeshGradesUseCase` |
| `application/grades/meshCsv.ts` | Чтение CSV ведомости: разделитель файла, колонки, ячейка оценок целиком, признаки сдвига колонок (BE-204). | `detectDelimiter()`, `parseCsvLine()`, `parseGradeTokens()`, `hasShiftedColumns()` |
| `application/grades/importedGradeId.ts` | Постоянный id импортированной оценки по её содержанию и учебному году: повторный импорт не создаёт дублей (BE-148); границы учебного года. | `createGradeIdGenerator()`, `schoolYear()`, `schoolYearRange()` |
| `application/grades/studentNameMatcher.ts` | Поиск ученика для импорта МЭШ по классу и полному имени (с отчеством или без); тёзки в классе — неоднозначность; `10А` и `10-А` — один класс (BE-186). | `class StudentNameMatcher`, `normalizeGroup`, `normalizeName` |
| `application/grades/GetStudentGradesUseCase.ts` | Сценарий выборки полной ведомости оценок и расчета средневзвешенного балла ученика. | `class GetStudentGradesUseCase` |
| `application/house/AwardHousePointsUseCase.ts` | Сценарий начисления баллов Дому («Север», «Юг», «Восток», «Запад») по категориям; сбой БД — общий текст в `Result`, причина в серверном логе (BE-84). | `class AwardHousePointsUseCase` |
| `application/house/GetHouseCupStandingsUseCase.ts` | Сценарий расчета турнирной таблицы Кубка Лиги Домов и получения последних транзакций. | `class GetHouseCupStandingsUseCase` |
| `application/boarding/BoardingCheckInUseCase.ts` | Сценарий отметки воспитанника пансиона: статус по времени и помета о кампусе; координаты не сохраняются (BE-137). | `class BoardingCheckInUseCase` |
| `application/boarding/CreateWeekendLeaveRequestUseCase.ts` | Сценарий подачи заявления на выезд: не раньше сегодняшнего дня по МСК, без пересечений с `PENDING`/`APPROVED` ученика (BE-154), от часа до 100 дней (BE-206, BE-232). | `class CreateWeekendLeaveRequestUseCase` |
| `application/boarding/curfewClock.ts` | Расчёты по московскому времени: окно комендантского часа, начало ночи, граница отметок реестра (днём — последний подъём, в комендантский час — начало вечернего окна, BE-137), поздняя отметка (22:00–06:00). | `isWithinCurfewWindow()`, `curfewNightStart()`, `rosterCheckInCutoff()`, `assertBoardingHours()`, `isLateCheckIn()` |
| `application/boarding/GetBoardingRosterUseCase.ts` | Сценарий выборки суточного ростера переклички воспитанников пансиона. | `class GetBoardingRosterUseCase` |
| `application/boarding/GetLeaveRequestsUseCase.ts` | Сценарий чтения заявлений на выезд с именами учеников (BE-258): `PENDING` с непрошедшим возвращением (BE-183) и решённые за `days` дней, с лимитом (BE-81); сбой БД — общий текст в `Result`, причина в серверном логе (BE-80). | `class GetLeaveRequestsUseCase` |
| `application/boarding/GetStudentBoardingStatusUseCase.ts` | Сценарий получения статуса пансиона гимназиста (сегодняшний чек-ин, активные заявления). | `class GetStudentBoardingStatusUseCase` |
| `application/boarding/UpdateLeaveRequestStatusUseCase.ts` | Сценарий согласования или отклонения заявления на выезд: только `PENDING`, решение окончательное и пишется в аудит (BE-79); просроченную одобрить нельзя (BE-219). | `class UpdateLeaveRequestStatusUseCase` |
| `application/boarding/LeaveRequestExpiryWorker.ts` | Фоновое отклонение нерешённых заявок на выезд с прошедшей датой возвращения (BE-219) и повтор уведомлений о решениях, не сохранившихся из-за сбоя (BE-257); заблокированные пропускаются до следующего тика и не прерывают текущий (BE-233). | `class LeaveRequestExpiryWorker` |
| `application/admin/AdminGetDashboardStatsUseCase.ts` | Сценарий вычисления сводных метрик дашборда администратора; CSI — только по одобренным отзывам (BE-116). | `class AdminGetDashboardStatsUseCase` |
| `application/admin/AdminGetUsersUseCase.ts` | Сценарий выборки пользователей с пагинацией, поиском и фильтром ролей. | `class AdminGetUsersUseCase` |
| `application/admin/AdminCreateUserUseCase.ts` | Создание учётки администратором с временным паролем от сервера. | `class AdminCreateUserUseCase` |
| `application/admin/AdminResetPasswordUseCase.ts` | Сброс пароля: новый временный пароль, завершение сессий. | `class AdminResetPasswordUseCase` |
| `application/admin/temporaryCredentials.ts` | Выдача временного пароля (TTL 7 дней). | `assignTemporaryPassword` |
| `application/admin/AdminUpdateUserStatusUseCase.ts` | Сценарий активации/деактивации учетной записи пользователя. | `class AdminUpdateUserStatusUseCase` |
| `application/admin/managedAccountWrite.ts` | Запись в чужую учётку со сверкой роли под блокировкой; при смене роли права проверяются заново (BE-180). | — |
| `application/admin/AdminDeleteUserUseCase.ts` | Сценарий мягкого удаления пользователя (`softDelete`). | `class AdminDeleteUserUseCase` |
| `application/admin/AdminBatchImportUsersUseCase.ts` | Сценарий пакетного создания пользователей из CSV/Excel; `onUserCreated` вызывается после создания каждой учётки (BE-238), `onUnconfirmed` — если БД не подтвердила создание (BE-243); оба — для аудита. | `class AdminBatchImportUsersUseCase` |
| `application/admin/CreateScheduleUseCase.ts` | Сценарий инициализации дня расписания для класса гимназии; повторный запрос возвращает существующее (BE-171). | `class CreateScheduleUseCase` |
| `application/admin/GetSubjectsUseCase.ts` | Сценарий получения справочника всех учебных дисциплин. | `class GetSubjectsUseCase` |
| `application/admin/CreateSubjectUseCase.ts` | Сценарий создания новой учебной дисциплины. | `class CreateSubjectUseCase` |
| `application/admin/DeleteSubjectUseCase.ts` | Сценарий удаления дисциплины из общешкольного реестра. | `class DeleteSubjectUseCase` |
| `application/admin/UpdateLessonHomeworkUseCase.ts` | Правка ДЗ урока и дедлайнов по нему; `deadlines: null` — синхронизацию надо повторить (BE-256). | `class UpdateLessonHomeworkUseCase` |
| `application/admin/AssignTeacherSubjectUseCase.ts` | Сценарий закрепления дисциплины за педагогом (аккредитация). | `class AssignTeacherSubjectUseCase` |
| `application/admin/teacherExists.ts` | Общая проверка: предмет, урок и замену можно назначить только активному `TEACHER` (BE-127, BE-170). | `ensureActiveTeacher()` |
| `application/admin/RemoveTeacherSubjectUseCase.ts` | Сценарий отзыва закрепления дисциплины у педагога. | `class RemoveTeacherSubjectUseCase` |
| `application/admin/GetTeacherSubjectsUseCase.ts` | Сценарий выборки дисциплин конкретного преподавателя. | `class GetTeacherSubjectsUseCase` |
| `application/admin/canteen/AdminCreateOrUpdateMenuUseCase.ts` | Сценарий создания или обновления меню столовой на день; блюда не трогает, занятые дата и приём пищи — `MENU_SLOT_TAKEN` (BE-171). | `class AdminCreateOrUpdateMenuUseCase` |
| `application/admin/canteen/AdminAddMenuItemUseCase.ts` | Сценарий добавления блюда в меню с расчетом КБЖУ и аллергенов. | `class AdminAddMenuItemUseCase` |
| `application/admin/canteen/AdminUpdateMenuItemUseCase.ts` | Сценарий изменения параметров блюда столовой. | `class AdminUpdateMenuItemUseCase` |
| `application/admin/canteen/AdminDeleteMenuItemUseCase.ts` | Сценарий удаления позиции блюда из меню. | `class AdminDeleteMenuItemUseCase` |
| `application/admin/canteen/AdminCopyWeekMenuUseCase.ts` | Сценарий копирования недельного рациона питания; уже заведённые приёмы пищи пропускаются (BE-94). | `class AdminCopyWeekMenuUseCase` |
| `scripts/check-db.ts`, `scripts/check-db.js` | Ручная проверка БД: список миграций, число учёток по ролям, наличие демо-учётки; без email и хешей (BE-244). | Node.js script |
| `scripts/force-migrate.ts`, `scripts/force-migrate.js` | Ручной запуск миграций; ошибка — через `describeError()`, код выхода 1 (BE-244). | Node.js script |
| `scripts/copy-migrations.js` | Скрипт копирования всех SQL-файлов миграций в директорию `dist/` для продакшн сборки Docker. | Node.js script |

### 1.4. Слой представления (Presentation Layer: Routes, Controllers, Middleware)
Каталог: [backend/src/presentation/](../backend/src/presentation)

| Файл | Описание и ответственность | Экспорты / Символы |
| :--- | :--- | :--- |
| `presentation/routes/authRoutes.ts` | Роуты аутентификации (`/api/auth/login`; `/register` всегда отвечает `403 REGISTRATION_DISABLED`). | `authRoutes()` |
| `presentation/routes/healthRoutes.ts` | Публичные `GET /health` и `GET /api/health`; при сбое БД — 503 без текста ошибки (BE-168). | `healthRoutes()` |
| `presentation/routes/versionRoutes.ts` | Публичный `GET /api/version` → `{ version, minAppVersion }` (BE-40). | `versionRoutes()` |
| `presentation/routes/userRoutes.ts` | Роуты профиля и учителей (`/api/users/me`, `/teachers`). | `userRoutes()` |
| `presentation/routes/scheduleRoutes.ts` | Роуты расписания (`/api/schedule/user/:userId/:date`, `/:groupId`). | `scheduleRoutes()` |
| `presentation/routes/deadlineRoutes.ts` | Роуты дедлайнов (`/api/deadlines`, `/:id/complete`). | `deadlineRoutes()` |
| `presentation/routes/ratingRoutes.ts` | Роуты рейтингов учителей (`/api/ratings`). | `ratingRoutes()` |
| `presentation/routes/storyRoutes.ts` | Роуты историй гимназии (`/api/stories`, `/:id/view`); создание, правка и удаление пишутся в аудит (BE-162). | `storyRoutes()` |
| `presentation/routes/quoteRoutes.ts` | Роуты «Мысли дня» (`/api/quotes`): цитата — всем, список — администрации. | `quoteRoutes()` |
| `presentation/routes/announcementRoutes.ts`| Роуты объявлений (`/api/announcements`). | `announcementRoutes()` |
| `presentation/routes/roomRoutes.ts` | Роуты справочника аудиторий (`/api/rooms`, `/:number`). | `roomRoutes()` |
| `presentation/routes/requestRoutes.ts` | Роуты сервисных заявок (`/api/requests`, `/:id/status`, `/:id/comments`). | `requestRoutes()` |
| `presentation/routes/canteenRoutes.ts` | Роуты меню столовой (`/api/canteen/menu/today`, `/:date`). | `canteenRoutes()` |
| `presentation/routes/gradeRoutes.ts` | Роуты успеваемости (`/api/grades/my`). | `gradeRoutes()` |
| `presentation/routes/houseRoutes.ts` | Роуты Лиги Домов (`/api/houses/standings`, `/award`, `/import*`). | `houseRoutes()` |
| `presentation/routes/boardingRoutes.ts`| Роуты пансиона (`/api/boarding/my-status`; `/check-in`, `/leave-request` — только STUDENT, BE-78; у `/leave-request` — `writeRateLimiter`, BE-206); служебные `/admin/roster`, `/admin/leave-requests*` — `requireRoles` STAFF/ADMIN/SUPERADMIN (BE-24a, BE-83). | `boardingRoutes()` |
| `presentation/routes/notificationRoutes.ts` | Роуты списка уведомлений (`/api/notifications`), все роли, только свои; запись — с `writeRateLimiter` (BE-176). | `notificationRoutes` |
| `presentation/routes/adminRoutes.ts` | Маршруты административной панели (`/api/admin/*`, RBAC guard, CSV импорт ведомостей, модерация анонсов). | `adminRoutes()` |
| `presentation/controllers/AuthController.ts` | Контроллер обработки HTTP-запросов авторизации. | `class AuthController` |
| `presentation/controllers/respondWithError.ts` | Ответ на неудачу use case: `STORAGE_FAILURE` → 500 без текста, иначе заданный статус и текст ошибки (BE-140). | `respondWithError()` |
| `presentation/controllers/UserController.ts` | Контроллер профиля и управления пользователями. | `class UserController` |
| `presentation/controllers/ScheduleController.ts` | Контроллер выдачи индивидуального/группового расписания. | `class ScheduleController` |
| `presentation/controllers/DeadlineController.ts` | Контроллер управления задачами и статусами. | `class DeadlineController` |
| `presentation/controllers/RatingController.ts` | Контроллер приема и агрегации оценок (вычисляет ip_hash). | `class RatingController` |
| `presentation/controllers/StoryController.ts` | Контроллер отдачи историй и отметки просмотров. | `class StoryController` |
| `presentation/controllers/QuoteController.ts` | Контроллер «Мысли дня». | `class QuoteController` |
| `presentation/controllers/AnnouncementController.ts` | Контроллер выдачи объявлений по категориям. | `class AnnouncementController` |
| `presentation/controllers/RoomController.ts` | Контроллер каталога аудиторий, корпусов и этажей. | `class RoomController` |
| `presentation/controllers/RequestController.ts` | Контроллер создания и модерации сервисных заявок. | `class RequestController` |
| `presentation/controllers/CanteenController.ts` | Контроллер столовой: меню на даты и приемы пищи. | `class CanteenController` |
| `presentation/controllers/GradeController.ts` | Контроллер успеваемости ученика (импорт МЭШ — в `AdminController`). | `class GradeController` |
| `presentation/controllers/HouseController.ts` | Контроллер лидерборда Домов и начисления очков. | `class HouseController` |
| `presentation/controllers/BoardingController.ts` | Контроллер вечерних чек-инов, заявок на выезд и ростера пансиона. | `class BoardingController` |
| `presentation/controllers/NotificationController.ts` | Контроллер списка уведомлений; поля ответа — как у `FormattedNotification` во Flutter (BE-176). | `class NotificationController` |
| `presentation/controllers/AdminController.ts` | Контроллер админ-панели (дашборд, пользователи, CSV-импорт, тикеты). | `class AdminController` |
| `presentation/middleware/authMiddleware.ts` | Проверка валидности Bearer JWT токена в заголовке запроса. | `authMiddleware` |
| `presentation/middleware/generalRateLimiter.ts` | Общий лимит запросов: 100/мин на сессию и на пользователя с действительным токеном, иначе 300/мин на IP (BE-240); вход считают свои лимиты (BE-245), здесь для него потолок 3000/мин на IP (BE-248). | `createGeneralRateLimiter`, `createUserRateLimiter` |
| `presentation/middleware/bearerToken.ts` | Единый разбор заголовка `Authorization` (только схема Bearer). | `extractBearerToken` |
| `presentation/middleware/sessionGuardMiddleware.ts` | Проверка сессии: блокировка, версия пароля, обязательная смена, отзыв и срок сессии по `jti`. | `sessionGuard` |
| `shared/utils/temporaryPassword.ts` | Криптостойкий генератор временных паролей без похожих символов. | `generateTemporaryPassword` |
| `shared/utils/moscowTime.ts` | Календарный день и время по часам Europe/Moscow независимо от TZ процесса; DATE домена — UTC-полночь дня. | `moscowDateKey`, `utcDateKey`, `addDaysToDateKey`, `moscowWallTime`, `parseSchoolMoment` |
| `presentation/middleware/rbacMiddleware.ts` | Проверка прав доступа пользователя по списку `Permission`. | `requirePermission`, `requireRoles` |
| `presentation/middleware/accessDeniedLogger.ts` | Строка `[ACCESS_DENIED]` в серверном логе на каждый ответ 403: `userId`, роль, метод, путь (BE-95); пишется один раз — при завершении ответа или по `close`, поэтому виден и отказ после раннего обрыва (BE-191, BE-227). | `accessDeniedLogger` |
| `presentation/middleware/onResponseEnded.ts` | Вызов функции один раз, когда обработчик завершил ответ, даже если клиент оборвал соединение (BE-199); используют аудит и лог отказов. | `onResponseEnded` |
| `presentation/middleware/asyncHandler.ts` | Передаёт исключение async-обработчика в `errorHandlerMiddleware`: без него в Express 4 запрос зависает, а процесс получает `unhandledRejection` (BE-141). | `asyncHandler()` |
| `presentation/middleware/validationMiddleware.ts` | Валидация тела (`validate`), параметров пути (`validateParams`) и query (`validateQuery`) против схемы Zod; ошибка — 400 `VALIDATION_ERROR`. `validate` кладёт в `req.body` результат разбора: `.trim()`/`.default()` применены, поля вне схемы отброшены; `validateQuery` так же заменяет `req.query`; `req.params` не меняется. | `validate`, `validateParams`, `validateQuery` |
| `presentation/middleware/securityHeaders.ts` | Заголовки безопасности helmet и Content-Security-Policy для API и раздаваемой админки (BE-41). | `securityHeaders` |
| `presentation/middleware/sanitizationMiddleware.ts` | Санитайзинг строк тела запроса (защита от XSS/инъекций); ключ `__proto__` отбрасывается на любой вложенности (BE-193); тело глубже 20 уровней — 400 `BODY_TOO_DEEP` (BE-222). | `sanitizeInput`, `MAX_BODY_DEPTH` |
| `presentation/middleware/malformedUrlMiddleware.ts` | NUL-байт и битая кодировка в адресе → 400 `INVALID_URL` (BE-145). | `rejectMalformedUrl` |
| `presentation/middleware/apiNotFound.ts` | Неизвестный `/api/*` → 404 JSON `NOT_FOUND` (BE-168). | `apiNotFound` |
| `presentation/middleware/errorHandlerMiddleware.ts` | Глобальный перехватчик исключений с форматированием в envelope. | `errorHandlerMiddleware` |

### 1.5. Слой инфраструктуры (Infrastructure Layer: PostgreSQL & Migrations)
Каталог: [backend/src/infrastructure/database/](../backend/src/infrastructure/database)

| Файл | Описание и ответственность | Экспорты / Символы |
| :--- | :--- | :--- |
| `postgres/inTransaction.ts` | Транзакция для репозиториев, возвращающих `Result`: успех — COMMIT, отказ или исключение — ROLLBACK. | `inTransaction()` |
| `postgres/anonymiseUserRecords.ts` | Обезличивание заявок, комментариев, баллов Домов и аудита стираемых учёток в транзакции `purgeDeletedBefore` (BE-68). | `anonymiseUserRecords()` |
| `shared/utils/isUuid.ts` | Проверка id перед чтением: не-UUID — «не найдено», а не ошибка Postgres 22P02 (BE-140). | `isUuid()` |
| `postgres/pgErrors.ts` | Разбор SQLSTATE: нарушение UNIQUE и внешнего ключа — ожидаемый отказ, а не сбой (BE-144). | `isUniqueViolation()`, `isForeignKeyViolation()` |
| `gradePeriodFilter.ts` | Разбор периода из запроса оценок: номер триместра, итоговые или подстрока; одни правила для SQL и мока (BE-195). | `parseGradePeriod()`, `trimesterPattern()`, `matchesGradePeriod()` |
| `postgres/PostgresUserRepository.ts` | Реализация `IUserRepository` на SQL-запросах к PostgreSQL. | `class PostgresUserRepository` |
| `postgres/PostgresSessionRepository.ts` | Реализация `ISessionRepository`: создание, список, отзыв и очистка сессий (BE-164). | `class PostgresSessionRepository` |
| `postgres/PostgresScheduleRepository.ts`| Реализация `IScheduleRepository` (уроки из `lessons`, имя учителя из `users`). DATE расписания читается как UTC-полночь дня (`toUtcDay`), как `new Date("YYYY-MM-DD")` в контроллере. `addLesson`, `substituteTeacher`, `deleteLesson` меняют одну строку `lessons` в транзакции; добавление и замена берут `pg_advisory_xact_lock` по дате (BE-169). | `class PostgresScheduleRepository` |
| `postgres/PostgresDeadlineRepository.ts`| Реализация `IDeadlineRepository` (фильтрация по пользователю/статусу). `syncLessonHomework` блокирует урок и пишет дедлайны класса одним `INSERT … ON CONFLICT` (BE-153). | `class PostgresDeadlineRepository` |
| `postgres/PostgresRatingRepository.ts` | Реализация `IRatingRepository` с проверкой `version` для OCC, статусом модерации и удалением по id (BE-55). | `class PostgresRatingRepository` |
| `postgres/PostgresStoryRepository.ts` | Реализация `IStoryRepository` с отсечением `deleted_at IS NULL`. | `class PostgresStoryRepository` |
| `postgres/PostgresQuoteRepository.ts` | Реализация `IQuoteRepository`; мок — `memory/MockQuoteRepository.ts`. | `class PostgresQuoteRepository` |
| `postgres/PostgresAnnouncementRepository.ts`| Реализация `IAnnouncementRepository` с фильтрами по категориям; `delete` — мягкое удаление (`deleted_at`), чтения удалённые не отдают (BE-110). | `class PostgresAnnouncementRepository` |
| `postgres/PostgresRoomRepository.ts` | Реализация репозитория аудиторий (фильтры по корпусу/этажу). | `class PostgresRoomRepository` |
| `postgres/PostgresRequestRepository.ts`| Реализация репозитория сервисных тикетов. | `class PostgresRequestRepository` |
| `postgres/PostgresCanteenMenuRepository.ts`| Реализация репозитория столовой (джойн `canteen_menu` и `menu_items`); «меню на сегодня» — по московскому календарю (BE-109, тест `tests/unit/CanteenTodaysMenuMoscow.test.ts` для мока). | `class PostgresCanteenMenuRepository` |
| `postgres/PostgresNotificationPreferencesRepository.ts` | Реализация `INotificationRepository`: настройки уведомлений пользователя, общие для профиля и воркера дедлайнов (BE-166); `update` атомарно меняет только переданные поля (BE-210). | `class PostgresNotificationPreferencesRepository` |
| `postgres/PostgresUserNotificationRepository.ts` | Реализация `IUserNotificationRepository`: таблица `notifications` (BE-176). | `class PostgresUserNotificationRepository` |
| `normalizedName.ts` | Сравнение имён классов и предметов без регистра и знаков — для SQL и моков. | `normalizedNameSql`, `normalizeName` |
| `postgres/PostgresGradeRepository.ts` | Реализация `IGradeRepository` (пакетный INSERT, замена оценок ведомости одной транзакцией, BE-204; расчет средневзвешенного балла; фильтр периода — номер триместра отдельным числом, текст через ILIKE с экранированием, BE-103; разбор — в `gradePeriodFilter.ts`). | `class PostgresGradeRepository` |
| `postgres/PostgresHouseRepository.ts` | Реализация `IHouseRepository` (агрегация очков по домам, запись истории транзакций с проверкой ученика и повторной отправки в одной транзакции, BE-156). | `class PostgresHouseRepository` |
| `postgres/PostgresBoardingRepository.ts`| Реализация `IBoardingRepository` (чек-ины переклички, заявления на выезд, ростер). | `class PostgresBoardingRepository` |
| `migrations/migrationRunner.ts` | Автоматический загрузчик и исполнитель SQL-миграций из файлов 001-045. | `runMigrations()` |

---

## 2. Клиентская часть (Flutter Frontend)

Корень каталога: [flutter/](../flutter)

### 2.1. Конфигурация и точка входа
| Файл | Описание и ответственность | Экспорты / Символы |
| :--- | :--- | :--- |
| [flutter/lib/main.dart](../flutter/lib/main.dart) | Главная точка входа Flutter: инициализация локализации (ru_RU), `ProviderScope`, переключение `AuthNavigator`/`MainNavigator`, 4 таба `BottomNavigationBar`. | `main()`, `class PrimakovApp`, `class MainNavigator` |
| [flutter/lib/config/api_config.dart](../flutter/lib/config/api_config.dart) | Синглтон Dio, baseUrl из `API_BASE_URL`, инъекция Bearer-токена, логирование, обработка 401. | `class ApiConfig` |
| [flutter/lib/config/app_colors.dart](../flutter/lib/config/app_colors.dart) | Палитра цветов: геральдический красный гимназии (`primaryRed`), светлая и темная темы. | `class AppColors` |
| [flutter/lib/config/app_theme.dart](../flutter/lib/config/app_theme.dart) | Конфигурация тем `ThemeData.light` и `ThemeData.dark` по Material 3, общая полоса прокрутки. | `class AppTheme` |
| [flutter/lib/config/app_typography.dart](../flutter/lib/config/app_typography.dart) | Типографические стили для семейств шрифтов Manrope и Inter. | `class AppTypography` |
| [flutter/lib/config/app_spacing.dart](../flutter/lib/config/app_spacing.dart) | Константы отступов (xs..xxl) и радиусов скруглений (radiusSm..radiusPill). | `class AppSpacing` |

### 2.2. Модели данных (DTO)
| Файл | Описание и ответственность | Экспорты / Символы |
| :--- | :--- | :--- |
| [flutter/lib/models/api_models.dart](../flutter/lib/models/api_models.dart) | Единый файл всех DTO с `fromJson`, `toJson` и `copyWith`: `User`, `UserRole`, `Lesson`, `Schedule`, `Deadline`, `DeadlineStatus`, `Rating`, `Story`, `Announcement`, `Room`, `SupportRequest`, `RequestType`, `RequestPriority`, `RequestStatus`, `CanteenMenu`, `CanteenMenuItem`, `MealType`, `NotificationSettings`, `GradeItem`, `SubjectGradeSummary`, `HouseStanding`, `HouseCupInfo`, `BoardingStatus`, `BoardingCheckInItem`, `WeekendLeaveRequestItem`. | `class User`, `class Lesson`, `class Schedule`, `class Deadline`, `class GradeItem`, `class HouseCupInfo`, `class BoardingStatus` и др. |

### 2.3. Сетевой слой (API Services)
Каталог: [flutter/lib/services/api/](../flutter/lib/services/api)

| Файл | Описание и ответственность |
| :--- | :--- |
| `auth_service.dart` | HTTP-клиент для входа (`/api/auth/login`). |
| `schedule_service.dart` | HTTP-клиент для получения расписания по `userId` и `groupId`. |
| `deadline_service.dart` | HTTP-клиент для создания, чтения и завершения дедлайнов. |
| `notification_service.dart` | HTTP-клиент уведомлений: страница списка, отметка одного и всех. Тесты — `flutter/test/notification_center_test.dart`. |
| `rating_service.dart` | HTTP-клиент для отправки оценки преподавателю и чтения рейтинга. |
| `canteen_service.dart` | HTTP-клиент для загрузки меню столовой по датам и приемам пищи. |
| `request_service.dart` | HTTP-клиент для создания и смены статуса тикетов техподдержки. |
| `story_service.dart` | HTTP-клиент для получения сторис и отправки отметки о просмотре. |
| `quote_service.dart` | Цитата дня: `GET /quotes/today` (BE-270). |
| `announcement_service.dart`| HTTP-клиент для получения объявлений по категориям. |
| `grades_service.dart` | HTTP-клиент для получения оценок и средневзвешенного балла (`/api/grades/my`). |
| `house_service.dart` | HTTP-клиент для получения таблицы Кубка Домов (`/api/houses/standings`). |
| `boarding_service.dart` | HTTP-клиент для чек-ина переклички, подачи заявления на выезд и статуса пансиона (`/api/boarding/*`). |
| `user_service.dart` | HTTP-клиент для работы с профилем (`/api/users/me`) и списком преподавателей. |

### 2.4. Провайдеры состояния (Riverpod)
Каталог: [flutter/lib/providers/](../flutter/lib/providers)

| Файл | Описание и ответственность | Ключевые провайдеры |
| :--- | :--- | :--- |
| `auth_provider.dart` | Управление состоянием авторизации, хранение токена и профиля. | `authProvider`, `isAuthenticatedProvider`, `currentUserProvider` |
| `schedule_provider.dart` | Загрузка и кэширование расписания уроков на выбранную дату. | `scheduleProvider`, `selectedDateProvider` |
| `deadline_provider.dart` | Реактивный список учебных задач, оптимистичные обновления. | `deadlineProvider`, `pendingDeadlinesProvider` |
| `rating_provider.dart` | Состояние рейтингов учителей, отправка оценок и отзывов. | `ratingProvider` |
| `canteen_provider.dart` | Загрузка меню на дату и выбранный прием пищи. | `canteenProvider`, `selectedMealTypeProvider` |
| `room_provider.dart` | Справочник аудиторий; неудачное обновление не стирает загруженный список. | `roomProvider` |
| `request_provider.dart` | Управление тикетами техподдержки пользователя. | `requestProvider` |
| `story_sound_provider.dart` | Выключен ли звук в историях; выбор хранится на устройстве (BE-266). | `storyMutedProvider` |
| `story_provider.dart` | Список историй гимназии и локальный трекинг просмотров. | `storyProvider` |
| `quote_provider.dart` | Цитата дня; новый запрос с новым школьным днём и сессией. | `quoteProvider` |
| `announcement_provider.dart`| Список официальных объявлений с фильтрами категорий. | `announcementProvider` |
| `grades_provider.dart` | Загрузка ведомости успеваемости с оффлайн-кэшированием в Hive `grades_cache_box`. | `gradesProvider` |
| `house_provider.dart` | Данные Кубка Лиги Домов с кэшированием в Hive `house_cache_box`. | `houseProvider` |
| `boarding_provider.dart` | Статус воспитанника пансиона, чек-ин и заявки с кэшированием в Hive `boarding_cache_box`. | `boardingProvider` |
| `user_provider.dart` | Список учителей и операции редактирования личного профиля. | `teachersListProvider`, `userProvider` |
| `ui_provider.dart` | Управление темой оформления и настройками push-уведомлений. | `isDarkModeProvider`, `uiProvider` |

### 2.5. Пользовательский интерфейс: Экраны (Screens)
Каталог: [flutter/lib/screens/](../flutter/lib/screens)

| Файл | Описание и ответственность |
| :--- | :--- |
| `auth/login_screen.dart` | Экран входа с валидацией, переключателем видимости пароля, кнопкой входа и подсказкой, что аккаунт выдаёт гимназия. |
| `main/home_screen.dart` | Главный дашборд Bento Grid: лента Stories, карточка успеваемости, Лига Домов, расписание, баланс, дедлайны, статус дня. Тесты статуса — `flutter/test/home_day_status_test.dart`. |
| `main/home/news_card.dart` | Карточка «Новости гимназии» на главной: листание нажатием и свайпом, лист с полной новостью. Тесты — `flutter/test/news_card_test.dart`. |
| `main/home/quote_card.dart` | Карточка «Мысль дня» на главной; без цитаты скрыта. Тесты — `flutter/test/quote_card_test.dart`. | `QuoteCard` |
| `main/schedule_screen.dart` | Календарное расписание уроков с временными слотами, аудиториями и ДЗ. |
| `main/schedule/week_days.dart` | Дни недели в расписании: лента на телефоне, столбец на планшете. |
| `main/schedule/rest_day_card.dart` | Воскресенье без уроков: фраза и ссылка на дедлайны. |
| `main/lesson_detail_screen.dart` | Экран урока: время, кабинет, преподаватель, задание; маршрут до кабинета, его расписание, отзыв об учителе. |
| `main/deadline_screen.dart` | Трекер дедлайнов с вкладками статусов и конфетти при завершении задачи. |
| `main/add_deadline_screen.dart` | Форма нового дедлайна (шторка): обязательно только название; дата, время, предмет с подсказками и описание — по желанию. |
| `main/story_viewer_screen.dart` | Полноэкранный плеер сторис (Instagram/Telegram style) с кликабельной пилюлей-ссылкой, переходом свайпом и нажатием, закрытием свайпом вниз, паузой по удержанию и музыкой истории. |
| `main/services_screen.dart` | Каталог сервисов гимназии: плитки по разделам «Учёба», «Жизнь в школе», «Обращения и новости» с учётом роли, поиск людей. Тесты — `flutter/test/services_groups_test.dart`. |
| `main/profile_screen.dart` | Профиль учащегося: роль, класс, Дом, переход к настройкам, редактированию и выходу. |
| `main/edit_profile_screen.dart` | Форма изменения имени и фамилии. |
| `main/change_password_screen.dart`| Смена пароля; режим обязательной смены временного пароля (ACC-01). |
| `utils/password_policy.dart`| Политика паролей (как на сервере), ключи ошибок для локализации. |
| `main/settings_screen.dart` | Экран управления темой (светлая/темная) и триггерами уведомлений. |
| `main/notification_center_screen.dart` | Экран In-App Центра уведомлений с фильтрацией (срочные, дедлайны 24ч, расписание) и статусами прочтения. |
| `main/grades_screen.dart` | Экран оценок: средний балл, предметы, веса работ (1/1.5/2). |
| `main/grades/grade_calculator_sheet.dart` | Лист «Расчёт оценки»: оценки 2–5 с коэффициентом 1–3, новый балл и итог. Тесты — `flutter/test/grade_calculator_test.dart`. |
| `main/house_cup_screen.dart` | Экран Лиги Домов: турнирная таблица (Север, Юг, Восток, Запад), баланс очков, карточки и аудит начислений. |
| `main/boarding_screen.dart` | Сервис пансиона: цифровой QR-пропуск, вечерний чек-ин переклички с геолокацией, подача заявки на выезд. |
| `canteen_menu_screen.dart` | Меню столовой: вкладки приёмов пищи следуют за прокруткой, на широком экране — состав, БЖУ и аллергены. Тесты — `flutter/test/canteen_menu_test.dart`. |
| `survey/` | СОП: список анкет, анкета, результаты учителя; данные — `models/survey.dart`, `survey_service.dart`, `survey_provider.dart`. |
| `statistics/` | Показатели учителя; данные — `statistics_service.dart`, `statistics_provider.dart`. |
| `teacher_ratings_screen.dart` | Экран со списком учителей, средними оценками и диалогом анонимного отзыва. |
| `features/campus_map/` | Карта кампуса: `domain`, `data`, `state`, `rendering`, `camera`, `ui`. Территория — `assets/campus/campus_map.json`, её собирает `tool/campus_map/build_campus_map.py`; планы этажей приходят с сервера, демонстрационные собирает `tool/campus_map/build_demo_indoor.py` (корпус B — `demo_building_b.py`, общее — `indoor_builder.py`), их проверяют `test/campus_map/demo_plans_test.dart` и `demo_plans_screen_test.dart`. |
| `../lib/services/diagnostics/app_log.dart`, `../test/app_log_test.dart` | Единственный выход в системный лог и запрет обхода — [logging.md](engineering/logging.md) |
| `../../web-map/` | Публичная карта для гостей на TypeScript и Canvas 2D, прототип на демо-данных; запуск и состав — [README](../web-map/README.md) |
| `../tool/perf/bench.dart`, `../../scripts/perf/` | Замеры приложения (`app_run.dart`) и карты (`map_run.dart`) на устройстве (`device.mjs`) и проверка бюджета размера (`check.mjs`, `budget.json`); описание — [performance.md](engineering/performance.md) |
| `requests/` | Сервисные заявки: `requests_screen.dart` (вкладки), `request_form.dart` (подача), `request_list.dart` (свои заявки и ответы), `request_style.dart` (цвета типов и статусов). По умолчанию список показывает невыполненные, остальное — по фильтру; миграция категории «Другое» — `063_AddOtherRequestType.sql`. |
| `announcements_screen.dart` | Лента официальных объявлений гимназии: клик открывает Apple-style Bottom Sheet модал с полным текстом и кнопкой копирования. |

### 2.6. Переиспользуемые виджеты (Widgets)
Каталог: [flutter/lib/widgets/](../flutter/lib/widgets)

| Файл | Описание и визуальная роль |
| :--- | :--- |
| `lesson_card.dart` | Карточка урока: время, предмет, чип кабинета, индикатор наличия ДЗ. |
| `notification_bell_icon.dart` | Иконка колокольчика с динамическим счетчиком непрочитанных пушей. |
| `soft_offline_badge.dart` | Бейдж мягкого офлайн-режима со статусом синхронизации и временем кэша. |
| `custom_button.dart` | Фирменная кнопка гимназии с анимацией клика и индикатором загрузки. |
| `custom_dropdown.dart` | Выпадающее меню выбора категорий и аудиторий. |

---

## 3. Административная веб-панель (admin-web)

Корень каталога: [admin-web/](../admin-web)

| Файл | Описание и ответственность | Ключевые символы |
| :--- | :--- | :--- |
| `src/main.tsx` | Точка входа React-приложения. | `createRoot` |
| `src/App.tsx` | Главный компонент: роутинг табов, сессии, связывание состояний и fallback при недоступности API. | `App` |
| `src/api/client.ts` | Axios-инстанс с инъекцией JWT Bearer, сохранением токена и селектором `localhost / VPS`. | `apiClient`, `getApiBaseUrl` |
| `src/access.ts` | Что доступно роли в панели: кто входит, `STAFF` ограничен очередью заявок и её маршрутами (BE-76). | `canSignIn`, `isRequestsOnly`, `requestUpdateCall` |
| `tests/access.test.ts` | Тесты `src/access.ts` на `node --test` (`npm test`, Node 22.6+). | — |
| `src/types.ts` | TypeScript интерфейсы сущностей: `User`, `DashboardMetrics`, `ServiceRequest`, `TeacherRating`, `LessonType`, `Subject`, `Schedule`. | `Role`, `User`, `ServiceRequest`, `LessonType` |
| `src/data/mockData.ts` | Реалистичный датасет гимназии для автономного Demo-режима (110+ учеников, 27 учителей, 24 класса). | `MOCK_METRICS`, `MOCK_USERS` |
| `src/context/ToastContext.tsx` | Контекст глобальных Toast-уведомлений об успехе, предупреждениях и ошибках API. | `ToastProvider`, `useToast` |
| `src/context/LanguageContext.tsx` | Контекст двуязычного интерфейса (RU / EN) с мгновенным переключением без перезагрузки. | `LanguageProvider`, `useLanguage` |
| `src/components/Sidebar.tsx` | Боковая навигация в стиле Stitch Design System. | `Sidebar` |
| `src/components/Header.tsx` | Верхняя панель с поисковой строкой, аватаром и информацией о текущем администраторе. | `Header` |
| `src/components/EmptyState.tsx` | Переиспользуемый компонент аккуратного пустого состояния для всех разделов. | `EmptyState` |
| `src/components/ErrorBoundary.tsx` | Предохранитель падений React-компонентов с возможностью перезагрузки упавшего экрана. | `ErrorBoundary` |
| `src/components/LoginModal.tsx` | Окно входа: форма логина, селектор адреса API, кнопка мгновенного входа в демо-режим. | `LoginModal` |
| `src/components/AddUserModal.tsx` | Создание пользователя без ручного пароля (временный выдаёт сервер). | `AddUserModal` |
| `src/components/ImportCsvModal.tsx` | Пакетная выдача учёток из CSV `email,firstName,lastName,role` (колонки по заголовку). | `ImportCsvModal` |
| `src/components/TemporaryPasswordModal.tsx` | Однократный показ временных паролей, копирование и выгрузка CSV. | `TemporaryPasswordModal` |
| `src/components/ForcedPasswordChange.tsx` | Обязательная смена временного пароля администратора при входе. | `ForcedPasswordChange` |
| `src/components/ImportMeshGradesModal.tsx` | Модальное окно Drag-and-Drop парсинга ведомостей оценок МЭШ и пакетной загрузки. | `ImportMeshGradesModal` |
| `src/pages/DashboardView.tsx` | Главный экран: бенто-сетка метрик, график недельной активности, заявки и анонсы. | `DashboardView` |
| `src/pages/UsersView.tsx` | Управление пользователями: фильтры ролей, таблица, переключатели активности, пагинация. | `UsersView` |
| `src/pages/ScheduleView.tsx` | Расписание всех 24 параллелей гимназии (1–11), поддержка ИУП, поиск любого ученика по фамилии, карточки-аккордеоны, «Раскрыть для всех», замена учителей, справочник предметов и матрица закрепления. | `ScheduleView` |
| `src/features/canteen/` | Столовая: `CanteenView` (вкладки), `CalendarTab`, `AssignDialog`, `DishesTab`, `DishDialog`, `PhotoField`, `PresetsTab`, `MenuEditor`, `DishPickerDialog`, `WeekGrid`; `api.ts` и `demoApi.ts` — сервер и демо-режим, `week.ts` — даты недель. Тесты — `tests/canteen.browser.mjs`. | `CanteenView` |
| `src/features/survey/` | СОП: `SurveysView`, `SurveyDialog`, `SurveyResultsPage`; `api.ts` и `demoApi.ts`, `defaultQuestions.ts` — базовый набор вопросов. | `SurveysView` |
| `src/features/dashboard/` | Дашборд: `StatisticsSection`, `charts.tsx`, `statistics.ts` (фильтр, ось), `statisticsApi.ts`; `DashboardView` — сводка сейчас и демо. | `DashboardView` |
| `src/pages/RequestsView.tsx` | Служба заявок (Helpdesk): фильтр по умолчанию «Открытые» (`src/features/requests/filter.ts`), канбан/реестр тикетов, смена статусов и добавление заметок; у закрытых заявок статус не меняется, отказ сервера показывается в тосте. | `RequestsView` |
| `src/pages/RatingsView.tsx` | Модерация рейтингов учителей; автора отзыва API отдаёт только `SUPERADMIN` (BE-57). | `RatingsView` |
| `src/features/ratings/summary.ts` | Средняя и число опубликованных оценок по учителям, склонение «по N оценкам». | `summarizeTeachers`, `ratingsCountLabel` |
| `src/features/announcements/` | Объявления панели: `AnnouncementsView.tsx` (создание, правка, удаление), `AudienceFields.tsx` и `audience.ts` (аудитория и срок, BE-275), `useAnnouncements.ts`, `api.ts`. | `AnnouncementsView`, `AudienceFields` |
| `src/components/StoryLikesDialog.tsx` | Окно «Кто поставил лайк»: загрузка, повтор после ошибки, пустой список (BE-265). | `StoryLikesDialog` |
| `src/pages/StoriesView.tsx` | Полный CRUD историй гимназии: создание с пресетами картинок, ссылками, музыкой, редактирование, удаление. | `StoriesView` |
| `src/features/quotes/QuotesView.tsx` | Раздел «Мысль дня»; окно — `QuoteDialog.tsx`, данные — `useQuotes.ts` (BE-270). | `QuotesView` |
| `src/pages/HousesView.tsx` | Управление Лигой Домов: турнирная таблица 4 Домов, начисление баллов по категориям, лог транзакций. | `HousesView` |
| `src/pages/BoardingView.tsx` | Пансион гимназии: вечерняя перекличка чек-инов и согласование увольнительных записок на выезд. | `BoardingView` |

---

## 4. Документация проекта (docs/)

Корень каталога: [docs/](../docs)

| Файл | Описание и назначение документа |
| :--- | :--- |
| `README.md` | Центральный портал документации, инструкции сборки, деплоя и общая карта репозитория. |
| `features.md` | Матрица функциональности: текущее состояние (100% Ready), backlog, матрицы MoSCoW и RICE, релизный Roadmap. |
| `architecture.md` | Системный дизайн, C4-диаграммы, диаграммы последовательностей, правила зависимостей Clean Architecture, 13 Bounded Contexts. |
| `frontend.md` | Полное описание архитектуры Flutter и Web Admin: экраны, Riverpod-провайдеры, React-представления, дизайн-код. |
| `database.md` | Спецификация PostgreSQL: 33 таблицы, типы, индексы, мягкое удаление, OCC, реестр 66 миграций. |
| `api_and_interfaces.md` | Полная спецификация REST API (14 модулей, включая `/api/admin`, `/api/grades`, `/api/houses`, `/api/boarding`), контракты DTO, обработка edge cases. |
| `file_catalog.md` | Настоящий пофайловый каталог всех исходных модулей и их ролей. |
| `development_plan.md` | План дальнейшего развития: состояние, P0-блокеры, потребности гимназии, сравнение с аналогами, порядок работ. |
| `campus_indoor.md` | Планы этажей и маршруты: формат пакета, проверки, БД, API, команды импорта, список данных от гимназии. |
| `verification_c1_c2.md` | Чеклист проверки C1 и C2 (ACC-01): автотесты, миграция 030, ручной сценарий, карта файлов по фичам. |
| `llm_context.xml` | Высокоплотный XML-манифест для сессий больших языковых моделей (LLM). |
| `NEXT_STEPS.md` | Новые пожелания владельца обычным текстом. |
| `backlog.md` | Открытые задачи и решения владельца. |
| `backlog_archive.md` | Сделанные задачи; искать по номеру. |
| `release_checklist.md` | Что проверить и настроить при выкладке. |
| `ui_routes.md` | Маршруты пользователей, связки «панель ↔ приложение» и находки проверки в браузере. |
| `../e2e/` | Сценарии Playwright: `tests/links.spec.mjs` (связки), `tests/map.spec.mjs` (карта и планы), `tests/screens.spec.mjs` (обход экранов), `app-server.mjs` (раздаёт приложение и пересылает API). |
| `DEPLOYMENT_GUIDE.md` | Руководство по серверному развертыванию на VPS `152.234.214.123` через Docker Compose. |

## Добавлено 2026-12-30 (FL-74…FL-78, BE-304…BE-307)

| Файл | Назначение |
| --- | --- |
| `backend/src/application/boarding/GetMyLeaveRequestsUseCase.ts` | Заявки ученика на выезд со статусами |
| `backend/src/application/survey/ManageSurveyQuestionsUseCase.ts` | Пул вопросов для опросов |
| `backend/src/application/user/visibleName.ts` | Кому видно отчество |
| `admin-web/src/features/survey/QuestionPoolDialog.tsx` | Окно пула вопросов |
| `admin-web/src/features/survey/SurveyDetails.tsx` | По кому, по какому предмету и кому виден опрос |
| `admin-web/src/features/survey/TeacherPicker.tsx`, `teacherSearch.ts` | Выбор преподавателя по первым буквам |
| `admin-web/src/features/users/names.ts` | Сборка ФИО |
| `flutter/lib/screens/main/boarding/my_leave_requests.dart` | Блок «Мои заявки» в пансионе |
| `flutter/lib/screens/main/profile/` | Части профиля: сводка дедлайнов, личные данные, видимость контактов, шторка уведомлений |
| `flutter/lib/widgets/suggestion_list.dart`, `teacher_picker.dart` | Подсказки под полем ввода и выбор учителя |
