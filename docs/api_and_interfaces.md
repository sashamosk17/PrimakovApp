# Спецификация API и интерфейсов PrimakovApp

В данном документе приведена исчерпывающая спецификация контрактов взаимодействия между мобильным клиентом Flutter и REST API сервером, а также описание ключевых доменных интерфейсов ядра.

---

## 1. Общие конвенции API

### 1.1. Базовые URL и протоколы
- **Production Server**: `http://152.234.214.123:3000/api`
- **Local Dev Server**: `http://localhost:3000/api`
- **Протокол**: HTTP/1.1 (JSON over HTTP), кодировка `UTF-8`.
- **Заголовки по умолчанию**:
  - `Content-Type: application/json`
  - `Accept: application/json`
  - `Authorization: Bearer <JWT_TOKEN>` (для всех защищенных маршрутов)

### 1.2. Стандартный формат ответов (Envelope)

#### Успешный ответ (HTTP 200 / 201)
```json
{
  "status": "success",
  "data": {
    /* Полезная нагрузка */
  }
}
```

#### Ответ с ошибкой (HTTP 4xx / 5xx)
```json
{
  "status": "error",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные входные данные",
    "details": [
      {
        "field": "email",
        "message": "Неверный формат адреса электронной почты"
      }
    ]
  }
}
```

---

## 2. Спецификация эндпоинтов REST API

### 2.1. Модуль аутентификации (`/api/auth`)
Реализация: [authRoutes.ts](../backend/src/presentation/routes/authRoutes.ts) | [AuthController.ts](../backend/src/presentation/controllers/AuthController.ts)

| Метод | Путь | Auth | Ограничение (Rate Limit) | Назначение |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/auth/login` | Нет | неудачных: 60 / 5 мин на IP, для учёток, в которые с этого адреса уже входили, — отдельно 300 / 5 мин (BE-245); неудачи — не больше чем в 100 разных таких учёток / 5 мин с одного IP, остальные считаются обычными, по лимиту 60 (BE-248); всех входов — 100 / мин на пару email + IP и 3000 / мин на IP (BE-248); неудачных на email — 10 / 15 мин с одного IP и 50 / 15 мин со всех (BE-138), общий порог не действует на адреса, с которых в учётку входили за последние 30 дней (BE-202); ответы 5xx не считаются (BE-201) | Аутентификация пользователя по email и паролю. При верном пароле: заблокированная учётка → `401` `ACCOUNT_DISABLED`, истёкший временный пароль → `401` `TEMPORARY_PASSWORD_EXPIRED`. В ответе `user.mustChangePassword` — нужна ли обязательная смена пароля (ACC-01) |
| `POST` | `/api/auth/register` | Нет | только общий: 300 / мин на IP | Самостоятельная регистрация закрыта: всегда `403` с `error.code: "REGISTRATION_DISABLED"` (аккаунты выдаёт школа; эндпоинт оставлен для старых версий приложения) **Клиенты маршрут не вызывают** (BE-175). |

#### `POST /api/auth/login`
- **Запрос Body**:
  ```json
  {
    "email": "student@primakov.school",
    "password": "SecurePassword123!"
  }
  ```
- **Успешный ответ (HTTP 200)**:
  ```json
  {
    "status": "success",
    "data": {
      "user": {
        "id": "c4b18c64-42b7-4c07-b352-7f7229a4e99a",
        "email": "student@primakov.school",
        "firstName": "Александр",
        "lastName": "Морозов",
        "role": "STUDENT",
        "isActive": true,
        "vkId": null,
        "mustChangePassword": false
      },
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    }
  }
  ```
- **Ошибки**: `400 Bad Request` (ошибка валидации Zod, в том числе неверный формат email), `401 Unauthorized` с `error.code`: `INVALID_CREDENTIALS` (неверный логин/пароль), `ACCOUNT_DISABLED`, `TEMPORARY_PASSWORD_EXPIRED`; `429 Too Many Requests`; `500` `INTERNAL_ERROR` — сбой БД, без текста ошибки (BE-201). Если во время входа сменились пароль, роль или статус учётки, вход проверяется заново по новым данным (BE-257).
- **Токен** (JWT, 7 дней, подпись HS256 — другие алгоритмы отклоняются) содержит `userId`, `email`, `role`, `permissions`, `pv` — версию пароля (время последней смены/сброса в мс) и `jti` — id сессии (BE-164). Токен с устаревшей версией или закрытой сессией отклоняется. Сессия записывается до выдачи токена: не записалась — `500`, токена нет.

#### Публичные маршруты (BE-34)
Без токена доступны только `GET /health`, `GET /api/health`, `GET /api/version`, `POST /api/auth/login` (и `POST /api/auth/register`, который всегда отвечает `403 REGISTRATION_DISABLED`). Все остальные маршруты `/api/*` требуют JWT: без токена или с невалидным токеном → `401` (объявления — BE-32, список учителей — BE-33, столовая, аудитории и сторис — BE-34).

#### `GET /health`, `GET /api/health`
Публичные, без токена, без обёртки `success/data`.
- **HTTP 200**: `{ "status": "ok", "uptime", "database": "connected", "timestamp", "version" }`.
- **HTTP 503** — БД недоступна: `{ "status": "degraded", "database": "disconnected", "timestamp" }`. Причина — только в серверном логе (BE-168).

#### Неизвестный маршрут `/api/*` (BE-168)
`404` `{ "status": "error", "error": { "code": "NOT_FOUND", "message": "API route not found" } }` — и без токена. Отозванную сессию раньше отклоняет `sessionGuard` (`401`); внутри модулей, где авторизация стоит на весь роутер, без токена ответ — `401`.

#### `GET /api/version` (BE-40)
Публичный, без токена, смонтирован до `sessionGuard`: клиент проверяет совместимость до входа.
- **Ответ (HTTP 200)** — без обёртки `success/data`:
  ```json
  { "version": "0.2.0", "minAppVersion": "0.0.0" }
  ```
- `version` — версия сервера из `backend/package.json` (её же отдаёт `/api/health`); `minAppVersion` — минимальная поддерживаемая версия мобильного приложения из `MIN_APP_VERSION` (формат `X.Y.Z`, по умолчанию `0.0.0` — ограничения нет; другой формат не даёт серверу стартовать). Приложение с версией ниже `minAppVersion` должно попросить обновиться (клиентская часть ещё не сделана).

#### Проверка сессии (`sessionGuard`, ACC-01)
Middleware смонтирован на `/api` до всех роутов (кроме `/api/auth/*`, `/api/health` и `/api/version`). Для запросов с валидным `Authorization: Bearer <token>` он загружает учётку и:
- `401` `SESSION_REVOKED` — учётка удалена или заблокирована, роль в токене не совпадает с текущей ролью учётки (например, после понижения администратора), пароль сменён/сброшен после выдачи токена (`pv` не совпадает), либо сессия из `jti` отозвана, истекла, не найдена или принадлежит другому пользователю (BE-164). Токены без `jti`, выданные до BE-164, действуют до истечения;
- `401` `TEMPORARY_PASSWORD_EXPIRED` — срок временного пароля истёк (в том числе уже после входа);
- `500` — учётку не удалось загрузить из БД (запрос не пропускается без проверки);
- `403` `PASSWORD_CHANGE_REQUIRED` — учётка с временным паролем: до смены доступны только `GET /api/users/me` и `PUT /api/users/me/password`.

Учётка и сессия читаются одним запросом. `last_active` обновляется не чаще раза в 5 минут, ответ этого не ждёт. Смена и сброс пароля, смена роли, блокировка и удаление учётки закрывают все её сессии в той же транзакции. Отдельного маршрута выхода нет: выход на сервере — отзыв текущей сессии.

Заголовок `Authorization` разбирается одинаково в `sessionGuard` и `authMiddleware`: принимается только схема `Bearer` (регистр не важен).

---

### 2.2. Модуль пользователей, профиля и каталога (`/api/users`)
Реализация: [userRoutes.ts](../backend/src/presentation/routes/userRoutes.ts) | [UserController.ts](../backend/src/presentation/controllers/UserController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/users/teachers` | Да | Список преподавателей для рейтинга: `[{ id, firstName, lastName, middleName, fullName }]`, `fullName` — «Фамилия Имя Отчество», `middleName` — `null`, если отчества нет (любая вошедшая роль; без токена — `401`) |
| `GET` | `/api/users/directory` | Да | Сквозной поиск учащихся и учителей (параметры: `query`, `role`, `groupName`, `page` ≥ 1, `limit` 1..100, по умолчанию 50). `vkId`, `birthDate` и `isBirthdayToday` отдаются только самому пользователю и `ADMIN`/`SUPERADMIN`; `phone` и `telegram` — ещё и остальным вошедшим, если владелец их открыл (BE-307). Вместо фото — `hasAvatar` (BE-254) |
| `GET` | `/api/users/:id/avatar` | Да | Фото профиля файлом (`image/png`, `jpeg`, `webp`, `gif`) для списков (BE-254). `Cache-Control: private, max-age=300`, `ETag` → `304`. Нет фото или учётки, учётка заблокирована (кроме `ADMIN`/`SUPERADMIN`) → `404`; `:id` не UUID → `400`. Запрашивать только при `hasAvatar: true`: запросы входят в общий лимит 100 в минуту |
| `GET` | `/api/users/:id/profile` | Да | Получение детального профиля пользователя (возраст, расписание дня; ДР, `isBirthdayToday` и `vkId` — только для себя и `ADMIN`/`SUPERADMIN`; `phone` и `telegram` — ещё и остальным, если владелец их открыл (BE-307); профиль деактивированного пользователя для остальных — `404`; `todayLessons` — уроки за `?date=YYYY-MM-DD`, без параметра — за сегодня по Москве; у учителя — только его уроки (по `lessons.teacher_id`) во всех классах по времени начала (BE-167), у ученика — только ему самому, учителям и администрации, остальным — пустой список) |
| `GET` | `/api/users/me` | Да | Получение профиля текущего пользователя |
| `PUT` | `/api/users/me` | Да | Редактирование личных данных (имя, фамилия, ДР, телефон, telegram) и видимости контактов (`showPhone`, `showTelegram`) |
| `PUT` | `/api/users/me/password` | Да | Смена пароля текущего пользователя. Закрывает все сессии, в ответе `token` — токен новой сессии; клиент должен заменить им прежний |
| `GET` / `PUT` | `/api/users/me/notifications` | Да | Настройки уведомлений текущего пользователя; хранятся в БД, их же проверяет воркер дедлайнов (BE-166) |
| `GET` | `/api/users/me/sessions` | Да | Свои активные сессии, от недавно активных: `id`, `userId`, `device`, `platform`, `lastActiveAt`, `createdAt`, `isCurrent`. `ipAddress` и `location` всегда `""`: не хранятся, поля оставлены для приложения. У токена без `jti` текущая не помечается (BE-164) |
| `DELETE` | `/api/users/me/sessions/:sessionId` | Да | Отзыв своей сессии, её токен сразу получает `401`. Текущую тоже можно отозвать — это выход. Чужая, несуществующая и уже закрытая — одинаковый `404` (BE-164). Активных сессий не больше 20: вход сверх предела закрывает самую давнюю |
| `GET` | `/api/users/me/stats` | Да | Показатели текущего пользователя: `gpa` — среднее средних баллов по предметам за все периоды (до сотых), `completedDeadlines`, `pendingDeadlines`. Чего посчитать нечем — `null`: `gpa` без оценок, `attendanceRate` и `totalLessons` всегда (учёта нет). Сбой хранилища — `500` (BE-165) |

**Отчество (BE-304).** `middleName` — добавочное поле: старые APK читают `firstName` и `lastName`. Отчество учителя и сотрудника видят все; ученика — только он сам и `ADMIN`/`SUPERADMIN`, поэтому и поиск по отчеству находит только взрослых. Строка `teacherName` в расписании, уроках, назначениях, опросах и статистике — «Фамилия Имя Отчество».

#### `GET /api/users/directory`
- **Query параметры**: `query` (поиск по имени/фамилии/email), `role` (`STUDENT`, `TEACHER`, `STAFF`, `ADMIN`, `SUPERADMIN`; другое значение → `400 VALIDATION_ERROR`, BE-125), `groupName` (`10-А`, `11-Б`), `page` (минимум 1), `limit` (приводится к диапазону 1..100, по умолчанию 50).
- **Видимость**: в примере ниже показан ответ для самого пользователя или администратора; остальным `birthDate` и `vkId` не возвращаются никогда, `phone` и `telegram` — только при включённых `showPhone` и `showTelegram` владельца (BE-307). Сами переключатели приходят лишь в `/users/me`.
- **Успешный ответ (HTTP 200)**:
  ```json
  {
    "status": "success",
    "data": [
      {
        "id": "c4b18c64-42b7-4c07-b352-7f7229a4e99a",
        "email": "ivan.petrov@primakov.school",
        "firstName": "Иван",
        "lastName": "Петров",
        "role": "STUDENT",
        "groupName": "10-А",
        "birthDate": "2010-04-12",
        "phone": "+7 (999) 123-45-67",
        "telegram": "@ivan.petrov",
        "isBirthdayThisWeek": false
      }
    ]
  }
  ```

#### `GET /api/users/:id/profile`
Уроки ученика на день ищутся по классу ровно как в профиле (`10-А`), затем без дефиса (`10А`), затем по id ученика (BE-214). В `todayLessons` `substitutionComment` (комментарий к замене) получают только `TEACHER`, `ADMIN` и `SUPERADMIN`; у `STUDENT` и `STAFF` поля в ответе нет (BE-213). `hasHomework` и `homeworkDescription` не получает только `STAFF`: этих полей в ответе нет (BE-96).

- **Успешный ответ (HTTP 200)**:
  ```json
  {
    "status": "success",
    "data": {
      "user": {
        "id": "c4b18c64-42b7-4c07-b352-7f7229a4e99a",
        "email": "ivan.petrov@primakov.school",
        "firstName": "Иван",
        "lastName": "Петров",
        "role": "STUDENT",
        "groupName": "10-А",
        "birthDate": "2010-04-12",
        "phone": "+7 (999) 123-45-67",
        "telegram": "@ivan.petrov",
        "isActive": true
      },
      "age": 16,
      "isBirthdayToday": false,
      "isBirthdayThisWeek": false,
      "todaySchedule": {
        "date": "2026-11-02",
        "lessons": [
          {
            "id": "1",
            "subject": "Алгебра и начала анализа",
            "room": "305",
            "floor": 3,
            "startTime": "09:00",
            "endTime": "09:45",
            "teacherName": "Соколова Е.М.",
            "hasHomework": true
          }
        ]
      }
    }
  }
  ```

#### `PUT /api/users/me`
- **Запрос Body**:
  ```json
  {
    "firstName": "Иван",
    "lastName": "Петров",
    "birthDate": "2010-04-12",
    "phone": "+7 (999) 123-45-67",
    "telegram": "@ivan.petrov"
  }
  ```
- **Успешный ответ (HTTP 200)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "c4b18c64-42b7-4c07-b352-7f7229a4e99a",
      "email": "ivan.petrov@primakov.school",
      "firstName": "Иван",
      "lastName": "Петров",
      "role": "STUDENT",
      "groupName": "10-А",
      "birthDate": "2010-04-12",
      "phone": "+7 (999) 123-45-67",
      "telegram": "@ivan.petrov"
    }
  }
  ```
- **Валидация** (`updateProfileSchema`, `backend/src/domain/validation/userSchemas.ts`, BE-28, `.strict()`): все поля необязательны, но нужно хотя бы одно (проверка в `UpdateProfileUseCase` → `400`). `firstName`, `lastName` — непустые строки до 50 символов; `birthDate` — существующая дата `YYYY-MM-DD` не раньше 1900 года; `phone` — до 50 символов: цифры, пробелы, `().-` и `+` в начале, от 7 до 15 цифр; `telegram` — до 100 символов: ник с `@` или без, латиница, цифры, `_`, `.`, `-`, `+` (первый символ — буква, цифра или `_`), ссылки → `400`; `""` или `null` очищает `birthDate`, `phone`, `telegram` (BE-87); `avatarUrl` — строка до 200 000 символов (помещается в лимит тела 1 МБ, BE-85): только картинка в base64 — `data:image/png|jpeg|webp|gif;base64,…`; ссылки `http(s)`, SVG и неверный base64 → `400` (BE-184); содержимое должно соответствовать типу, стороны — от 1 до 4096 пикселей по заголовку файла (BE-255), через `/api/admin/users*` фото не задаётся; `null` или `""` удаляет фото; `twoFactorEnabled` — boolean; `showPhone`, `showTelegram` — boolean, по умолчанию `false`, поле не передано — выбор не меняется (BE-307); администратор задать их не может (`/api/admin/users/:id` → `400`). Любые другие поля (`role`, `email`, `id`, `status`, `house`, `isBoarding`, `roomNumber`, …) → `400 VALIDATION_ERROR`, профиль не меняется: их задаёт администратор через `/api/admin/users/:id`. Записываются только переданные поля: параллельная смена email или класса администратором не откатывается (BE-139).
- **`PUT /api/users/me/notifications`** (`updateNotificationSettingsSchema`, `.strict()`): необязательные boolean `pushEnabled`, `deadlineNotifications`, `scheduleNotifications`, `announcementNotifications`; другие поля (например, `userId`) и не-boolean значения → `400 VALIDATION_ERROR`. Меняются только переданные поля, одним запросом: параллельные `PUT` с разными полями не теряют изменения (BE-210). Пользователь берётся только из токена. Тесты — `backend/tests/api/userValidation.test.ts`.

#### `PUT /api/users/me/password`
- **Запрос Body**:
  ```json
  {
    "currentPassword": "TempPass2026",
    "newPassword": "NewStrongPassword456"
  }
  ```
- **Политика пароля** (`passwordPolicy.ts`): не короче 10 символов и не длиннее 72 байт UTF-8 (предел bcrypt), заглавная и строчная латинские буквы, цифра; новый пароль должен отличаться от текущего. Rate limit — 10 неудачных попыток / 15 мин на пользователя; ошибка политики (`VALIDATION_ERROR`) попыткой не считается (BE-138), ответы 5xx — тоже (BE-201).
- **Успешный ответ (HTTP 200)**: `{ "status": "success", "data": { "message": "Password changed successfully", "token": "<новый JWT>" } }`. Все прежние токены пользователя (на других устройствах) отзываются — клиент обязан сохранить новый токен. Снимает флаг `mustChangePassword`.
- **Ошибки**: `400 Bad Request` (`VALIDATION_ERROR` с `details` — нарушение политики; неверный текущий пароль; совпадает с текущим).

---

### 2.3. Модуль расписания (`/api/schedule`)
Реализация: [scheduleRoutes.ts](../backend/src/presentation/routes/scheduleRoutes.ts) | [ScheduleController.ts](../backend/src/presentation/controllers/ScheduleController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/schedule/user/:userId/:date` | Да | Персональное расписание на дату: своё — любому; `TEACHER`/`STAFF`/`ADMIN`/`SUPERADMIN` — любого (STAFF — только чтение, BE-24e); `STUDENT` — расписание учителей, но не других учеников (`403`, в том числе для неизвестного id) |
| `GET` | `/api/schedule/:groupId` | Да, `TEACHER`/`STAFF`/`ADMIN`/`SUPERADMIN` | Расписание по ключу группы. Ученикам закрыто (`403`): в схеме `schedules` нет строк «класса», поиск по классу вернул бы персональное расписание другого ученика. Расписание класса для учеников — после приведения схемы БД (задача E) **Клиенты маршрут не вызывают** (BE-175). |
| `GET` | `/api/schedule/:groupId/:date` | Да, `TEACHER`/`STAFF`/`ADMIN`/`SUPERADMIN` | То же на конкретную дату (YYYY-MM-DD) **Клиенты маршрут не вызывают** (BE-175). |

В уроках всех трёх маршрутов `substitutionComment` (комментарий к замене) получают только `TEACHER`, `ADMIN` и `SUPERADMIN`; у `STUDENT` и `STAFF` поля в ответе нет (BE-213). `hasHomework` и `homeworkDescription` не получает только `STAFF`: этих полей в ответе нет (BE-96).

#### Пример ответа `GET /api/schedule/user/:userId/2026-05-12` (HTTP 200)
```json
{
  "status": "success",
  "data": {
    "id": "f8a0e8c4-9541-4822-b062-7ec0ffb65403",
    "groupId": "10A",
    "date": "2026-05-12",
    "lessons": [
      {
        "id": "1e5db5c3-8eb1-4d3f-b883-294b4e1837b2",
        "subject": "Математический анализ",
        "teacherId": "d820f4b1-8b83-4929-a1b7-a3cfcf5c09e3",
        "teacherName": "Иванов Иван Иванович",
        "startTime": "08:30",
        "endTime": "09:15",
        "room": "304",
        "floor": 3,
        "hasHomework": true,
        "homeworkDescription": "Параграф 14, задачи 14.1-14.8 в тетради"
      }
    ]
  }
}
```

Урок без учителя (учётка окончательно удалена): `teacherId` — пустая строка (не `null`: установленные APK читают поле как обязательную строку), `teacherName` отсутствует. Добавление урока и замена с несуществующим `teacherId` не сохраняются (внешний ключ, `038`).

---

### 2.4. Модуль дедлайнов (`/api/deadlines`)
Реализация: [deadlineRoutes.ts](../backend/src/presentation/routes/deadlineRoutes.ts) | [DeadlineController.ts](../backend/src/presentation/controllers/DeadlineController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/deadlines` | Да | Список дедлайнов текущего пользователя (идентификатор берётся из JWT, `userId` в query/body игнорируется; сбой БД — `500`) |
| `POST` | `/api/deadlines` | Да | Создание нового дедлайна пользователем (сбой БД — `500`) |
| `PATCH` | `/api/deadlines/:deadlineId/complete`| Да | Статус выполнения своего дедлайна. Тело `{"status": "COMPLETED" \| "PENDING"}` задаёт целевой статус, повтор ничего не меняет; без тела статус переключается — только для старых APK (BE-151). Чужой дедлайн — `404`, не-UUID `deadlineId`, другое значение или лишнее поле — `400 VALIDATION_ERROR`, сбой БД — `500` |
| `POST` | `/api/deadlines/check-alerts` | Да (Admin/SuperAdmin) | Ручной запуск проверки уведомлений о дедлайнах. Тело пустое, время — часы сервера (`referenceTime` и другие поля — `400 VALIDATION_ERROR`); ответ — только `{checkedCount, sentCount}`; сбой БД — `500`. Параллельно с воркером напоминание уходит один раз (BE-152) |

Дедлайны из ДЗ уроков (BE-153) приходят в том же списке и формате: `title` — «Предмет: Домашнее задание», `description` — текст ДЗ. Ученик отмечает их выполненными как свои; выполненный дедлайн синхронизация не меняет.

#### `POST /api/deadlines`
- **Запрос Body**:
  ```json
  {
    "title": "Эссе по обществознанию",
    "description": "Тема: Институты гражданского общества в XXI веке",
    "subject": "Обществознание",
    "dueDate": "2026-05-18T18:00:00.000Z"
  }
  ```
  Обязателен только `title`: 1–200 символов, пробелы по краям обрезаются. Без `description` сохраняется и возвращается пустая строка.
  Без `dueDate` или с `null` дедлайн создаётся без срока (BE-302): в ответах `dueDate: null`, в списке он последний, напоминаний по нему нет.
  `dueDate` — ISO 8601: `YYYY-MM-DD` или дата со временем. Строка без смещения читается как московское время (дата без времени — 00:00 МСК), в ответе — всегда UTC. Другой формат, несуществующая дата, час больше 23 (в том числе `24:00`, BE-207), срок раньше года назад или позже пяти лет вперёд — `400 VALIDATION_ERROR` (BE-150).
- **Успешный ответ (HTTP 201)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "4e7151e2-b5e1-4c28-9443-4ef1f21dbfc1",
      "title": "Эссе по обществознанию",
      "description": "Тема: Институты гражданского общества в XXI веке",
      "subject": "Обществознание",
      "dueDate": "2026-05-18T18:00:00.000Z",
      "status": "PENDING",
      "createdAt": "2026-05-10T10:00:00.000Z"
    }
  }
  ```

---

### 2.4б. Показатели учителя (`/api/statistics`, BE-297, BE-298)
| Метод | Эндпоинт | Роль | Описание |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/statistics/teaching?from=&to=&groupId=&subject=` | Teacher | `{ options: { groups, subjects }, rows: [{ groupId, subject, lessons, withHomework }] }` — только уроки учителя из токена по сегодняшний день. Чужой класс в фильтре даёт пустой список, `teacherId` в запросе → `400` |
| `GET` | `/api/statistics/teaching/export?…&format=&lang=` | Teacher | Та же выборка: `xlsx` или `pdf` |

### 2.4a. Модуль СОП: оценка преподавания (`/api/surveys`, BE-295, BE-296, BE-305)

| Метод | Путь | Доступ | Описание |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/surveys/open` | Student | Идущие опросы: вопросы и `teachers[]` (`id`, `name`, `subjects`, `isCompleted`) — кто ведёт уроки в классе ученика по расписанию за 120 дней до начала опроса и до его конца, без замен. Опрос об одном преподавателе (BE-305): `subject` заполнен, в `teachers[]` он один с этим предметом. Опрос для выбранных классов остальным ученикам не отдаётся |
| `POST` | `/api/surveys/:id/forms` | Student | `{ teacherId, answers: [{ questionId, rating: 1…5 или null } или { questionId, comment }] }`; `null` — «затрудняюсь ответить». На каждый вопрос с оценкой нужен ответ → иначе `400 INVALID_ANSWERS`; чужой учитель или класс, которому опрос не показан, → `403 NOT_MY_TEACHER` (класс берётся из учётки); повтор → `409 SURVEY_ALREADY_SUBMITTED`; опрос не идёт → `409 SURVEY_NOT_OPEN` |
| `GET` | `/api/surveys/my-results` | Teacher | Свои результаты по опросам, которые администрация открыла; без скрытых комментариев; есть `teacherName` и `subject` опроса, списка классов нет: он сужал бы круг авторов |

Отправка анкеты не пишется в журнал аудита. СОП не заменяет рейтинг: рейтинг — отзыв в любое время, его видит только администрация, СОП — анонимный опрос с датами.

### 2.5. Модуль рейтингов преподавателей (`/api/ratings`)
Реализация: [ratingRoutes.ts](../backend/src/presentation/routes/ratingRoutes.ts) | [RatingController.ts](../backend/src/presentation/controllers/RatingController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/ratings` | Да (Admin, SuperAdmin) | Оценки и отзывы по учителю (`?teacherId=`); остальным ролям — 403 |
| `POST` | `/api/ratings` | Да (Student) | Отправка оценки (1-5) и анонимного (для всех, кроме `SUPERADMIN`) отзыва об учителе; остальным ролям — 403 |

#### `POST /api/ratings`
- **Запрос Body**:
  ```json
  {
    "teacherId": "d820f4b1-8b83-4929-a1b7-a3cfcf5c09e3",
    "rate": 5,
    "comment": "Превосходно объясняет сложный материал!"
  }
  ```
- **Валидация** (`rateTeacherSchema`, `backend/src/domain/validation/ratingSchemas.ts`, `.strict()`): `teacherId` — UUID; `rate` — целое 1–5 (как CHECK в `ratings.value`); `comment` — необязательная строка до 2000 символов. Лишние поля (`userId`, `status`, `id`, `ipHash` и любые другие) отклоняются. Ошибка → `400` с `error.code = "VALIDATION_ERROR"` и `error.details[].field`.
- **Учитель**: `teacherId` должен принадлежать неудалённой и незаблокированной учётке с ролью `TEACHER`, иначе `404` (`error.code = "NOT_FOUND"`); сбой проверки или сохранения — `500`. Роль отправителя проверяется до валидации тела.
- **Особенности**: Идентификатор ученика `studentId` сохраняется в БД для контроля повторного голосования, но **не выдается** в ответах `GET /api/ratings`; чтение рейтингов доступно только `ADMIN` / `SUPERADMIN`. Отзывы анонимны для всех, кроме `SUPERADMIN`: он видит автора в `/api/admin/ratings` (BE-57). Внутренне генерируется `ip_hash`.
- **Модерация**: `GET /api/ratings` отдаёт только отзывы в статусе `APPROVED`. Повторная оценка того же учителя обновляет текст и балл, но не меняет статус, заданный модератором; ответ `201` содержит `id` и `createdAt` первой оценки (BE-163).

---

### 2.6. Модуль Stories (`/api/stories`)
Реализация: [storyRoutes.ts](../backend/src/presentation/routes/storyRoutes.ts) | [StoryController.ts](../backend/src/presentation/controllers/StoryController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/stories` | Да | Получение активных историй гимназии (любая вошедшая роль; без токена — `401`, BE-34) |
| `POST` | `/api/stories/:storyId/view` | Да | Отметка истории как просмотренной владельцем токена (`userId` из тела игнорируется). Нет, удалена или истекла — `404`, просмотр не засчитывается (BE-161, BE-216) |
| `PUT`, `DELETE` | `/api/stories/:storyId/like` | Да | Поставить или снять свой лайк (BE-265); пользователь — из токена, тело не читается. Повтор — `200` без изменений. Ответ `{ "liked": true \| false }`. Нет, удалена или истекла — `404` |
| `GET` | `/api/stories/:storyId/likes` | Да (Admin/SuperAdmin) | Кто поставил лайк, новые первыми: `[{ userId, firstName, lastName, role, groupName?, likedAt }]`; без удалённых учёток. Остальным ролям — `403`, нет такой истории — `404` |
| `POST` | `/api/stories` | Да (Teacher/Admin/SuperAdmin) | Создание новой истории (тело — см. ниже, BE-159) |
| `POST` | `/api/stories/music` | Да (Teacher/Admin/SuperAdmin) | Загрузка музыки файлом (BE-268): тело — сам файл (`Content-Type: application/octet-stream` или `audio/*`), MP3 или M4A до 10 МБ, формат определяется по содержимому. Ответ `201 { "url": "<PUBLIC_BASE_URL>/media/stories/<uuid>.mp3" }` — это значение `musicUrl`. Ошибки: `400 UNSUPPORTED_AUDIO`, `413 PAYLOAD_TOO_LARGE`, `429` (20 за 10 минут), `503 UPLOAD_NOT_CONFIGURED` (не задан `PUBLIC_BASE_URL`), `507 STORAGE_FULL` (все файлы вместе — до 500 МБ) |
| `GET` | `/api/stories/import/template` | Да (Teacher/Admin/SuperAdmin) | Шаблон `.xlsx` для импорта (BE-279): первый лист — только шапка `Заголовок`, `Текст`, `Картинка (https)`, `Видео (https)`, `Музыка (https)`, `Ссылка (https)`, `Текст ссылки`, `Срок, дней`; второй — подсказки |
| `POST` | `/api/stories/import/preview` | Да (Teacher/Admin/SuperAdmin) | Разбор файла без записи: тело — сам `.xlsx` (`Content-Type: application/octet-stream`), до 1 МБ и 200 строк. Ответ `{ rows: [{ row, title, status: "new"\|"duplicate"\|"error", errors: [{ column, code }] }], summary }`, коды строк — `required`, `too_long`, `url`, `days` |
| `POST` | `/api/stories/import` | Да (Teacher/Admin/SuperAdmin) | Подтверждение: тот же файл. `201 { created, skipped }`. Повтор — заголовок и текст совпадают с действующей историей или строкой выше — пропускается. Ошибки: `400 IMPORT_INVALID_FILE`, `IMPORT_MISSING_COLUMNS`, `IMPORT_EMPTY`, `IMPORT_TOO_MANY_ROWS`, `IMPORT_HAS_ERRORS` (ничего не записано), `413 PAYLOAD_TOO_LARGE`, `429` (30 за 10 минут) |
| `GET` | `/media/stories/:file` | Нет | Сам файл, по случайному имени; поддерживает `Range`, свой лимит 1500 запросов в минуту на IP. Файлы, на которые не ссылается ни одна живая история (брошенные, заменённые, удалённых и истёкших историй), стираются раз в сутки, не раньше чем через 24 часа после загрузки |
| `PUT` | `/api/stories/:storyId` | Да (Teacher/Admin/SuperAdmin) | Редактирование истории. TEACHER — только своей (автор = владелец токена), иначе `403`; Admin/SuperAdmin — любой; неизвестная, удалённая (в том числе параллельным запросом во время правки, BE-179) или истёкшая — `404` (BE-135, BE-161) |
| `DELETE`| `/api/stories/:storyId` | Да (Teacher/Admin/SuperAdmin) | Удаление истории (мягкое удаление `deleted_at`). Права и коды — как у `PUT` (`403` для чужой у TEACHER, `404` для неизвестной, удалённой и истёкшей; повторный `DELETE` — тоже `404`) |

`:storyId` не UUID — `400 VALIDATION_ERROR` (`storyIdParamsSchema`, BE-161).

`POST`, `PUT` и `DELETE` пишутся в журнал аудита (`CREATE_STORY`, `UPDATE_STORY`, `DELETE_STORY`; при отказе — с префиксом `FAILED_`): кто, id сторис и код ответа, без текста и ссылок. Просмотры и лайки не пишутся (BE-162).

Тело `POST` и `PUT` (`createStorySchema`, `updateStorySchema`, `.strict()`, BE-99, BE-159): `title` — 1–255 символов, `description` — 1–5000 (обязательны при создании, пробелы по краям обрезаются); `imageUrl`, `videoUrl`, `musicUrl` (трек истории, BE-266), `linkUrl` — только `https://` до 2048 символов; `linkText` — до 255; `expiresInDays` — целое 1–30 (по умолчанию 7). Пустая строка или `null` в ссылках и `linkText` — убрать значение; в `PUT` отсутствующее поле не меняется. Лишние поля (`author`, `viewedBy` и т.п.) и неверные значения → `400 VALIDATION_ERROR`. Тест — `backend/tests/api/storyValidation.test.ts`.

Состав ответа `GET`, `POST` и `PUT` (`StoryView`, BE-97): поля сторис без автора; `viewed` — смотрел ли её владелец токена; `viewedBy` — `[свой id]` или `[]` (для установленных версий приложения), id других зрителей не отдаются; `liked` — поставил ли лайк владелец токена; `viewCount` и `likeCount` — число просмотров и лайков, только для TEACHER, ADMIN и SUPERADMIN. Тесты — `storyPrivacy.test.ts`, `storyLikes.test.ts` в `backend/tests/api/`.

#### Пример элемента Stories для учителя или администрации (HTTP 200)
```json
{
  "id": "7b09435b-11c5-43ea-9fcb-a9b83b8b64e5",
  "title": "Победа на Всеросе!",
  "description": "Поздравляем команду гимназии с триумфом на олимпиаде по экономике",
  "imageUrl": "https://cdn.primakov.school/stories/olymp2026.jpg",
  "videoUrl": null,
  "musicUrl": "https://cdn.primakov.school/stories/olymp2026.mp3",
  "linkUrl": "https://primakov.school/news/olymp-results",
  "linkText": "Читать подробнее",
  "createdAt": "2026-10-01T09:00:00.000Z",
  "expiresAt": "2026-10-08T09:00:00.000Z",
  "viewed": true,
  "viewedBy": ["c4b18c64-42b7-4c07-b352-7f7229a4e99a"],
  "viewCount": 42,
  "liked": false,
  "likeCount": 12
}
```

---

### 2.6а. «Мысль дня» (`/api/quotes`, BE-270)
Реализация: [quoteRoutes.ts](../backend/src/presentation/routes/quoteRoutes.ts) | [QuoteController.ts](../backend/src/presentation/controllers/QuoteController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/quotes/today` | Да (любая роль) | Цитата пользователя на сегодня: `{ id, text, textEn, author, authorEn }`; список пуст → `data: null` |
| `GET` | `/api/quotes` | `ADMIN`, `SUPERADMIN` | Весь список в порядке добавления, с `createdAt` |
| `POST` | `/api/quotes` | `ADMIN`, `SUPERADMIN` | Добавить цитату → `201` |
| `PUT` | `/api/quotes/:id` | `ADMIN`, `SUPERADMIN` | Заменить цитату целиком |
| `DELETE` | `/api/quotes/:id` | `ADMIN`, `SUPERADMIN` | Удалить |
| `GET` | `/api/quotes/import/template` | `ADMIN`, `SUPERADMIN` | Шаблон `.xlsx` (BE-283): колонки `Цитата`, `Цитата (англ.)`, `Автор`, `Автор (англ.)` |
| `POST` | `/api/quotes/import/preview` | `ADMIN`, `SUPERADMIN` | Разбор без записи, тело и пределы — как у импорта историй |
| `POST` | `/api/quotes/import` | `ADMIN`, `SUPERADMIN` | Подтверждение: `201 { created, skipped }`; повтор — тот же русский текст. Аудит `CREATE_QUOTE` на каждую цитату |

Тело `POST` и `PUT`: `text` — 1–500 символов; `textEn` (до 500), `author` и `authorEn` (до 120) необязательны (пусто, `null` или нет поля → `null`). `PUT` без `textEn` убирает перевод. Лишние поля и `:id` не UUID → `400`, неизвестная цитата → `404`. Изменения пишутся в аудит (`CREATE_QUOTE`, `UPDATE_QUOTE`, `DELETE_QUOTE`) без текста.

Какая цитата выпадет: номер дня по московскому времени плюс постоянный сдвиг пользователя, по кругу. Поэтому каждый день цитата следующая, при неизменном списке повторов нет до его конца, а у разных пользователей в один день цитаты обычно разные. Добавление или удаление цитаты сдвигает круг: сегодняшняя может смениться, а показанная — повториться. Тесты — `backend/tests/api/quotes.test.ts`, `tests/unit/GetDailyQuote.test.ts`.

---

### 2.7. Модуль объявлений (`/api/announcements`)
Реализация: [announcementRoutes.ts](../backend/src/presentation/routes/announcementRoutes.ts) | [AnnouncementController.ts](../backend/src/presentation/controllers/AnnouncementController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/announcements` | Да (любая роль) | Объявления, которые положено видеть вызывающему: срок не прошёл, аудитория ему подходит (BE-275) |
| `GET` | `/api/announcements/category/:category` | Да (любая роль) | Фильтрация объявлений (`ACADEMIC`, `EVENT`, `GENERAL`, `URGENT`, `Кампус` и др.) |

Аудитория и срок (BE-275) проверяются на сервере в обоих маршрутах чтения. `audienceRoles` и `audienceClasses` складываются; оба пусты — видят все. Класс сверяется только у ученика, без учёта регистра и знаков (`10-А` = `10а`). `expiresOn` (`YYYY-MM-DD`) — последний день показа по Москве. Поля аудитории и срока эти маршруты не отдают. Администратор в приложении проходит тот же фильтр; все объявления он видит в панели.

Английские `titleEn` и `contentEn` (BE-276) приходят в обоих маршрутах чтения, только когда перевод заполнен; клиент без перевода показывает `title` и `content`. В `POST` и `PUT /api/admin/announcements` оба поля необязательны (`titleEn` ≤ 255, `contentEn` ≤ 20000); пустая строка или `null` в `PUT` стирает перевод, отсутствие поля не меняет его. `GET /api/admin/announcements` отдаёт их всегда (`null` — перевода нет).

Создание объявлений — только через `POST /api/admin/announcements` (прежний `POST /api/announcements` был заглушкой без сохранения и удалён).

Чтение объявлений требует JWT (BE-32, `authMiddleware` на весь роутер): без токена или с невалидным токеном → `401`, в том числе на несуществующие методы (`POST /api/announcements` без токена → `401`, с токеном → `404`). Flutter (общий Dio из `ApiConfig`) и admin-web (`apiClient`) отправляют токен. Тесты — `backend/tests/api/announcement.test.ts`, `announcementCreate.test.ts`.

---

### 2.8. Модуль аудиторий и навигации (`/api/rooms`)
Реализация: [roomRoutes.ts](../backend/src/presentation/routes/roomRoutes.ts) | [RoomController.ts](../backend/src/presentation/controllers/RoomController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/rooms` | Да | Полный реестр аудиторий кампуса |
| `GET` | `/api/rooms/:number` | Да | Поиск аудитории по номеру (например, `304`) |
| `GET` | `/api/rooms/building/:building` | Да | Аудитории корпуса (`A`, `B`, `Main`) |
| `GET` | `/api/rooms/building/:building/floor/:floor` | Да | Аудитории конкретного этажа (целое число, иначе `400`) |
| `GET` | `/api/rooms/:id/schedule?from=&to=` | Да | Занятия в кабинете по дням; `id` — UUID, период — от 1 до 14 дней включительно, `YYYY-MM-DD` (иначе `400`) |

Номер уникален в пределах корпуса, поэтому у `/api/rooms/:number` есть необязательный параметр `?building=`; без него при повторе номера возвращается первая запись, настоящие кабинеты раньше демонстрационных. Служебные кабинеты ученику не отдаются, демонстрационные — только при `DEMO_MODE=true`. В ответе также `nameEn`, `block`, `type`, `access`, `isDemo`.

**Расписание кабинета** собирается из обычного расписания (`schedules`, `lessons`) по корпусу и номеру, отдельных таблиц нет:

```json
{ "roomId": "…", "scope": "own", "days": [
  { "date": "2027-03-01", "hasSchedule": true, "lessons": [
    { "id": "…", "subject": "Алгебра", "startTime": "09:00", "endTime": "09:45", "teacherName": "Петрова Анна Сергеевна" } ] } ] }
```

- `scope: "own"` — ученику отдаются только занятия его класса, как и в `/api/schedule`; по ним нельзя судить, свободен ли кабинет. Учителю, сотруднику и администратору — `"all"`, у занятий есть `groupName`.
- `hasSchedule: false` — расписания на этот день нет вовсе; пустой `lessons` при `hasSchedule: true` — занятий в кабинете нет.
- ДЗ, комментарий к замене и id учителя не отдаются никому. Замены и удалённые уроки видны сразу: данные читаются из текущего расписания, отдельных отметок об отмене и переносе в системе нет.
- Несуществующий, отключённый, служебный (для ученика) и демонстрационный (без `DEMO_MODE`) кабинеты дают одинаковый `404`.

Все маршруты аудиторий — для любой вошедшей роли; без токена или с невалидным токеном → `401` (BE-34, `authMiddleware` на весь роутер).

---

### 2.8а. Планы этажей (`/api/campus`, `/api/admin/campus`)
Реализация: [campusRoutes.ts](../backend/src/presentation/routes/campusRoutes.ts) | [CampusController.ts](../backend/src/presentation/controllers/CampusController.ts) | [CampusAdminController.ts](../backend/src/presentation/controllers/CampusAdminController.ts)

Маршруты, ответы, правила доступа и формат импорта — в [campus_indoor.md](campus_indoor.md). Чтение — любая вошедшая роль, служебные помещения скрыты от STUDENT; версии, импорт, публикация и откат — ADMIN и SUPERADMIN.

Уроки в `GET /api/schedule/*` получают необязательные `building` и `roomId`, если кабинет есть на опубликованном плане и доступен роли.

---

### 2.9. Модуль сервисных заявок (`/api/requests`)
Реализация: [requestRoutes.ts](../backend/src/presentation/routes/requestRoutes.ts) | [RequestController.ts](../backend/src/presentation/controllers/RequestController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/requests` | Да | Создание заявки на обслуживание/ремонт/IT. Тело валидируется Zod (`createRequestSchema`: `type`, `title`, `description`, `priority`, `roomId`, `notes`); `id`, `status`, `assigneeId`, `creatorId` из тела игнорируются |
| `GET` | `/api/requests` | Да | Заявки, созданные текущим пользователем: сначала открытые, затем закрытые, внутри групп новые первыми (BE-271); `?limit=` 1…100 (по умолчанию 100) и `?offset=` 0…1 000 000, иначе `400 VALIDATION_ERROR` (BE-157). `assigneeId` и `assigneeName` в ответе только у STAFF, ADMIN и SUPERADMIN (BE-252, BE-272). Все списки заявок, включая `/api/admin/requests`, отдают `creatorName` и `assigneeName` («Имя Фамилия»; поля нет, если пользователя нет) |
| `GET` | `/api/requests/assigned` | Да (Staff/Admin/SuperAdmin) | Заявки, назначенные на текущего исполнителя: сначала открытые от срочных к низким (при равном приоритете старые первыми), затем закрытые от новых к старым; `limit` и `offset` — как у `GET /api/requests` (BE-209); остальным ролям → `403` (BE-187) |
| `PATCH`| `/api/requests/:id/status` | Да (Staff/Admin/SuperAdmin) | Смена только `status` и `notes` (`updateRequestStatusSchema`); `403` для остальных — до проверки ввода и поиска заявки, одинаковый и для несуществующей (BE-220); `404` если заявки нет; при завершении выставляется `completedAt`; недопустимый переход → `400` (см. ниже); смена статуса пишется в аудит |
| `GET` | `/api/requests/active` | Да (Staff/Admin/SuperAdmin) | Список активных заявок |
| `GET` | `/api/requests/type/:type` | Да (Staff/Admin/SuperAdmin) | Заявки по типу (`IT`, `MAINTENANCE`, `CLEANING`, `OTHER`), от срочных к низким; `limit` и `offset` — как у `GET /api/requests` **Клиенты маршрут не вызывают** (BE-175). |
| `GET` | `/api/requests/:id/comments` | Да (создатель заявки или Staff/Admin/SuperAdmin) | История заметок заявки (BE-131): последние 100, старые первыми. Остальным — `404 Request not found`, как и для несуществующей; `:id` не UUID → `400 VALIDATION_ERROR` |

**Переходы статусов заявки** (BE-75, `requestStatusPolicy.ts`, общие для `PATCH /api/requests/:id/status` и `PATCH /api/admin/requests/:id`):

| Из | Можно перевести в |
| --- | --- |
| `PENDING` | `IN_PROGRESS`, `COMPLETED`, `CANCELLED` |
| `IN_PROGRESS` | `PENDING`, `COMPLETED`, `CANCELLED` |
| `COMPLETED`, `CANCELLED` | — (окончательные) |

Тот же статус не считается переходом: заметку (а администратору и приоритет с исполнителем) можно менять и у закрытой заявки. Недопустимый переход → `400`, заявка не меняется. Статус успели изменить между чтением и записью → `409`, запрос не применяется, нужно перечитать заявку (BE-130). Пишутся только поля, которые отличаются от прочитанных сервером, поэтому одновременные правки разных полей не затирают друг друга; сотруднику-исполнителю (STAFF), которого переназначили между чтением и записью, — тоже `409` (BE-200). Каждая смена статуса пишется в аудит: `action = REQUEST_STATUS_CHANGED`, `entity = REQUEST`, кто сменил, `details = { from, to }`; текст заметок в журнал не попадает.

**История заметок** (BE-131). Непустая заметка при создании заявки и каждое изменение `notes` (оба `PATCH`) добавляют запись вместе с самой правкой; повтор того же текста и `409` записей не дают. `notes: null` или `""` очищает поле, но не историю. Поле `notes` в ответах — по-прежнему последний комментарий. Автор — всегда пользователь из токена. Запись в ответе:

```json
{ "id": "uuid", "text": "Ждём деталь", "createdAt": "2026-12-20T09:00:00.000Z", "author": { "type": "STAFF", "id": "uuid", "name": "Олег Мастеров" } }
```

`author.type` — `CREATOR` (автор заявки) или `STAFF` (сотрудник). `id` и `name` получают только STAFF/ADMIN/SUPERADMIN, создателю приходит один `type`. `author: null` — автор неизвестен: заметка записана до появления истории или учётка удалена окончательно (тогда текст заменён на «Текст удалён», BE-68).

---

### 2.10. Модуль столовой (`/api/canteen`)
Реализация: [canteenRoutes.ts](../backend/src/presentation/routes/canteenRoutes.ts) | [CanteenController.ts](../backend/src/presentation/controllers/CanteenController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/canteen/menu/today` | Да | Меню школьной столовой на сегодняшний день (день — по московскому календарю, независимо от часового пояса сервера) |
| `GET` | `/api/canteen/menu/:date` | Да | Меню на произвольную дату (YYYY-MM-DD) |
| `GET` | `/api/canteen/menu/:date/:mealType` | Да | Меню на прием пищи (`BREAKFAST`, `LUNCH`, `DINNER`, `SNACK`) |

У блюда в ответе есть `dishId`, `nameEn` и `descriptionEn` (без перевода их нет): приложение на английском показывает перевод, а без него русский текст (BE-290).

Чтение меню — любая вошедшая роль; без токена или с невалидным токеном → `401` (BE-34). Тесты — `backend/tests/api/readRoutesAuth.test.ts`.

#### Пример ответа позиции меню:
```json
{
  "id": "50e93b2a-5e26-4d2a-89a1-0f7e1b52a0a2",
  "name": "Суп-пюре из брокколи со сливками",
  "category": "Первые блюда",
  "calories": 185,
  "protein": 4.5,
  "fat": 12.0,
  "carbs": 14.2,
  "weight": 250,
  "allergens": ["lactose"],
  "isVegetarian": true,
  "isVegan": false,
  "price": 120.0
}
```

---

### 2.11. Модуль административной панели (`/api/admin`)
Реализация: [adminRoutes.ts](../backend/src/presentation/routes/adminRoutes.ts) | [AdminController.ts](../backend/src/presentation/controllers/AdminController.ts)
*Доступ ограничен ролями `ADMIN` и `SUPERADMIN` (`requireRoles("ADMIN", "SUPERADMIN")`). Исключение — поддерево `/api/admin/canteen/*`: маршруты столовой объявлены до общей проверки со своей `requireRoles("STAFF", "ADMIN", "SUPERADMIN")` и аудитом, так что STAFF (столовая) управляет меню, а на любом другом `/api/admin/*` (включая несуществующие `/canteen/*`) получает 403 (BE-24c).*

*Тела мутаций проверяются Zod-схемами из `domain/validation/adminUserSchemas.ts` и `adminContentSchemas.ts`; у всех строк и массивов есть верхний предел (BE-31): поля VARCHAR — по длине колонки (заголовок объявления 255, категория объявления 100, название блюда 255, предмет 150, класс 50, время урока 10, кабинет 50), TEXT — потолок (текст объявления 20 000, описание объявления и ДЗ 5000, описание блюда и предмета 2000, комментарий к замене 1000), URL ≤ 2048, id ≤ 100, аллергенов ≤ 30 по ≤ 100 символов. Числа — от 0 до предела колонки (BE-92): `calories`, `weight`, `displayOrder` блюда и `floor` урока — целые до 2 147 483 647, `protein`, `carbs`, `fat` ≤ 999.99, `price` ≤ 99 999 999.99. Нарушение → `400 VALIDATION_ERROR`. Контроллер получает тело после разбора схемой (BE-77, для всех маршрутов с `validate`): пробелы по краям обрезаны там, где в схеме `.trim()`, поля вне схемы отброшены.*

*Параметры пути `:id`, `:teacherId`, `:subjectId`, `:scheduleId`, `:lessonId` во всех маршрутах `/api/admin/*` — UUID (`adminParamsSchemas.ts`, `requestIdParamsSchema`), иначе `400 VALIDATION_ERROR` с именем параметра в `details[].field` (BE-90). Роль проверяется раньше: без доступа — `403`.*

*Сбой БД в любом маршруте `/api/admin/*` → `500 INTERNAL_ERROR` без текста, причина — в серверном логе; списки и сводка больше не отвечают `200` с пустыми или подставными данными (BE-144). Занятый email при создании и изменении учётки → `409` `User with this email already exists` (email удалённой, но ещё не стёртой учётки тоже занят). Тест — `backend/tests/api/adminStorageErrors.test.ts`.*

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/admin/dashboard` | Да (Admin) | Сводные метрики гимназии с источниками, заявки и анонсы (BE-250) |
| `GET` | `/api/admin/statistics?from=&to=&groupId=&subject=` | Да (Admin) | Дашборд за период (BE-297): заявки (открытые и просроченные сейчас; созданные, выполненные, среднее время, по категориям и неделям за период), заходы учеников по дням, учителя (дни с заходом, прошедшие уроки, домашние задания), списки классов и предметов. Дни — московские, период до 366 дней, лишний параметр → `400`. `averageHours: null` и `collectedSince: null` — данных нет. Класс отбирает заявки его учеников, предмет действует только на учителей |
| `GET` | `/api/admin/statistics/export?…&format=&lang=` | Да (Admin) | Та же выборка файлом: `format` — `xlsx` (по умолчанию) или `pdf`, `lang` — `ru` или `en` (BE-298) |
| `GET` | `/api/admin/audit-logs` | Да (Admin) | Журнал действий: `limit` 1–200 (по умолчанию 50), `offset` ≥ 0, фильтры `entity`, `action` (до 100 символов), `userId` (UUID), `from` и `to` (`YYYY-MM-DD`, московские дни, оба включительно), `lang` (`ru` по умолчанию или `en`); неверное значение → `400 VALIDATION_ERROR` (`auditLogsQuerySchema`). Ответ: `logs`, `total`; у каждой записи кроме прежних полей — `actionText`, `objectText`, `changesText` словами на языке `lang` (BE-288) |
| `GET` | `/api/admin/audit-logs/filters` | Да (Admin) | Значения фильтров: `actors[{id,name}]` — кто есть в журнале, `actions[{code,label}]` — какие действия; `lang` |
| `GET` | `/api/admin/audit-logs/export` | Да (Admin) | Excel с теми же фильтрами и `lang`; колонки: дата, время (МСК), кто, email, действие, объект, изменения — без ID и IP. Больше 5000 записей → `400 EXPORT_TOO_LARGE`. Выгрузка пишется в журнал (`AUDIT_LOG_EXPORTED`) |
| `GET` | `/api/admin/users` | Да (Admin) | Список пользователей с пагинацией (`page` ≥ 1, `limit` 1–500, по умолчанию 20), фильтрами `role`, `isActive` (`true`/`false`) и `search` (до 255 символов); неверное значение → `400 VALIDATION_ERROR` (`adminUsersQuerySchema`, BE-146). Вместо фото — `hasAvatar`, сама картинка — `GET /api/users/:id/avatar` (BE-254) |
| `GET` | `/api/admin/users/:id/profile` | Да (Admin) | Детальный профиль пользователя со статистикой, ДР и расписанием дня |
| `POST` | `/api/admin/users` | Да (Admin) | Создание учётки: `{ email, firstName, lastName, middleName?, role, isActive?, isBoarding? }`, пароль не принимается. `isBoarding: true` (живёт в пансионе) — только у `STUDENT`, иначе `400` (BE-259). Сервер генерирует временный пароль (12 символов, действует 7 дней) и возвращает его один раз: `data: { user, temporaryPassword, temporaryPasswordExpiresAt }`; `user.mustChangePassword = true`. Роли: `STUDENT`, `TEACHER`, `STAFF`, `ADMIN`, `SUPERADMIN`; `ADMIN`/`SUPERADMIN` выдаёт только `SUPERADMIN` (иначе `403`). `STAFF` к `/api/admin/*` не допускается (`403`), кроме `/api/admin/canteen/*` (BE-24c); доступ STAFF к модулям — BE-24a…e |
| `PUT` | `/api/admin/users/:id` | Да (Admin) | Редактирование пользователя администратором (имя, фамилия, отчество `middleName` до 100 символов — `null` или `""` очищает, ДР, телефон, telegram, роль, класс, `isBoarding`). `isBoarding: true` — только если итоговая роль `STUDENT` (иначе `400`); при смене роли ученика на другую признак снимается; новое значение видно в аудите (BE-259). `birthDate` — существующая дата `YYYY-MM-DD` не раньше 1900 года, `phone` и `telegram` — в том же формате, что в `PUT /users/me` (BE-185); `null` очищает поле (для контактов и `""`), иначе `400 VALIDATION_ERROR` (BE-147). Лишнее поле или пустое тело → `400` (BE-93). Пароль здесь не меняется — только через сброс. Учётки `ADMIN`/`SUPERADMIN` меняет только `SUPERADMIN`; администратор может править свои данные, но не менять себе роль и не блокировать себя `isActive: false` (`403`, BE-136); понижение или блокировка последнего активного `SUPERADMIN` → `409`. Пишутся только переданные поля, одним запросом: отказ (например, занятый email) не оставляет частичных изменений, параллельная правка других полей не откатывается; роль цели сменилась, пока запрос выполнялся → `409` (BE-139) **Клиенты маршрут не вызывают** (BE-175). |
| `POST` | `/api/admin/users/import` | Да (Admin) | Пакетная выдача учёток: `{ users: [{ email, firstName, lastName, middleName?, role, isActive?, isBoarding? }] }`, 1–200 строк (иначе `400` — чтобы импорт с bcrypt успел до таймаута nginx и пароли не потерялись). Каждая строка проверяется отдельно: неверные поля, дубликаты в пакете, занятый email (без учёта регистра, в том числе у удалённой учётки — `User with this email already exists`, BE-172), роли, которые актор не может выдать, попадают в `errors[]`, остальные создаются. Ответ: `importedCount`, `failedCount`, `errors[]` и `credentials[]` — `{ email, temporaryPassword, temporaryPasswordExpiresAt }` (показываются один раз). В аудит — итоговая запись запроса без `entityId` и по `CREATE_USER` с `entityId` на каждую созданную учётку, без email и имён (BE-174); записи об учётках пишутся сразу после создания каждой, поэтому остаются и при обрыве импорта (BE-238). Если БД не подтвердила создание (обрыв, таймаут), учётка могла появиться: её id пишется записью `UNCONFIRMED_CREATE_USER` без `statusCode` (есть ли учётка, проверять по id) — здесь и в `POST /api/admin/users` (BE-243) |
| `POST` | `/api/admin/users/:id/reset-password` | Да (Admin) | Сброс пароля: новый временный пароль `data: { temporaryPassword, temporaryPasswordExpiresAt }`, обязательная смена при входе, все сессии пользователя завершаются. Пароли `ADMIN`/`SUPERADMIN` сбрасывает только `SUPERADMIN` (`403`), неизвестный id → `404`; роль цели сменилась, пока запрос выполнялся → `409`, а если новая роль актору недоступна — `403` (BE-180). Rate limit 30/мин; в аудите — действие `RESET_USER_PASSWORD` с id пользователя |
| `PATCH`| `/api/admin/users/:id/status`| Да (Admin) | Переключение статуса активности: тело строго `{ isActive: boolean }` (`updateUserStatusSchema`, лишние поля → `400`), `:id` — UUID (иначе `400 VALIDATION_ERROR`); учётки `ADMIN`/`SUPERADMIN` — только `SUPERADMIN`; блокировка своей учётки → `403`, последнего активного `SUPERADMIN` → `409` (BE-136); параллельная смена роли цели → `409` или `403` (BE-180) |
| `DELETE`| `/api/admin/users/:id` | Да (Admin) | Мягкое удаление пользователя (`deleted_at`), отчество стирается сразу; учётки `ADMIN`/`SUPERADMIN` — только `SUPERADMIN`; своя учётка → `403`, последний активный `SUPERADMIN` → `409` (BE-136: удаление, блокировка и смена роли выполняются в транзакции под `pg_advisory_xact_lock`, так что два параллельных запроса не уберут обоих последних); параллельная смена роли цели → `409` или `403` (BE-180) |
| `GET` | `/api/admin/requests` | Да (Admin) | Реестр всех сервисных заявок гимназии: сначала открытые от срочных к низким (при равном приоритете новые первыми), затем закрытые от новых к старым; `limit` и `offset` — как у `GET /api/requests` (BE-209) |
| `PATCH`| `/api/admin/requests/:id` | Да (Admin) | Модерация заявки: тело строго `{ status?, priority?, assigneeId?, notes? }` (`adminUpdateRequestSchema`) — `status` ∈ `PENDING`/`IN_PROGRESS`/`COMPLETED`/`CANCELLED`, `priority` ∈ `LOW`/`MEDIUM`/`HIGH`/`URGENT`, `assigneeId` — UUID или `null` (новый исполнитель — активный STAFF/ADMIN/SUPERADMIN, иначе `400 Invalid assignee`, заявка не меняется; уже назначенный повторно не проверяется), `notes` ≤ 2000 символов или `null`; хотя бы одно поле, лишние поля → `400`. `:id` — UUID (иначе `400 VALIDATION_ERROR`); переходы статусов — по правилам раздела 2.9, смена статуса пишется в аудит. Новый `priority` у незакрытой заявки пересчитывает `slaDeadlineAt` от `createdAt` (URGENT 2 ч, HIGH 4 ч, MEDIUM 24 ч, LOW 48 ч), `slaBreached` не снимается (BE-230) |
| `GET` | `/api/admin/ratings` | Да (Admin) | Модерация отзывов учеников о преподавателях; все статусы. Автора (`userId`) получает только `SUPERADMIN`; у `ADMIN` поля `userId` нет, вместо него подпись `userName: "Аноним"` (BE-57) |
| `PATCH` | `/api/admin/ratings/:id/status` | Да (Admin) | `{ status }` — `APPROVED`/`HIDDEN`/`PENDING`; неизвестный отзыв → `404`, не-UUID → `400`, отзыв изменён одновременно → `409`, сбой БД → `500`. В ответе — отзыв, `userId` — только для `SUPERADMIN` (BE-57) |
| `DELETE` | `/api/admin/ratings/:id` | Да (Admin) | Удаляет отзыв; неизвестный отзыв → `404`, не-UUID → `400`, сбой БД → `500` |
| `GET` | `/api/admin/schedules` | Да (Admin) | Получение всех расписаний параллелей и классов гимназии |
| `POST` | `/api/admin/schedules` | Да (Admin) | Инициализация дня расписания для класса (`groupId`, `date` — существующая дата `YYYY-MM-DD`, иначе `400`). Расписание на этот день уже есть — вернётся оно же с уроками, в том числе при параллельных запросах (BE-171) |
| `POST` | `/api/admin/schedules/lessons` | Да (Admin) | Добавление урока (предмет, учитель, время, кабинет, тип урока, подгруппа/ИУП). `scheduleId` и `teacherId` — UUID, иначе `400 VALIDATION_ERROR` (BE-189). `startTime` и `endTime` — `HH:MM` (`9:00` сохраняется как `09:00`), другой формат или конец не позже начала → `400` (BE-212). Пересечение по учителю, кабинету или классу в этот день → `400`, в том числе при одновременных запросах. Учитель не существует или удалён → `400` `Teacher not found`; не `TEACHER` → `400` `User is not a teacher`; заблокирован → `400` `Teacher account is inactive`. Непустой `homeworkDescription` создаёт дедлайны ученикам класса; сбой их создания пишется в лог и ответ не меняет (BE-153). Срок предыдущего ДЗ этого предмета пересчитывается (BE-256) |
| `PATCH`| `/api/admin/schedules/lessons/:id/substitute` | Да (Admin) | Оформление быстрой замены учителя на уроке (`newTeacherId`, `comment`, `scheduleId`). `comment` сохраняется в `substitutionComment`, описание ДЗ не меняется; замена без комментария убирает прежний (BE-213). Id — UUID, иначе `400 VALIDATION_ERROR` (BE-189); `scheduleId` можно не передавать или прислать пустым — расписание найдётся по уроку. Учитель не существует или удалён → `400` `Teacher not found`; не `TEACHER` → `400` `User is not a teacher`; заблокирован → `400` `Teacher account is inactive` |
| `PATCH` | `/api/admin/schedules/lessons/:id/homework` | Да (Admin) | Правка ДЗ урока (BE-256). Тело: только `homeworkDescription` — строка до 5000 символов; `null` или пустая строка убирает ДЗ. Дедлайны учеников класса создаются, обновляются или удаляются; выполненные не меняются. Ответ: `id`, `hasHomework`, `homeworkDescription`, `deadlines` (`created`, `updated`, `removed`); `deadlines: null` — ДЗ сохранено, дедлайны не обновились, повторите запрос. Неизвестный урок → `404`. Текст ДЗ в аудит не пишется |
| `DELETE` | `/api/admin/schedules/:scheduleId/lessons/:lessonId` | Да (Admin) | Удаление урока. Вместе с ним удаляются незавершённые дедлайны, созданные из его ДЗ; выполненные и созданные вручную остаются (BE-153). Срок предыдущего ДЗ этого предмета пересчитывается (BE-256) |
| `GET` | `/api/admin/subjects` | Да (Admin) | Справочник учебных дисциплин гимназии с кафедрами |
| `POST` | `/api/admin/subjects` | Да (Admin) | Добавление новой дисциплины в общешкольный реестр; имя уже есть (без учёта регистра) → `409`. В аудите — сущность `SUBJECT`, `entityId` — id предмета; назначение и снятие учителя — `CREATE_TEACHER_SUBJECT`/`DELETE_TEACHER_SUBJECT` (BE-174) |
| `DELETE`| `/api/admin/subjects/:id` | Да (Admin) | Удаление дисциплины из справочника; неизвестный id и повторное удаление → `404` (BE-173) |
| `GET` | `/api/admin/teachers/:teacherId/subjects` | Да (Admin) | Список закрепленных предметов конкретного преподавателя **Клиенты маршрут не вызывают** (BE-175). |
| `POST` | `/api/admin/teachers/:teacherId/subjects` | Да (Admin) | Закрепление дисциплины за педагогом (аккредитация); нет учителя или предмета → `404`; не `TEACHER` или заблокирован → `400` |
| `DELETE`| `/api/admin/teachers/:teacherId/subjects/:subjectId` | Да (Admin) | Снятие закрепления дисциплины с педагога; нет такого назначения → `404` (BE-173) |
| `GET` | `/api/admin/teacher-assignments` | Да (Admin) | Полная сводная матрица закрепления преподавателей по предметам |
| `GET` | `/api/admin/canteen/menu/:date` | Да (Admin, Staff) | Детальное меню столовой на дату со всеми приемами пищи и блюдами **Клиенты маршрут не вызывают** (BE-175). |
| `POST` | `/api/admin/canteen/menu` | Да (Admin, Staff) | **Панель с BE-292 не вызывает** (→ BE-294). Создание или активация меню столовой на день: `date` — существующая дата `YYYY-MM-DD`, `id` (необязательный) — UUID, иначе `400 VALIDATION_ERROR`. Меню на эту дату и приём пищи уже есть (даже скрытое) — вернётся оно же с блюдами и видимостью `isActive` (по умолчанию `true`). Перенос меню по `id` на занятые дату и приём пищи → `409` `Menu for this date and meal type already exists` (BE-171) |
| `POST` | `/api/admin/canteen/items` | Да (Admin, Staff) | **Панель с BE-292 не вызывает** (→ BE-294). Добавление блюда (КБЖУ, граммовка, аллергены, фото, цена); `menuId` — UUID, иначе `400 VALIDATION_ERROR` (BE-189); неизвестное меню → `404` (BE-217) |
| `PUT` | `/api/admin/canteen/items/:id` | Да (Admin, Staff) | **Панель с BE-292 не вызывает** (→ BE-294). Обновление параметров блюда; неизвестное блюдо или `menuId` → `404` (BE-173) |
| `DELETE`| `/api/admin/canteen/items/:id` | Да (Admin, Staff) | **Панель с BE-292 не вызывает** (→ BE-294). Удаление блюда из меню; неизвестный id и повторное удаление → `404` (BE-173) |
| `POST` | `/api/admin/canteen/copy-week` | Да (Admin, Staff) | **Панель с BE-292 не вызывает** (→ BE-294). Копирование меню целой учебной недели (`fromWeekStart`, `toWeekStart`). Обе даты — разные понедельники `YYYY-MM-DD`, иначе `400 VALIDATION_ERROR`. Приём пищи, уже заведённый на целевую дату (даже скрытый), не меняется и не дублируется. Ответ: `copiedMenusCount`, `copiedItemsCount`, `skippedMenusCount` (BE-94) |
| `GET` | `/api/admin/canteen/dishes` | Да (Admin, Staff) | Общий список блюд по алфавиту, без убранных (BE-290) |
| `POST`, `PUT` | `/api/admin/canteen/dishes`, `/dishes/:id` | Да (Admin, Staff) | Новое блюдо или замена всех полей: `name` (обязательно), `nameEn`, `description`, `descriptionEn`, `category`, `calories`, `protein`, `fat`, `carbs`, `weight`, `price`, `imageUrl` (https), `isVegetarian`, `isVegan`, `allergens`. Непереданное поле становится пустым, лишнее → `400`. Название занято (без учёта регистра) → `409`. Правка доходит до меню с сегодняшнего дня; прошедшие не меняются |
| `DELETE` | `/api/admin/canteen/dishes/:id` | Да (Admin, Staff) | Убирает блюдо из списка и готовых меню; в составленных неделях оно остаётся. Неизвестный id → `404` |
| `POST` | `/api/admin/canteen/dishes/photo` | Да (Admin, Staff) | Фото блюда телом запроса: JPG, PNG или WebP до 5 МБ, формат определяется по содержимому. Ответ `201 { url }`, ссылка вида `/media/dishes/…`. `400 UNSUPPORTED_IMAGE`, `413`, `429`, `503 UPLOAD_NOT_CONFIGURED` (нет `PUBLIC_BASE_URL`), `507 STORAGE_FULL` |
| `GET`, `POST` | `/api/admin/canteen/presets` | Да (Admin, Staff) | Готовые меню: `{ name, items: [{ day: 1…7, mealType, dishId }] }`. Название занято → `409`, блюда нет в списке → `400` (BE-291) |
| `PUT`, `DELETE` | `/api/admin/canteen/presets/:id` | Да (Admin, Staff) | Правка доходит до недель с этим меню, кроме прошедших дней и недель, изменённых вручную. После удаления заполненные недели остаются и считаются составленными вручную |
| `GET` | `/api/admin/canteen/weeks?from=&count=` | Да (Admin, Staff) | Недели подряд с понедельника `from`, `count` от 1 до 26 (по умолчанию 6), пустые тоже: `{ weekStart, presetId, isCustomized, items: [{ day, mealType, dishId, name, nameEn }] }` (BE-292) |
| `PUT` | `/api/admin/canteen/weeks/:weekStart` | Да (Admin, Staff) | Заменяет блюда недели `{ items }` с сегодняшнего дня и помечает её изменённой вручную; готовое меню не меняется. Прошедшая неделя или дальше 60 недель → `400` |
| `POST` | `/api/admin/canteen/weeks/assign` | Да (Admin, Staff) | `{ from, to, presetIds, overwrite? }`: готовые меню по кругу на каждую неделю периода. Недели, изменённые вручную, пропускаются без `overwrite: true`, но место в очереди занимают. Ответ `{ filled, skipped }` |
| `GET`, `POST` | `/api/admin/canteen/import/template`, `/import/preview`, `/import` | Да (Admin, Staff) | Импорт меню по общему правилу импорта. Блюда добавляются к уже составленному меню, неделя становится изменённой вручную. У строки с незнакомым блюдом `note: "new_dish"`: оно попадает в список только при подтверждении. Дубль — та же дата, приём пищи и блюдо (BE-293) |
| `POST` | `/api/deadlines/check-alerts` | Да (Admin/Worker) | Принудительный триггер воркера проверки дедлайнов (пуши за 24ч и 2ч) |
| `GET`, `POST` | `/api/admin/surveys` | Да (Admin) | Опросы СОП с вопросами, `status` (`SCHEDULED`, `OPEN`, `CLOSED` по московской дате) и числом анкет `forms`. Тело: `{ title, titleEn?, startsOn, endsOn, teacherId?, subject?, groups?, questions: [{ kind: RATING или TEXT, text, textEn? }] }`, до 30 вопросов, хотя бы один `RATING`; последний день в прошлом → `400 SURVEY_ENDS_IN_PAST` (BE-295). `teacherId` и `subject` задаются вместе и требуют хотя бы одного класса в `groups`; без них опрос идёт обо всех преподавателях, пустой `groups` — для всех классов. Класса нет или преподаватель не ведёт в нём предмет по расписанию → `400 SURVEY_TARGET_INVALID`. В ответе есть `teacherName` (BE-305) |
| `GET` | `/api/admin/surveys/options` | Да (Admin) | Выбор для нового опроса: `teachers[]` (`id`, `name`, `subjects[]` с `name` и `groups`) по урокам за 120 дней назад и 14 вперёд без замен; `groups[]` (`name`, `students`) (BE-305) |
| `GET`, `POST` | `/api/admin/surveys/questions` | Да (Admin) | Пул вопросов: `{ kind, text, textEn?, isDefault }`; `isDefault` — входит в заготовку нового опроса. В опрос вопросы копируются, правка пула созданные опросы не меняет (BE-305) |
| `PUT`, `DELETE` | `/api/admin/surveys/questions/:id` | Да (Admin) | Правка и удаление вопроса пула; нет вопроса → `404 SURVEY_QUESTION_NOT_FOUND` |
| `PUT`, `DELETE` | `/api/admin/surveys/:id` | Да (Admin) | Правка только до начала, иначе `409 SURVEY_STARTED`. Удаление стирает и ответы |
| `GET` | `/api/admin/surveys/:id/results` | Да (Admin) | Результаты по учителям; до закрытия опроса → `409 SURVEY_NOT_CLOSED`. Меньше 5 анкет — `isWithheld: true` без оценок и комментариев; меньше 5 оценок у вопроса — `average: null` (BE-296) |
| `GET` | `/api/admin/surveys/:id/results/export?lang=` | Да (Admin) | То же в Excel, листы «Оценки», «Комментарии» и «Опрос» (преподаватель, предмет, классы, сроки) |
| `POST` | `/api/admin/surveys/:id/publish` | Да (Admin) | Открывает результаты учителям, только после закрытия опроса |
| `PATCH` | `/api/admin/surveys/:id/comments/:commentId` | Да (Admin) | `{ isHidden }`: скрытый комментарий учителю не отдаётся |
| `GET` | `/api/admin/announcements` | Да (Admin) | Все объявления, включая истёкшие: `data[]` с `publishedAt`, `audienceRoles`, `audienceClasses`, `expiresOn`, `expired`; рядом `classes` — классы, где есть ученики (BE-275) |
| `POST` | `/api/admin/announcements` | Да (Admin) | Создание объявления. Необязательные `audienceRoles` (роли), `audienceClasses` (до 100 имён по ≤ 50 знаков), `expiresOn` (не раньше сегодняшнего дня по Москве) (BE-275) |
| `PUT` | `/api/admin/announcements/:id` | Да (Admin) | Редактирование существующего объявления (`audienceRoles: []` / `audienceClasses: []` снимают аудиторию, `expiresOn: null` — срок; прошедшая дата разрешена и скрывает объявление; Zod; `imageUrl` — только `https://`, как и при создании; лишнее поле или пустое тело → `400`, BE-93) |
| `DELETE`| `/api/admin/announcements/:id` | Да (Admin) | Мягкое удаление объявления (`deleted_at`): исчезает из всех чтений; повтор и несуществующий id → `200` (BE-110) |
| `POST` | `/api/admin/grades/import` | Да (Admin) | Пакетный импорт ведомости оценок МЭШ из CSV |
| `GET` | `/api/boarding/admin/roster` | Да (Staff/Admin) | Полная ведомость вечерней переклички пансиона (какие отметки засчитываются — см. 2.14) |
| `GET` | `/api/boarding/admin/leave-requests`| Да (Staff/Admin) | Заявления на выезд: `PENDING` с непрошедшим возвращением и решённые за 30 дней, до 100 (параметры — см. 2.14) |
| `PATCH`| `/api/boarding/admin/leave-requests/:id/status`| Да (Staff/Admin) | Согласование/отклонение заявления на выезд (только `PENDING`, один раз — см. 2.14) |

`csiIndex` — средний балл отзывов в статусе `APPROVED`; скрытые и ожидающие модерации не учитываются (BE-116).

#### Пример ответа `/api/admin/dashboard`:
```json
{
  "status": "success",
  "data": {
    "metrics": {
      "totalStudents": 1240,
      "totalTeachers": 86,
      "totalAdmins": 5,
      "activeRequests": 14,
      "urgentRequestsCount": 2,
      "slaComplianceRate": 94.1,
      "csiIndex": 4.6,
      "boardingPresentRate": 0,
      "dauCount": 310,
      "dauPercentage": 23.2,
      "attendanceRate": null,
      "canteenOrdersToday": null,
      "scheduleCoverageRate": null,
      "meshSyncStatus": null,
      "meshLastSyncTime": null,
      "apiLatencyMs": null,
      "systemUptime": null
    },
    "weeklyActivity": null,
    "sources": {
      "dauCount": { "available": true, "source": "user sessions", "period": "today (Europe/Moscow)" },
      "attendanceRate": { "available": false, "source": null, "period": null }
    },
    "recentRequests": [],
    "recentAnnouncements": []
  }
}
```

Значения не выдумываются (BE-250): `null` — данных нет, `0` — настоящий ноль. `sources` описывает каждый показатель и `weeklyActivity` (в примере — два из них).

| Показатель | Как считается | Когда `null` |
| --- | --- | --- |
| `dauCount` | разные действующие пользователи любой роли, обращавшиеся к API с полуночи по Москве (`user_sessions.last_active`); закрытая сессия считается, пока её не удалила очистка | — |
| `dauPercentage` | `dauCount` от всех действующих учёток | — |
| `slaComplianceRate` | доля заявок за всё время без нарушения SLA | заявок нет |
| `csiIndex` | средний балл одобренных отзывов (BE-116) | таких отзывов нет |
| `boardingPresentRate` | доля воспитанников, отметившихся за текущую ночь | воспитанников нет |
| `attendanceRate`, `canteenOrdersToday`, `scheduleCoverageRate`, `meshSyncStatus`, `meshLastSyncTime`, `apiLatencyMs`, `systemUptime`, `weeklyActivity` | данные не собираются | всегда |

Сбой любого чтения → `500` на всю сводку.

---

### 2.12. Модуль успеваемости и оценок МЭШ (`/api/grades`)
Реализация: [gradeRoutes.ts](../backend/src/presentation/routes/gradeRoutes.ts) | [GradeController.ts](../backend/src/presentation/controllers/GradeController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/grades/my` | Да | Получение академической ведомости текущего гимназиста с группировкой по предметам и средневзвешенным баллом |
| `POST` | `/api/admin/grades/import` | Да (Admin) | Загрузка CSV ведомости МЭШ: сопоставление по фамилии/имени и классу, расчет весов (1 — ДЗ, 1.5 — проверочная, 2 — контрольная); вес вне `[0.05; 10]` — ошибка строки в `errors`; оценки троек «ученик, предмет, период» из файла заменяются (BE-203, BE-204) |

Параметр `GET /api/grades/my?period=` (необязательный): если в нём есть номер триместра 1–3 отдельным числом (`2`, `2 триместр`), возвращаются оценки периодов с тем же отдельным числом — цифры года (`1 триместр 2026`) не учитываются; `Итог` (без учёта регистра) — периоды с «Итог» или «Год»; иначе — периоды, содержащие строку буквально (`%`, `_`, `\` не работают как шаблон). Пусто — все оценки (BE-103).

Тело импорта (`importMeshGradesSchema`, `.strict()`): `csvData` — непустая строка до 100 000 символов и не более 1000 непустых строк (`IMPORT_MAX_ROWS`, плюс одна на заголовок); `defaultPeriod` — непустая строка до 100 символов; `classFilter` — строка до 50. Иначе 400 `VALIDATION_ERROR`, ничего не сохраняется. Формат: `Класс, ФИО, Предмет, Оценки[, Период]`, разделитель (`,` или `;`) один на весь файл — первый вне кавычек в первой непустой строке; оценки с разделителем файла берутся в кавычки. Ячейка оценок читается целиком: баллы 2–5 с необязательным весом в скобках (`2(1.5)` = `2(1,5)`) через пробел, запятую или точку с запятой; любой другой текст (`5 н 4`, `15`, слитные `545`) — ошибка строки. Строка CSV пропускается с сообщением в `data.errors`, если предмет пустой или длиннее 255, период длиннее 100, ФИО короче 2 символов, оценок больше 50, вес вне (0; 10] или ФИО подходит нескольким ученикам класса. Ученик ищется по классу и полному «Фамилия Имя» или «Имя Фамилия» (без учёта регистра, `ё` = `е`); в CSV может быть отчество. Неполное имя, другой класс и ученик без класса в базе → строка в `data.unmatchedStudents`, оценки не сохраняются; один ученик — одна строка (первое написание из файла), даже если класс записан как `10А` и `10-А` (BE-221). Больше 10 000 оценок за импорт → 400, ничего не сохраняется. Сбой хранилища → 500 без текста ошибки БД.

Класс сопоставляется без учёта регистра, похожих латинских букв и разделителя между номером и литерой: `10А`, `10-А`, `10 а` — один класс, `1-1А` и `11-А` — разные; то же для `classFilter` (BE-186). Повторный импорт не создаёт дублей (BE-148): id оценки вычисляется из учебного года (с 1 сентября по Москве), ученика, предмета, периода, балла, веса и порядкового номера среди одинаковых оценок файла (регистр и лишние пробелы в предмете и периоде не важны). В ответе `importedGradesCount` — сколько оценок добавлено, `skippedGradesCount` — сколько уже было, `removedGradesCount` — сколько удалено.

Импорт заменяет оценки (BE-204): для каждой тройки «ученик, предмет, период» из файла остаются только оценки файла, строки одной тройки объединяются. Добавление и удаление — в одной транзакции, параллельные импорты по одним ученикам идут по очереди. Неизменённая оценка сохраняет `id` и дату; внесённая не импортом (например, демо-сидом) сопоставляется по баллу и весу. Не меняются тройки, которых нет в файле, оценки прошлых учебных лет и тройки, где хотя бы в одной строке ошибка: неверный вес, нераспознанный текст, больше 50 оценок, пустая ячейка оценок, неоднозначное ФИО. Если в строке не определены предмет или период (меньше 4 колонок, пустой или слишком длинный предмет, слишком длинный период, колонки сдвинуты: незакрытая кавычка, оценки без кавычек, данные после колонки периода или период без слова — нужно «1 триместр», а не «1»), не меняются все тройки этого ученика — при неоднозначном ФИО всех подходящих. Каждая неимпортированная строка попадает в `errors`. Строка, по которой ученик не найден («Итого»), другим не мешает; строки другого класса при `classFilter` пропускаются без ошибок.

Предметы (FL-75): после предметов с оценками идут остальные предметы класса ученика — из уроков расписания за учебный год (с 1 сентября), по алфавиту, с `grades: []`, `averageScore: 0`, `periodMark: null`. Класс и роль берутся из учётки по токену; `10-А` и `10а` — один класс; названия сравниваются без учёта регистра и лишних пробелов, поэтому «Алгебра» и «Алгебра и начала анализа» — разные предметы. Занятия «Демо: …» из `seed:demo` не попадают. Не ученику и ученику без класса — только сохранённые оценки. Тест — `backend/tests/api/gradeSubjects.test.ts`.

#### Пример ответа `/api/grades/my` (HTTP 200):
```json
{
  "status": "success",
  "data": [
    {
      "subjectName": "Алгебра",
      "averageScore": 4.67,
      "periodMark": 5,
      "grades": [
        { "id": "g-1", "value": 5, "weight": 1.0, "date": "2026-10-15", "topic": "Тригонометрия", "period": "1 триместр" },
        { "id": "g-2", "value": 4, "weight": 2.0, "date": "2026-10-22", "topic": "Контрольная работа", "period": "1 триместр" },
        { "id": "g-3", "value": 5, "weight": 1.5, "date": "2026-10-28", "topic": "Проверочная работа", "period": "1 триместр" }
      ]
    },
    { "subjectName": "Биология", "averageScore": 0, "periodMark": null, "grades": [] }
  ]
}
```

---

### 2.13. Модуль Лиги Домов (`/api/houses`)
Реализация: [houseRoutes.ts](../backend/src/presentation/routes/houseRoutes.ts) | [HouseController.ts](../backend/src/presentation/controllers/HouseController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/houses/standings` | Да | Текущая турнирная таблица 4 Домов (Север, Юг, Восток, Запад) и последние 20 начислений: `id`, `house`, `points`, `category`, `reason`, `createdAt` — без id ученика и начислившего для любой роли (BE-155) |
| `POST` | `/api/houses/award` | Да (Staff/Teacher/Admin) | Начисление баллов Дому за академические успехи, олимпиады, спорт, благотворительность |
| `GET` | `/api/houses/import/template` | `ADMIN`, `SUPERADMIN` | Шаблон `.xlsx` (BE-284): `Дом`, `Баллы`, `Категория`, `Причина`, `Ученик (email)`, `Дата` |
| `POST` | `/api/houses/import/preview` | `ADMIN`, `SUPERADMIN` | Разбор без записи, тело и пределы — как у импорта историй. Коды ошибок строк: `house`, `points`, `category`, `required`, `too_long`, `student`, `date` |
| `POST` | `/api/houses/import` | `ADMIN`, `SUPERADMIN` | Подтверждение: `201 { created, skipped }`. Дата начисления — из файла, не позже сегодняшней; повтор — тот же день, Дом, баллы, категория, причина и ученик. Аудит `CREATE_HOUSE` |

#### Пример тела запроса `/api/houses/award`:
```json
{
  "house": "NORTH",
  "points": 50,
  "category": "OLYMPIAD",
  "reason": "1 место на региональном этапе ВсОШ по физике",
  "studentId": "c4b18c64-42b7-4c07-b352-7f7229a4e99a"
}
```

Валидация (`awardHousePointsSchema`, `backend/src/domain/validation/houseSchemas.ts`, BE-27, `.strict()`): `house` — `NORTH`/`SOUTH`/`EAST`/`WEST`; `points` — целое 1–500; `category` — `ACADEMIC`/`OLYMPIAD`/`SPORTS`/`CHARITY`/`CULTURE`; `reason` — непустая (не из одних пробелов) строка до 500 символов; `studentId` — необязательный UUID или `null`. Лишние поля (`awardedBy`, `createdAt` и т.п.) → `400 VALIDATION_ERROR`. Роль проверяется до валидации через `requireRoles("STAFF", "TEACHER", "ADMIN", "SUPERADMIN")` (STUDENT получает 403, BE-24d). Тесты — `backend/tests/api/houseValidation.test.ts`, `backend/tests/api/houseStaffAccess.test.ts`.

Проверки при записи (BE-156): `studentId` — активный неудалённый STUDENT именно этого Дома, иначе `400 Student not found in this house`; такое же начисление того же человека (Дом, баллы, категория, причина, ученик) в пределах 60 секунд → `409 The same award has just been recorded`, вторая запись не создаётся, в том числе при параллельных запросах. Тест — `backend/tests/api/houseAwardChecks.test.ts`.

Сбой БД при начислении → `500 INTERNAL_ERROR` без текста ошибки БД, причина — в серверном логе (BE-84). Тест — `backend/tests/api/houseAwardErrors.test.ts`.

---

### 2.14. Модуль Пансиона (`/api/boarding`)
Реализация: [boardingRoutes.ts](../backend/src/presentation/routes/boardingRoutes.ts) | [BoardingController.ts](../backend/src/presentation/controllers/BoardingController.ts)

| Метод | Путь | Auth | Назначение |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/boarding/check-in` | Да (Student) | Отметка присутствия в пансионе с заметкой; координаты необязательны и не сохраняются |
| `GET` | `/api/boarding/my-status` | Да (любая роль, только свои данные) | Текущий статус присутствия гимназиста, последняя отметка и активный пропуск на выезд |
| `POST` | `/api/boarding/leave-request` | Да (Student) | Подача заявления на выезд на выходные (даты, транспорт, подтверждение родителей) |
| `GET` | `/api/boarding/my-leave-requests` | Да (Student, только свои) | Свои заявления на выезд, новые сверху (`?limit=`, BE-306) |
| `GET` | `/api/boarding/admin/roster` | Да (Staff/Admin) | Сводная ведомость присутствия гимназистов пансиона с фильтром по статусам (какие отметки засчитываются — ниже) |
| `GET` | `/api/boarding/admin/leave-requests` | Да (Staff/Admin) | Заявления на выезд: `PENDING` с непрошедшим возвращением и решённые за период (`?status=&days=&limit=`, BE-81, BE-183) |
| `PATCH`| `/api/boarding/admin/leave-requests/:id/status` | Да (Staff/Admin) | Утверждение (`APPROVED`) или отклонение (`REJECTED`) заявления на выезд |
| `POST` | `/api/boarding/admin/departures` | Да (Staff/Admin) | Отметка «уехал / не уехал» `{ studentId, departed }` → `201`; не воспитанник пансиона → `404` (BE-285) |
| `GET` | `/api/boarding/admin/departures` | Да (Staff/Admin) | История отметок, новые первыми: `from`, `to`, `group`, `limit`; ответ `{ from, to, items, truncated }` |
| `GET` | `/api/boarding/admin/departures/export` | Да (Staff/Admin) | Та же выборка в `.xlsx` (`lang` — `ru`/`en`), `Cache-Control: no-store` |

Валидация мутаций (Zod, `backend/src/domain/validation/boardingSchemas.ts`, BE-26). Все тела `.strict()`: лишние поля (`studentId`, `status` и т.п.) → `400 VALIDATION_ERROR`. RBAC проверяется до валидации (STUDENT на `PATCH` получает 403). `POST /check-in` и `/leave-request` доступны только STUDENT, остальным ролям — 403 (BE-78). Служебные маршруты `/admin/*` пансиона закрыты `requireRoles("STAFF", "ADMIN", "SUPERADMIN")` (BE-24a): STUDENT и TEACHER получают 403 (BE-83), STAFF видит всех воспитанников; отдельного эндпоинта нарушений комендантского часа нет — отсутствующие после отбоя видны в реестре `/admin/roster`, сами нарушения воркер пишет в журнал аудита (доступен только ADMIN/SUPERADMIN). Тест — `backend/tests/api/boardingStaffAccess.test.ts`.

| Эндпоинт | Поля |
| :--- | :--- |
| `POST /check-in` | `notes` — строка до 500 символов; `latitude` — число −90…90; `longitude` — число −180…180. Все необязательны, допускают `null` (так шлёт мобильный клиент). |
| `POST /leave-request` | `departureDate`, `returnDate` — обязательные строки до 50 символов (как `VARCHAR(50)` в БД) в формате ISO 8601: `YYYY-MM-DD` или дата со временем (час 00–23, BE-207), без смещения — московское время; `returnDate` позже `departureDate` (дата без времени — до конца дня); возвращение в будущем, выезд не позже чем через 180 дней, длительность не больше 100 дней (BE-206) и не меньше часа, а если выезд уже начался — не меньше часа от момента подачи (BE-232); `transportType` — `SHUTTLE` / `PARENTS` / `INDEPENDENT`; `guardianConfirmed` — boolean, необязателен. |
| `GET /my-leave-requests` (query) | `limit` — целое 1…50, по умолчанию 20. Любой другой параметр, в том числе `studentId`, → 400. |
| `GET /admin/leave-requests` (query) | `status` — `PENDING` / `APPROVED` / `REJECTED`, необязателен; `days` — целое 1…365, по умолчанию 30; `limit` — целое 1…100, по умолчанию 100. |
| `PATCH /admin/leave-requests/:id/status` | `:id` — UUID (иначе 400); тело — только `status`: `APPROVED` или `REJECTED`. |
| `POST /admin/departures` | `studentId` — UUID, `departed` — boolean. Время и автора задаёт сервер, лишние поля → 400. |
| `GET /admin/departures[/export]` (query) | `from`, `to` — московские дни `YYYY-MM-DD`, обе границы включены, период до 366 дней; без `to` — по сегодня, без `from` — 30 дней. `group` — класс на момент отметки. `limit` 1…1000, по умолчанию 200 (только список). В выгрузке не больше 5000 строк, иначе `400 EXPORT_TOO_LARGE`. |

Каждое заявление содержит `studentName` («Фамилия Имя»); у удалённой учётки поля нет (BE-258).

`GET /admin/leave-requests` не отдаёт всю историю перемещений учеников (BE-81): `days` ограничивает решённые заявления по дате подачи (`createdAt`), `PENDING` отдаются независимо от даты подачи, но без `status` в запросе — только пока не прошла дата возвращения (дата без времени — до конца дня по Москве, BE-183); с `?status=PENDING` видны и просроченные, пока их не закроет воркер (BE-219). Порядок — сначала `PENDING`, затем решённые, внутри от новых к старым, поэтому `limit` срезает решённые первыми. Тест — `backend/tests/api/leaveRequestsFilter.test.ts`.

`GET /my-leave-requests` (BE-306) берёт ученика только из токена и отдаёт `id`, `departureDate`, `returnDate`, `transportType`, `status`, `createdAt`; кто принял решение, не сообщается. `status` — `PENDING`, `APPROVED`, `REJECTED` (отклонил сотрудник) или `EXPIRED`: до возвращения заявление никто не рассмотрел. `EXPIRED` виден сразу после срока, не дожидаясь воркера; в БД и в ответах персоналу такое заявление остаётся `REJECTED` (до закрытия — `PENDING`). Тест — `backend/tests/api/myLeaveRequests.test.ts`.

Выезд раньше сегодняшнего дня по МСК → `400`. Пересечение по времени с другим заявлением ученика в статусе `PENDING` или `APPROVED`, в том числе при параллельной отправке, → `409`; отклонённые не учитываются, встык — можно (BE-154, `backend/tests/api/leaveRequestDates.test.ts`). Больше 5 непросроченных `PENDING` у ученика → `409 LEAVE_PENDING_LIMIT`; больше 30 запросов записи в минуту от одного пользователя → `429` (BE-206, BE-232, `backend/tests/api/leaveRequestLimits.test.ts`).

Решение по заявлению на выезд окончательное (BE-79): меняется только `PENDING`. Автор не решает собственное заявление → `403`, статус не меняется (BE-182). Несуществующее заявление → `404`; уже решённое, в том числе с тем же статусом, → `400`, статус не меняется; из двух одновременных решений проходит одно. Одобрить заявление, у которого прошла дата возвращения, нельзя → `400`, отклонить можно; такие нерешённые заявления раз в 15 минут отклоняет `LeaveRequestExpiryWorker`, в аудите у них `details = { from, to, reason: "EXPIRED", source: "SYSTEM" }` (BE-219). Решение пишется в аудит: `action = LEAVE_REQUEST_STATUS_CHANGED`, `entity = BOARDING`, `entityId` — id заявления, кто решил, `details = { from, to }`; ученик и даты выезда в журнал не попадают. Тест — `backend/tests/api/leaveRequestDecision.test.ts`.

Статус отметки `POST /check-in` ставит сервер по московскому времени, независимо от своего часового пояса: с 22:00 до 06:00 — `LATE`, иначе `PRESENT` (BE-120). `LATE` — ученик на месте: нарушение комендантского часа не пишется, в доле присутствующих на дашборде он учитывается. Правила — `isLateCheckIn()` и `isOnCampus()`, тест — `backend/tests/unit/BoardingLateCheckIn.test.ts`.

Отметка вне кампуса не запрещается, а помечается (BE-137). Сервер сравнивает `latitude`/`longitude` из запроса с зоной кампуса (`CAMPUS_LATITUDE`, `CAMPUS_LONGITUDE`, `CAMPUS_RADIUS_METERS` — все три или ни одной) и сохраняет только итог: `ON_CAMPUS`, `OFF_CAMPUS` или `UNKNOWN` (нет хотя бы одной координаты или зона не настроена). Сами координаты не хранятся, не логируются и не возвращаются. Помету видит персонал: поле `campusPresence` в `GET /admin/roster` относится к засчитанной отметке, у ученика без неё поля нет; в ответах ученику (`POST /check-in`, `GET /my-status`) её нет. На `status` и нарушения комендантского часа помета не влияет: координаты присылает телефон, их можно подделать. Текущее мобильное приложение координаты не отправляет, поэтому его отметки — `UNKNOWN`. Правило — `campusPresence()`, тест — `backend/tests/api/boardingCampusPresence.test.ts`.

Какие отметки засчитываются в `GET /admin/roster` (и в `GET /api/admin/boarding/roster`, `boardingPresentRate` дашборда, проверке комендантского часа), зависит от времени запроса по Москве (BE-137): днём, с 07:00 до 21:30, — сделанные после последнего подъёма (07:00); в комендантский час, с 21:30 до 07:00, — только сделанные с 20:00 этого вечера. Утренняя отметка в 21:00 ещё видна, в 21:30 ученик без вечерней отметки — `ABSENT`. Начало вечернего окна — `BOARDING_EVENING_CHECK_IN_FROM` (`HH:MM`, от 07:00 до 21:30, иначе сервер не стартует). Правило — `rosterCheckInCutoff()`, тест — `backend/tests/unit/BoardingEveningWindow.test.ts`. Сам `GET /api/admin/boarding/roster` клиенты не вызывают (BE-175).

`hasActiveLeave` в `GET /admin/roster` и `activeLeave` в `GET /my-status` учитывают только действующий отъезд: заявление `APPROVED`, выезд уже наступил, возвращение — ещё нет (BE-82). Время без часового пояса считается московским, дата возвращения без времени — до конца дня. Ученик, не отметившийся после возвращения, снова попадает в нарушения комендантского часа. Правило — `WeekendLeaveRequest.isActiveAt()`, тест — `backend/tests/unit/WeekendLeaveRequest.test.ts`.

Сбой БД при чтении `GET /admin/roster` и `GET /admin/leave-requests` → `500 INTERNAL_ERROR` без текста ошибки БД, причина — в серверном логе (BE-80). Тест — `backend/tests/api/boardingReadErrors.test.ts`.

Отметки «уехал / не уехал» только добавляются: исправление — новая запись, прежние не меняются (BE-285). `GET /admin/roster` отдаёт поле `departure` (`departed`, `markedAt`, `markedByName`) — последнюю отметку за сегодняшний московский день. В журнал пишутся `BOARDING_DEPARTURE_MARKED` (без имени и id ученика) и `BOARDING_DEPARTURES_EXPORTED` (применённый период, класс и число строк).

### 2.14а. Модуль уведомлений (`/api/notifications`, BE-176)
Реализация: [notificationRoutes.ts](../backend/src/presentation/routes/notificationRoutes.ts) | [NotificationController.ts](../backend/src/presentation/controllers/NotificationController.ts)

Список уведомлений текущего пользователя, все роли. Владелец — только из JWT: чужие уведомления не видит и не меняет ни одна роль.

| Метод | Путь | Ответ `data` | Коды |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications?limit=&offset=` | `{ notifications: Notification[], unreadCount: int }` — новые сначала; `unreadCount` — по всему списку | `200`, `400` (`limit` 1…100, по умолчанию 50; `offset` 0…1000000), `401` |
| `PATCH` | `/api/notifications/:notificationId/read` | `Notification` с `isRead: true`; повтор — тот же ответ | `200`, `400` (не UUID), `401`, `404` (нет такого или чужое — ответ одинаковый), `429` |
| `PATCH` | `/api/notifications/read-all` | `{ updatedCount: int }`; повтор — `0` | `200`, `401`, `429` |

Тела у `PATCH` нет. Лимит записи общий — 30 запросов в минуту на пользователя. Последняя страница — когда записей меньше `limit`; при новых уведомлениях страницы сдвигаются, поэтому записи объединяются по `id`.

Поля `Notification` совпадают с `FormattedNotification` во Flutter:

| Поле | Тип | Описание |
| :--- | :--- | :--- |
| `id` | string (UUID) | |
| `type` | string | `DEADLINE_ALERT`, `SCHEDULE_CHANGE`, `LEAVE_DECISION`; список может расширяться |
| `title`, `body` | string | Готовый текст на русском |
| `priority` | `"normal"` / `"urgent"` | `urgent` — дедлайн через 2 часа |
| `hoursRemaining` | int / null | `24` или `2` у дедлайна (на момент создания), иначе `null` |
| `receivedAt` | string (ISO 8601, UTC) | Время создания |
| `payload` | object | Всегда `type`. Дедлайн: `deadlineId`, `hoursRemaining`, `title`, `dueDate`, `subject` (может отсутствовать или быть `null`). Замена: `lessonId`, `subject`, `date` (`YYYY-MM-DD`), `startTime` (`HH:MM`), `room`, у учителя ещё `groupName`. Выезд: `leaveRequestId`, `decision` (`APPROVED` / `REJECTED`) |
| `isRead` | bool | |

Что попадает в список:
- **Дедлайны** — напоминания за 24 и 2 часа, владельцу дедлайна.
- **Замена учителя** — действующим ученикам класса, новому и снятому учителю; о прошедших уроках — никому. Возврат основного учителя уведомляет так же. Повтор с тем же учителем (например, правка комментария) не уведомляет. Имя учителя и комментарий к замене в текст не входят.
- **Решение по заявке на выезд** — ученику, в том числе при автоматическом отклонении просроченной (BE-219).

Настройки `deadlineNotifications` и `scheduleNotifications`: выключено — запись не создаётся. `pushEnabled` на список не влияет, только на push; для решений по выезду настройки нет. Сбой записи не отменяет замену или решение и остаётся в серверном логе; напоминание о дедлайне повторит следующий тик. Срок хранения — `NOTIFICATION_RETENTION_DAYS` (90 дней). Тесты — `backend/tests/api/notifications.test.ts`, `backend/tests/api/notificationSources.test.ts`.

### 2.15. Матрица «роль × эндпоинт» для STAFF (BE-24a…e)

Доступ сотрудника (STAFF) открывается по модулям задачами BE-24a…e; каждая добавляет сюда строку. Общий abuse-тест — `backend/tests/api/staffAccess.test.ts`.

| Модуль | Эндпоинты | STUDENT | TEACHER | STAFF | ADMIN / SUPERADMIN | Задача |
| --- | --- | --- | --- | --- | --- | --- |
| Заявки | `GET /api/requests/active`, `GET /api/requests/type/:type` | 403 | 403 | 200 | 200 | BE-24b |
| Заявки | `GET /api/requests/assigned`, `PATCH /api/requests/:id/status` (только `status`, `notes`) | 403, даже исполнителю | 403, даже исполнителю | 200 (статус — любая заявка) | 200 | BE-24b, BE-187 |
| Заявки | `GET /api/requests/:id/comments` | только своей заявки, иначе 404; без имён | только своей заявки, иначе 404; без имён | 200 | 200 | BE-131 |
| Заявки (admin-web) | STAFF входит в панель и видит только «Заявки»: `GET /api/requests/active` + `PATCH /api/requests/:id/status`; `/api/admin/requests*` ему закрыт | вход закрыт | вход закрыт | только очередь | все разделы | BE-76 |
| Заявки | удаление заявки | маршрута нет | маршрута нет | маршрута нет | маршрута нет | BE-24b |
| Пансион | `GET /api/boarding/admin/roster`, `GET /api/boarding/admin/leave-requests`, `PATCH /api/boarding/admin/leave-requests/:id/status`, `GET`/`POST /api/boarding/admin/departures[/export]` | 403 | 403 | 200 | 200 | BE-24a, BE-83, BE-285 |
| Пансион (ученик) | `POST /api/boarding/check-in`, `POST /api/boarding/leave-request` | 200 | 403 | 403 | 403 | BE-78 |
| Пансион (свои заявления) | `GET /api/boarding/my-leave-requests` | 200 | 403 | 403 | 403 | BE-306 |
| Расписание (чтение) | `GET /api/schedule/user/:userId/:date`, `GET /api/schedule/:groupId[/:date]` | своё и учителей / 403 | 200 | 200, уроки без ДЗ | 200 | BE-24e, BE-96 |
| Объявления (чтение) | `GET /api/announcements`, `GET /api/announcements/category/:category` | 200 | 200 | 200 | 200 | BE-24e |
| Расписание, объявления (изменение) | только `/api/admin/schedules*`, `/api/admin/announcements*`; в `/api/schedule` и `/api/announcements` мутирующих маршрутов нет (404) | 403 | 403 | 403 | 200 | BE-24e |
| Дома | `POST /api/houses/award` (`GET /api/houses/standings` — любая роль) | 403 | 200 | 200 | 200 | BE-24d |
| Столовая (меню) | `GET /api/admin/canteen/menu/:date`, `POST /api/admin/canteen/menu`, `POST/PUT/DELETE /api/admin/canteen/items[/:id]`, `POST /api/admin/canteen/copy-week`; мутации пишутся в аудит | 403 | 403 | 200 | 200 | BE-24c |
| Админка, кроме столовой | остальные `/api/admin/*` (дашборд, аудит, заявки, отзывы, предметы, расписание, объявления, импорт оценок, реестр пансиона) | 403 | 403 | 403 | 200 | BE-24c |
| Дедлайны | `POST /api/deadlines/check-alerts`; чужие дедлайны | 403 / нет доступа | 403 / нет доступа | 403 / нет доступа | 200 / нет доступа | abuse-тест |
| Управление пользователями | `/api/admin/users*` | 403 | 403 | 403 | 200 (ADMIN/SUPERADMIN — только SUPERADMIN) | abuse-тест |

---

## 3. Ключевые интерфейсы и контракты

### 3.1. Интерфейсы репозиториев ядра (TypeScript)
Расположение: [backend/src/domain/repositories/](../backend/src/domain/repositories)

```typescript
export interface IUserRepository {
  findById(id: string): Promise<Result<User | null>>;
  findByIdWithSession(id: string, sessionId: string): Promise<Result<UserWithSession | null>>; // для sessionGuard, один запрос (BE-164)
  findByEmail(email: string): Promise<Result<User | null>>;
  findByRole(role: Role): Promise<Result<User[]>>;
  save(user: User): Promise<Result<void>>; // создание учётки
  update(id: string, changes: UserChanges, expectedRole?: Role): Promise<Result<User>>; // только переданные поля (BE-139)
  // expectedRole — роль, по которой проверены права; сверяется под FOR UPDATE (BE-180)
  updatePassword(user: User, expectedRole?: Role, own?: OwnPasswordChange): Promise<Result<void>>;
  setActive(id: string, isActive: boolean, expectedRole?: Role): Promise<Result<void>>;
  delete(id: string, expectedRole?: Role): Promise<Result<void>>;
  // … findAll, countByRole, findPasswordHashes, purgeDeletedBefore, findClassStudentIds (BE-176)
}

export interface IScheduleRepository {
  getScheduleByGroup(groupId: string): Promise<Result<Schedule | null>>;
  getScheduleByDate(groupId: string, date: Date): Promise<Result<Schedule | null>>;
  getScheduleByUserId(userId: string, date: Date): Promise<Result<Schedule | null>>;
  getLessonsByTeacher(teacherId: string, date: Date): Promise<Result<Lesson[]>>;
  findById(id: string): Promise<Schedule | undefined>; // сбой хранилища — исключение
  createIfAbsent(schedule: Schedule): Promise<Result<Schedule>>; // атомарно (BE-171)
  getAll(): Promise<Result<Schedule[]>>;
  save(schedule: Schedule): Promise<Result<void>>;
  // Правки одного урока (BE-169): проверка и запись в одной транзакции, правки одной даты идут по одной
  addLesson(scheduleId: string, lesson: Lesson, check: LessonCheck): Promise<Result<void>>;
  substituteTeacher(lessonId: string, scheduleId: string | undefined, substitute: LessonSubstitution): Promise<Result<Lesson>>;
  deleteLesson(scheduleId: string, lessonId: string): Promise<Result<{ subject: string }>>;
  updateHomework(lessonId: string, description: string | null): Promise<Result<void>>; // BE-256
}

export interface IDeadlineRepository {
  getByUser(userId: string): Promise<Result<Deadline[]>>;
  findById(id: string): Promise<Deadline | undefined>; // сбой хранилища — исключение
  getPendingDeadlines(): Promise<Result<Deadline[]>>; // все PENDING неудалённых пользователей, для уведомлений
  save(deadline: Deadline): Promise<Result<void>>;
  updateStatus(deadline: Deadline): Promise<Result<void>>; // только статус и время выполнения (BE-256); нет строки у владельца — DEADLINE_NOT_FOUND
}

// Список уведомлений (BE-176); настройки уведомлений — INotificationRepository
export interface IUserNotificationRepository {
  saveMany(notifications: NewUserNotification[], createdAt: Date): Promise<Result<number>>; // повторы dedupeKey пропускаются
  getPage(userId: string, page: NotificationPageQuery): Promise<Result<NotificationPage>>;
  markRead(id: string, userId: string, readAt: Date): Promise<Result<UserNotification | null>>; // null — нет у этого пользователя
  markAllRead(userId: string, readAt: Date): Promise<Result<number>>;
  deleteOlderThan(cutoff: Date): Promise<Result<number>>;
}

export interface IRatingRepository {
  getByTeacher(teacherId: string): Promise<Result<Rating[]>>;
  save(rating: Rating): Promise<Result<Rating>>; // повторная оценка обновляет прежний отзыв, id и статус сохраняются (BE-163)
  update(rating: Rating): Promise<Result<void>>; // не совпала версия — RATING_CONFLICT
  getAll(): Promise<Result<Rating[]>>;
  getById(id: string): Promise<Result<Rating | null>>;
  delete(id: string): Promise<Result<void>>; // нет отзыва — RATING_NOT_FOUND
  deleteOlderThan(cutoff: Date): Promise<Result<number>>; // число удалённых
}
```

### 3.2. Клиентские модели данных (Dart / Flutter)
Расположение: [flutter/lib/models/api_models.dart](../flutter/lib/models/api_models.dart)

- `User`: Поля `id`, `email`, `firstName`, `lastName`, `middleName`, `role` (`UserRole`), `isActive`, `groupName`, `birthDate`, `phone`, `telegram`, `showPhone`, `showTelegram`, `vkId`.
- `Lesson`: Поля `id`, `subject`, `teacherId`, `teacherName`, `startTime`, `endTime`, `room`, `floor`, `hasHomework`, `homeworkDescription`; `substitutionComment` (комментарий к замене) получают только `TEACHER`, `ADMIN` и `SUPERADMIN`; у `STUDENT` и `STAFF` поля в ответе нет (BE-213). `hasHomework` и `homeworkDescription` получают все, кроме `STAFF` (BE-96).
- `Schedule`: Поля `id`, `groupId`, `date`, `List<Lesson> lessons`.
- `Deadline`: Поля `id`, `title`, `description`, `dueDate` (`null` — без срока), `userId`, `status` (`DeadlineStatus`), `subject`, `createdAt`, `completedAt`.
- `Rating`: Поля `id`, `teacherId`, `studentId`, `rate` (double), `comment`, `createdAt`.
- `Story`: Поля `id`, `title`, `description`, `imageUrl`, `videoUrl`, `musicUrl`, `viewed`, `viewedBy` (только свой id), `viewCount` (TEACHER, ADMIN, SUPERADMIN), `linkUrl`, `linkText`.
- `CanteenMenu`: Поля `id`, `date`, `mealType` (`MealType`), `List<CanteenMenuItem> items`.
- `SupportRequest`: Поля `id`, `title`, `description`, `type` (`RequestType`), `priority`, `status`, `creatorId`, `creatorName`, `assigneeId`, `assigneeName`, `roomId`. `creatorId: ""` — учётка создателя стёрта (BE-68): поле остаётся строкой ради установленных APK; `title` такой заявки — «Текст удалён», `description` пустое.

---

## 4. Обработка граничных ситуаций (Edge Cases) и ошибки

| HTTP Статус | Ситуация в системе | Поведение Backend | Поведение Flutter Client |
| :--- | :--- | :--- | :--- |
| **`400 Bad Request`** | Ошибка валидации Zod (пустой пароль, невалидный email, формат даты) | Возвращает JSON со списком некорректных полей `details` | Подсвечивает конкретное текстовое поле красной подсказкой |
| **`401 Unauthorized`** | JWT токен отсутствует, подделан или истек (срок 7 дней) | Возвращает `error.code: "UNAUTHORIZED"` | Перехватчик `Dio Interceptor` сбрасывает токен в `SharedPreferences` и редиректит на `LoginScreen` |
| **`403 Forbidden`** | У пользователя нет прав по RBAC (например, ученик пытается модерировать сторис, смотреть расписание другого ученика или читать список активных заявок) | Возвращает `error.code: "AUTHZ_ERROR"`; каждый ответ `403` пишется в серверный лог строкой `[ACCESS_DENIED]` с `userId`, ролью, методом и путём, без тела и query (BE-95), в том числе при обязательной смене пароля и при обрыве соединения до или после отказа (BE-191, BE-227) | Показывает `SnackBar` с предупреждением «Недостаточно прав» |
| **`403 Forbidden`** (CORS) | `Origin` запроса не входит в `ALLOWED_ORIGINS`, в том числе preflight `OPTIONS` (`infrastructure/config/cors.ts`, BE-223) | `error.code: "CORS_FORBIDDEN"`, без `Access-Control-Allow-Origin`; в логе — строка `CORS blocked origin`, а не `[ACCESS_DENIED]` | Не касается: мобильное приложение не шлёт `Origin` |
| **`404 Not Found`** | Запрошен несуществующий ресурс (аудитория, расписание на выходной день) | Возвращает `error.code: "NOT_FOUND"` | Отображает плейсхолдер «Расписание на этот день отсутствует» |
| **`409 Conflict`** | Коллизия версий OCC при рейтинге преподавателя | Откат транзакции, ответ `error.code: "CONCURRENCY_CONFLICT"` | Повторный тихий запрос актуальных данных и предложение обновить оценку |
| **`400 Bad Request`** (тело) | Тело с `Content-Type: application/json` не разбирается как JSON | `error.code: "INVALID_JSON"`, текст исключения парсера не отдаётся (`errorHandlerMiddleware`) | Отдельной обработки нет |
| **`400 Bad Request`** (вложенность) | В теле JSON больше 20 вложенных объектов и массивов (`MAX_BODY_DEPTH`, `presentation/middleware/sanitizationMiddleware.ts`, BE-222) | `error.code: "BODY_TOO_DEEP"` | Отдельной обработки нет; клиенты таких тел не формируют |
| **`400 Bad Request`** (адрес) | NUL-байт (`%00`) в пути или query, битая кодировка пути (`%ZZ`) | `error.code: "INVALID_URL"` (`presentation/middleware/malformedUrlMiddleware.ts`, BE-145) | Ошибка запроса; клиенты таких адресов не формируют |
| **`400 Bad Request`** (параметры чтений) | Дата в пути или `?date=` — не существующая `YYYY-MM-DD`; `:id` в `/users/:id/profile`, `/schedule/user/:userId/:date`, `/requests/:id/status`, `/requests/:id/comments` — не UUID; этаж — не целое | `error.code: "VALIDATION_ERROR"` до обращения к БД (`domain/validation/readParamsSchemas.ts`, BE-145). Пустой `?date=` — как отсутствующий | Ошибка запроса |
| **`413 Payload Too Large`** | Тело запроса больше 1 МБ: nginx `client_max_body_size 1m`, express `JSON_BODY_LIMIT = "1mb"` (`presentation/middleware/jsonBodyParser.ts`) | За nginx — ответ nginx; напрямую в express — `error.code: "PAYLOAD_TOO_LARGE"` | Отдельной обработки нет |
| **`429 Too Many Requests`** | Превышен лимит запросов Rate Limiter (брутфорс авторизации, спам заявками). Общий лимит: 100 в минуту на пользователя, без действительного токена — 300 в минуту на IP (BE-240); вход в него не входит, у него свои лимиты (BE-245) и потолок 3000 в минуту на IP (BE-248) | Заголовок `Retry-After` (секунды до сброса окна), `error.code: "RATE_LIMIT_EXCEEDED"`, сообщение о превышении лимита | Блокирует кнопку отправки на указанное время с таймером |
| **`500 Internal Error`** | Падение пула соединений БД или необработанное исключение | Логирование в консоль/файл; клиенту — `{ code: "INTERNAL_ERROR", message: "Internal server error" }` без текста исключения | Отображает экран «Ошибка связи с сервером гимназии. Попробуйте позже». Сбой хранилища, который use case вернул как `STORAGE_FAILURE` (`backend/src/shared/storageFailure.ts`), тоже даёт этот ответ, а не `400`/`404`: `/users/*` (BE-140), `/boarding/*`, `/houses/*`, `/requests/*` и `PATCH /admin/requests/:id` (BE-141), `/schedule/*`, `/grades/*` и `POST /admin/grades/import` (BE-142; неверная дата или `period` не строкой — `400`), `/announcements/*`, `/canteen/*`, `/rooms/*`, `/stories/*`, `/ratings` (BE-143), `/admin/*` (BE-144) |
| **Сеть недоступна** | Отсутствие интернета у клиента | Запрос не доходит | `DioException.connectionTimeout`: Flutter показывает offline-баннер |
