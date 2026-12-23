# Проверка задач C1 и C2 (ACC-01) перед деплоем

> 2026-12-05. Как убедиться, что работают права администраторов (C1) и корпоративные учётки с временными паролями (C2 / ACC-01), и какие файлы отвечают за каждую фичу. Контракты API и коды ошибок — в [api_and_interfaces.md](api_and_interfaces.md), колонки — в [database.md](database.md), дальнейший план — в [development_plan.md](development_plan.md).

## 1. Автотесты (база не нужна)

```bash
# Backend
cd backend
npx tsc --noEmit -p tsconfig.test.json          # без ошибок
npm test                                        # 522/522 на 2026-12-05
npx jest tests/api/accountLifecycle tests/api/accountLifecycleHardening tests/unit/PasswordLifecycle tests/unit/PostgresUserRepositoryWrites tests/api/adminUserEscalation

# Admin-web
cd ../admin-web && npm run lint && npm run build

# Flutter
cd ../flutter && flutter analyze && flutter test
flutter test test/forced_password_change_test.dart test/password_change_session_test.dart
```

## 2. Миграция 030 на реальной базе

На 2026-12-05 миграция на живом Postgres не прогонялась.

```bash
cd backend
docker compose -f docker-compose.dev.yml up -d db
# в .env: DB_USER=primakov, DB_PASSWORD=primakov, DB_NAME=primakovapp
npm run dev                                     # в логе — применение 030_AddPasswordLifecycleToUsers.sql
docker compose -f docker-compose.dev.yml exec db psql -U primakov -d primakovapp -c "\d users"
```

Ожидается:

- появились `must_change_password` (по умолчанию `false`), `password_changed_at` и `temp_password_expires_at`;
- у существующих и сид-учёток `must_change_password = false`: миграция никого не заставляет менять пароль, обязательная смена включается сбросом пароля в админке;
- повторный старт сервера не применяет миграцию второй раз.

## 3. Ручной сценарий

Запросы идут к `http://localhost:3000/api`; то же проходится в admin-web (`localhost:5173`) и в APK.

| # | Действие | Ожидаемый результат |
| --- | --- | --- |
| 1 | Вход `admin@primakov.school`, затем `POST /admin/users` с `{email, firstName, lastName, role:"STUDENT"}` | В ответе есть `temporaryPassword` (12 символов) и `temporaryPasswordExpiresAt` (+7 дней). Admin-web показывает пароль один раз |
| 2 | `POST /auth/login` новой учёткой с временным паролем | `mustChangePassword: true` |
| 3 | С этим токеном любой другой запрос | `403 PASSWORD_CHANGE_REQUIRED`; при этом `GET /users/me` отвечает 200 |
| 4 | `PUT /users/me/password` со слабым паролем (`abc123`) | 400: меньше 10 символов, нет заглавной буквы |
| 5 | Тот же запрос с паролем `Primakov2026x` | 200 и новый `token`; старый токен отвечает `401 SESSION_REVOKED` |
| 6 | `POST /admin/users/:id/reset-password` | Новый временный пароль, старые токены пользователя отвечают 401, в аудите `RESET_USER_PASSWORD` |
| 7 | `PATCH /admin/users/:id/status` с `{"isActive":false}` | Токен пользователя отвечает 401, вход отвечает `ACCOUNT_DISABLED` |
| 8 | В psql: `UPDATE users SET role='TEACHER' WHERE email='…'` | Старый токен отвечает `401 SESSION_REVOKED` |
| 9 | В psql: `UPDATE users SET temp_password_expires_at = now() - interval '1 min' WHERE email='…'` | И вход, и уже выданный токен отвечают `TEMPORARY_PASSWORD_EXPIRED` |
| 10 | Импорт CSV: одна битая строка, один повтор email, в имени `=HYPERLINK(...)` | Хорошие строки созданы, плохие попали в `errors[]`, в скачанном CSV с паролями формула экранирована |
| 11 | Обычный ADMIN (не SUPERADMIN) создаёт или повышает кого-то до ADMIN, блокирует или удаляет администратора | 403 (C1) |
| 12 | Вход с несуществующим email и вход с неверным паролем | Одинаковые ответы `INVALID_CREDENTIALS`, сопоставимое время ответа |
| 13 | APK: вход с временным паролем, закрыть приложение без смены пароля | После перезапуска снова экран обязательной смены пароля |
| 14 | Любая внутренняя ошибка сервера | 500 без stack trace и SQL (C1) |

## 4. Где что лежит

**Сессия и токены:**
- `backend/src/presentation/middleware/sessionGuardMiddleware.ts` — проверки по порядку: удалена или заблокирована → роль в токене ≠ роль учётки → версия пароля `pv` → срок временного пароля → обязательная смена.
- `backend/src/presentation/middleware/bearerToken.ts` — единый разбор `Authorization`.
- `backend/src/domain/services/AuthService.ts` — вход, `issueAuthToken` (`pv`, `role`), фиктивный хеш для неизвестных email.
- `backend/src/main.ts` — `sessionGuard` на `/api` до роутов, `trust proxy`.

**Жизненный цикл пароля:**
- `backend/src/domain/entities/User.ts` — `issueTemporaryPassword`, `changePassword`, `passwordVersion`, `isTemporaryPasswordExpired`.
- `backend/src/application/admin/temporaryCredentials.ts`, `backend/src/shared/utils/temporaryPassword.ts` — генерация и срок 7 дней.
- `backend/src/application/user/ChangePasswordUseCase.ts`, `backend/src/application/admin/AdminResetPasswordUseCase.ts`.

**Политика паролей.** Правила продублированы в трёх местах, меняются вместе:
- `backend/src/domain/validation/passwordPolicy.ts`;
- `flutter/lib/utils/password_policy.dart`;
- `admin-web/src/components/ForcedPasswordChange.tsx` (массив `RULES`).

**Администрирование учёток:**
- `backend/src/presentation/routes/adminRoutes.ts` — роуты `/users`.
- `backend/src/domain/validation/adminUserSchemas.ts` — допустимые поля, лимит импорта 200 строк.
- `backend/src/application/admin/AdminCreateUserUseCase.ts`, `AdminBatchImportUsersUseCase.ts`, `AdminUpdateUserUseCase.ts`, проверка `canManageAccount` (C1).
- `backend/src/presentation/middleware/auditMiddleware.ts` — что попадает в аудит.

**База данных:**
- `backend/src/infrastructure/database/migrations/030_AddPasswordLifecycleToUsers.sql`.
- `backend/src/infrastructure/database/postgres/PostgresUserRepository.ts` — `save` не пишет пароль, статус и роль: пароль — `updatePassword`, статус и роль — `setActive` и `update` (BE-139).

**Клиенты:**
- Admin-web: `src/App.tsx` (когда показать обязательную смену), `src/components/TemporaryPasswordModal.tsx`, `src/components/ForcedPasswordChange.tsx`, `UsersView.tsx` (сброс пароля), `src/api/client.ts`.
- Flutter: `lib/providers/auth_provider.dart` (флаг в SharedPreferences), `lib/config/api_config.dart` (401 и 403), `lib/screens/main/change_password_screen.dart`, `lib/main.dart` (не пускает дальше до смены пароля).

**Тесты, фиксирующие поведение:**
- `backend/tests/api/accountLifecycle.test.ts`, `accountLifecycleHardening.test.ts`, `adminUserEscalation.test.ts`;
- `backend/tests/unit/PasswordLifecycle.test.ts`, `PostgresUserRepositoryWrites.test.ts`;
- `flutter/test/forced_password_change_test.dart`, `password_change_session_test.dart`.

## 5. Не проверено и риски деплоя

- Миграция 030 на живом Postgres (раздел 2).
- Бэкенд и новый APK выкатываются вместе: в старом APK нет экрана обязательной смены пароля, пользователь с временным паролем увидит только свой профиль.
- `npm audit` в backend не исправлен — задача C4.
