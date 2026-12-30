# Спецификация базы данных PostgreSQL (Database Reference)

В данном документе приведено детальное описание схемы реляционной базы данных **PrimakovApp** (PostgreSQL 14+), всех таблиц, столбцов, типов данных, индексов, внешних ключей и хронологии миграций.

---

## 1. Общие принципы проектирования БД

- **СУБД**: PostgreSQL 14+
- **Стратегия первичных ключей**: Использование UUIDv4 (`gen_random_uuid()` / `uuid_generate_v4()`) для всех основных сущностей (гарантирует уникальность в распределенных средах, устраняет коллизии при сидинге).
- **Временные метки**: `timestamptz` (timestamp with time zone) для всех дат создания и обновления.
- **Мягкое удаление (Soft Deletes)**: Поле `deleted_at timestamptz NULL` в таблицах `users`, `stories`, `announcements`. Записи никогда не удаляются физически из соображений аудита и сохранения целостности FK.
- **Оптимистическая блокировка (OCC)**: Целочисленный счетчик `version` в таблице `ratings` для предотвращения race condition при конкурентных обновлениях.
- **Анонимизация**: Внутреннее поле `ip_hash` (SHA-256) в таблице `ratings` предотвращает накрутку оценок учителей без сохранения персональных данных ученика.

---

## 2. Словарь таблиц и схема данных

### 2.1. Таблица `users` (Пользователи)
Основная таблица учетных записей учащихся, преподавателей и администраторов гимназии.
Миграции: `001_CreateUsersTable.sql`, `001a_AddGroupNameToUsers.sql`, `008_AddDeletedAtToUsers.sql`, `018_AddAvatarAndTwoFactorToUsers.sql`, `025_AddUserProfileFields.sql`, `051_RemoveExternalAvatars.sql`, `074_AddUserMiddleName.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Уникальный идентификатор пользователя |
| `email` | `VARCHAR(255)` | Нет | `UNIQUE` | Корпоративный или персональный email |
| `password_hash`| `VARCHAR(255)` | Нет | — | Хеш пароля (bcrypt, 10 раундов) |
| `must_change_password` | `BOOLEAN` | Нет | `FALSE` | Пароль выдан администрацией, при входе его нужно сменить (ACC-01, миграция 030) |
| `password_changed_at` | `TIMESTAMPTZ` | Да | — | Последняя смена или сброс пароля; токены с более старой версией пароля (`pv`) отклоняются |
| `temp_password_expires_at` | `TIMESTAMPTZ` | Да | — | Срок действия временного пароля (7 дней с выдачи) |
| `first_name` | `VARCHAR(100)` | Нет | — | Имя пользователя |
| `last_name` | `VARCHAR(100)` | Нет | — | Фамилия пользователя |
| `middle_name` | `VARCHAR(100)` | Да | `NULL` | Отчество (BE-304); при мягком удалении стирается сразу |
| `role` | `VARCHAR(20)` | Нет | `CHECK in ('STUDENT', 'TEACHER', 'STAFF', 'ADMIN', 'SUPERADMIN')` (`STAFF` — миграция `035`; на томе из `init.sql` — enum `user_role`) | Роль в системе для RBAC |
| `group_name` | `VARCHAR(50)` | Да | `NULL` | Название учебного класса (например, `10A`), только для учеников |
| `is_active` | `BOOLEAN` | Нет | `DEFAULT true` | Флаг активности учетной записи |
| `vk_id` | `VARCHAR(100)` | Да | `NULL` | Идентификатор профиля VK для будущей интеграции |
| `avatar_url` | `TEXT` | Да | `NULL` | Фото профиля: `data:image/png\|jpeg\|webp\|gif;base64,…` до 200 000 символов, внешние ссылки запрещены (BE-184) |
| `birth_date` | `DATE` | Да | `NULL` | Дата рождения пользователя (для именинников и возраста) |
| `phone` | `VARCHAR(50)` | Да | `NULL` | Контактный номер телефона |
| `telegram` | `VARCHAR(100)` | Да | `NULL` | Telegram username (@username) для быстрой связи |
| `show_phone`, `show_telegram` | `BOOLEAN` | Нет | `DEFAULT false` | Показывать ли телефон и Telegram другим вошедшим пользователям; меняет только владелец (BE-307) |
| `two_factor_enabled` | `BOOLEAN` | Нет | `DEFAULT false` | Флаг двухфакторной аутентификации |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата и время регистрации |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата и время последнего обновления профиля |
| `deleted_at` | `TIMESTAMPTZ` | Да | `NULL` | Метка мягкого удаления |

#### Таблица `user_activity_days` (Дни с заходом, BE-297)
- `user_id` (UUID, FK → `users`, CASCADE), `day` (DATE, по Москве); ключ `(user_id, day)`, индекс `idx_user_activity_days_day (day)`.
- Пишется при входе и вместе с `user_sessions.last_active`; времени и адресов страниц нет. Старше 400 дней удаляет `DataRetentionWorker`.

#### Таблица `user_sessions` (Сессии входа, BE-164)
Миграция: `053_CreateUserSessions.sql`. IP и сам `User-Agent` не хранятся.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор сессии, он же `jti` токена |
| `user_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Владелец |
| `device` | `VARCHAR(100)` | Нет | — | Подпись из известных значений, например `Chrome, Windows` |
| `platform` | `VARCHAR(20)` | Нет | — | `iOS`, `Android`, `Windows`, `macOS`, `Linux` или `unknown` |
| `created_at` | `TIMESTAMPTZ` | Нет | — | Время входа |
| `last_active` | `TIMESTAMPTZ` | Нет | — | Последняя активность, точность — 5 минут |
| `expires_at` | `TIMESTAMPTZ` | Нет | — | Окончание, 7 дней от входа |
| `revoked_at` | `TIMESTAMPTZ` | Да | `NULL` | Когда сессию закрыли |

*Индексы*: `idx_user_sessions_user (user_id)`. Активных строк на пользователя не больше 20. Истёкшие и закрытые раз в сутки удаляет `DataRetentionWorker`.

---

### 2.2. Таблица `schedules` (Заголовки расписаний)
Связывает расписание на конкретную дату с индивидуальным учеником или учебной группой.
Миграции: `002_CreateSchedulesTable.sql`, `045_AddScheduleAndMenuUniqueness.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор дня расписания |
| `user_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE CASCADE` | Владелец индивидуального расписания (ученик/учитель) |
| `group_id` | `VARCHAR(50)` | Да | `NULL` | Fallback-идентификатор класса (например, `10A`) |
| `date` | `DATE` | Нет | — | Календарная дата уроков (YYYY-MM-DD) |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата создания записи |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата модификации |

*Индексы*: `CREATE UNIQUE INDEX uq_schedules_group_date ON schedules(group_id, date);` — одно расписание класса на день (BE-171). `idx_schedules_user_date (user_id, date)` есть только на томе из старого `init.sql`.

---

### 2.3. Таблица `lessons` (Уроки / Занятия)
Конкретные уроки, входящие в расписание дня.
Миграции: `002a_CreateLessonsTable.sql`, `015_AddHomeworkDescriptionToLessons.sql`, `038_AddLessonTeacherForeignKey.sql`, `077_WidenLegacyLessonColumns.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор занятия |
| `schedule_id` | `UUID` | Нет | `REFERENCES schedules(id) ON DELETE CASCADE` | Ссылка на день расписания |
| `subject` | `VARCHAR(100)`| Нет | — | Название предмета (например, `Алгебра`) |
| `teacher_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL`, индекс `idx_lessons_teacher` (`038`) | Преподаватель, ведущий занятие; `NULL` — учётка учителя окончательно удалена (в API `teacherId: ""`) |
| `start_time` | `TIME` | Нет | — | Время начала урока (например, `08:30:00`) |
| `end_time` | `TIME` | Нет | — | Время окончания урока (например, `09:15:00`) |
| `room_id` | `UUID` | Да | `REFERENCES rooms(id)` | Ссылка на аудиторию кампуса |
| `room_number` | `VARCHAR(20)` | Да | — | Строковый номер аудитории (денормализация для скорости) |
| `has_homework`| `BOOLEAN` | Нет | `DEFAULT false` | Флаг наличия домашнего задания |
| `homework_description` | `TEXT` | Да | `NULL` | Полная формулировка домашнего задания |
| `substitution_comment` | `VARCHAR(1000)` | Да | `NULL` | Комментарий администратора к текущей замене учителя; виден только учителям и администрации (BE-213, миграция `046`) |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата фиксации урока |

#### Таблица `lessons_archive`
Уроки из дублей расписаний, которые при слиянии миграцией `045` пересеклись по времени с оставленными (или имели неразбираемое время). Приложение таблицу не читает. Столбцы: `id` (прежний id урока), `kept_schedule_id`, `group_id`, `date`, `lesson` (`JSONB`, строка `lessons`), `archived_at`.

---

### 2.4. Таблица `deadlines` (Дедлайны по заданиям)
Индивидуальный трекер учебных задач учащегося.
Миграции: `003_CreateDeadlinesTable.sql`, `054_AddDeadlineSourceLesson.sql`, `073_AllowDeadlinesWithoutDueDate.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор дедлайна |
| `user_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Создатель / исполнитель дедлайна |
| `title` | `VARCHAR(255)`| Нет | — | Заголовок учебного задания |
| `description` | `TEXT` | Да | — | Детали и критерии сдачи |
| `subject` | `VARCHAR(100)`| Да | — | Привязка к школьному предмету |
| `due_date` | `TIMESTAMPTZ` | Да | — | Дата и время сдачи; `NULL` — без срока (BE-302) |
| `status` | `VARCHAR(20)` | Нет | `CHECK in ('PENDING', 'COMPLETED', 'OVERDUE')` | Текущий статус выполнения |
| `completed_at`| `TIMESTAMPTZ` | Да | `NULL` | Момент фактической отметки выполнения |
| `source_lesson_id` | `UUID` | Да | `REFERENCES lessons(id) ON DELETE SET NULL` | Урок, из ДЗ которого создан дедлайн (BE-153); `NULL` — создан вручную или урок удалён |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата постановки |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата обновления |

*Индексы*: `CREATE INDEX idx_deadlines_user_status ON deadlines(user_id, status);`, `CREATE UNIQUE INDEX uq_deadlines_source_lesson_user ON deadlines(source_lesson_id, user_id) WHERE source_lesson_id IS NOT NULL;`

---

### 2.5. Таблица `ratings` (Анонимный рейтинг учителей)
Оценки преподавателей с защитой от флуда и оптимистической блокировкой.
Миграции: `004_CreateRatingsTable.sql`, `013_AddCommentToRatings.sql`, `036_AddRatingStatus.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор оценки |
| `teacher_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Оцениваемый преподаватель |
| `user_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` | ID ученика; в API — только `SUPERADMIN` в `/api/admin/ratings` (BE-57) |
| `value` | `INTEGER` | Нет | `CHECK (value BETWEEN 1 AND 5)` | Оценка по шкале от 1 до 5 |
| `comment` | `TEXT` | Да | `NULL` | Текстовый отзыв об уроке |
| `version` | `INTEGER` | Нет | `DEFAULT 1` | Поле версионирования для OCC |
| `ip_hash` | `VARCHAR(64)` | Да | — | SHA-256 хеш IP-адреса отправителя |
| `status` | `VARCHAR(20)` | Нет | `DEFAULT 'APPROVED'`, `CHECK in ('APPROVED', 'HIDDEN', 'PENDING')` (`036`) | Статус модерации; в `GET /api/ratings` попадают только `APPROVED` |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время отправки отзыва |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время изменения отзыва |

*Индексы*: `CREATE INDEX idx_ratings_teacher ON ratings(teacher_id);`, `idx_ratings_user ON (user_id)` (`039`).

---

### 2.6. Таблицы `stories`, `story_views` и `story_likes` (Истории, просмотры, лайки)
Медиа-новости гимназии, трекер просмотров и лайки.
Миграции: `006_CreateStoriesTable.sql`, `011_SeedStories.sql`, `012_CreateStoryViewsTable.sql`, `016_AddLinkFieldsToStories.sql`, `017_SeedNewStoriesFixed.sql`, `060_CreateStoryLikes.sql`, `061_AddMusicToStories.sql`.

#### Таблица `stories`
| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор сторис |
| `title` | `VARCHAR(255)`| Нет | — | Заголовок новости |
| `description` | `TEXT` | Да | — | Описание новости |
| `content` | `TEXT` | Да | `NULL` | Полный контент истории (совместимость) |
| `image_url` | `TEXT` | Да | — | Ссылка на CDN с изображением |
| `video_url` | `TEXT` | Да | — | Ссылка на видеофайл |
| `music_url` | `TEXT` | Да | `NULL` | Трек, который звучит при просмотре: https-ссылка (`061`); `NULL` — без музыки |
| `link_url` | `VARCHAR(500)`| Да | — | Внешняя гиперссылка кнопки действия |
| `link_text` | `VARCHAR(100)`| Да | `DEFAULT 'Подробнее'` | Текст на кнопке действия |
| `author` | `VARCHAR(255)`| Да | — | Текстовая подпись автора/кафедры |
| `author_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` | Создатель (администратор/пресс-служба) |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата публикации |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата обновления истории |
| `expires_at` | `TIMESTAMPTZ` | Да | — | Дата автоскрытия истории |
| `deleted_at` | `TIMESTAMPTZ` | Да | `NULL` | Мягкое удаление |

#### Таблица `story_views`
| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор просмотра |
| `story_id` | `UUID` | Нет | `REFERENCES stories(id) ON DELETE CASCADE` | Ссылка на сторис |
| `user_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Ссылка на просмотревшего пользователя |
| `viewed_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата и время просмотра |

Строки добавляет только отметка просмотра (`markAsViewed`); правка сторис просмотры не меняет (BE-160). Просмотр удалённой сторис не пишется, даже если её удалили между чтением и записью (BE-216). Чей это просмотр, API не раскрывает: клиент видит только свой, учителя и администрация — ещё и общее число (BE-97).

#### Таблица `story_likes`
| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `story_id` | `UUID` | Нет | `REFERENCES stories(id) ON DELETE CASCADE` | Ссылка на сторис |
| `user_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Кто поставил лайк |
| `liked_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Когда поставлен |

Первичный ключ — `(story_id, user_id)`: один лайк от пользователя. Снятый лайк удаляется из таблицы. Лайки мягко удалённых учёток не считаются и не показываются, при окончательном удалении стираются каскадом. Имена поставивших API отдаёт только администрации (BE-265).

Правка и мягкое удаление сторис выполняются только при `deleted_at IS NULL` (BE-161, BE-179).

*Индексы*: `CREATE UNIQUE INDEX idx_story_user_view ON story_views(story_id, user_id);`, `idx_stories_author_fk ON stories(author_id)` (`039`), `idx_story_likes_user_id ON story_likes(user_id)` (`060`).

---

### 2.6а. Таблица `quotes` («Мысль дня»)
Миграции: `062_CreateQuotes.sql`, `066_AddQuoteEnglish.sql` (BE-283: английские текст и автор).

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор |
| `text` | `VARCHAR(500)` | Нет | — | Текст цитаты |
| `text_en` | `VARCHAR(500)` | Да | `NULL` | Английский текст; `NULL` — перевода нет |
| `author` | `VARCHAR(120)` | Да | `NULL` | Автор; `NULL` — не указан |
| `author_en` | `VARCHAR(120)` | Да | `NULL` | Автор по-английски |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Порядок в списке: `created_at, id` |

Удаление настоящее, не мягкое. Кому какая цитата показана, не хранится: выбор вычисляется (BE-270).

---

### 2.7. Таблица `announcements` (Объявления гимназии)
Миграции: `005_CreateAnnouncementsTable.sql`, `014_AlignAnnouncementsSchema.sql`, `064_AddAnnouncementAudience.sql` (BE-275: `audience_roles TEXT[]` и `audience_classes TEXT[]`, по умолчанию пустые, — видят все; `expires_on DATE` — последний день показа, `NULL` — без срока). `065_AddAnnouncementEnglish.sql` (BE-276: `title_en VARCHAR(255)`, `content_en TEXT`; NULL — перевода нет).

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор объявления |
| `title` | `VARCHAR(255)`| Нет | — | Заголовок объявления |
| `description` | `TEXT` | Да | — | Краткое резюме |
| `content` | `TEXT` | Нет | — | Полный текст объявления |
| `image_url` | `TEXT` | Да | — | Иллюстрация |
| `date` | `DATE` | Нет | `DEFAULT CURRENT_DATE` | Дата события |
| `category` | `VARCHAR(100)`| Нет | — | Категория события (События, Кампус, Лига Домов и др.) |
| `author_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` (`052`) | Автор объявления; `NULL` — учётка стёрта |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время публикации |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время обновления объявления |
| `deleted_at` | `TIMESTAMPTZ` | Да | `NULL` | Мягкое удаление |

*Индексы*: `idx_announcements_author_fk ON (author_id)` (`039`).

---

### 2.8. Таблица `rooms` (Аудитории кампуса)
Справочник помещений гимназии для расписания и сервисных заявок.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор аудитории |
| `number` | `VARCHAR(20)` | Нет | `UNIQUE (building, number)` (`059`) | Номер кабинета (например, `304`, `А-12`) |
| `name` | `VARCHAR(100)`| Да | — | Название (например, `Лаборатория физики`) |
| `building` | `VARCHAR(50)` | Нет | `DEFAULT 'Main'` | Корпус (`Main`, `A`, `B`) |
| `floor` | `INTEGER` | Нет | `CHECK (floor BETWEEN -1 AND 6)` | Номер этажа |
| `capacity` | `INTEGER` | Да | — | Вместимость учащихся |
| `latitude` | `DECIMAL(10,8)`| Да| — | Гео-координата для карты кампуса |
| `longitude` | `DECIMAL(11,8)`| Да| — | Гео-координата для карты кампуса |
| `description` | `TEXT` | Да | — | Оснащение (проектор, интерактивная доска) |
| `is_active` | `BOOLEAN` | Нет | `DEFAULT true` | Доступность для занятий |
| `name_en`, `block` | `VARCHAR` | Да | — | Английское название, блок корпуса |
| `type` | `VARCHAR(20)` | Да | `CHECK` по списку типов | Назначение помещения |
| `access` | `VARCHAR(10)` | Нет | `DEFAULT 'all'`, `all` / `staff` | `staff` ученику не отдаётся |
| `map_key`, `map_version_id` | `VARCHAR(64)`, `UUID` | Да | FK → `map_versions`, `ON DELETE SET NULL` | Помещение на опубликованном плане |
| `verification` | `VARCHAR(10)` | Нет | `DEFAULT 'unverified'` | Подтверждён ли кабинет утверждёнными данными |
| `source` | `VARCHAR(10)` | Нет | `DEFAULT 'manual'` | `manual`, `registry`, `plan` — кто ведёт запись |
| `is_demo` | `BOOLEAN` | Нет | `DEFAULT false` | Кабинет с демонстрационного плана, отдаётся только при `DEMO_MODE=true` |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата занесения в реестр |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата обновления |

Столбцы после `is_active` добавлены миграцией `059_AddIndoorMaps.sql`.

#### Планы этажей: `map_versions`, `map_publications`, `floor_plans`
Миграция: `059_AddIndoorMaps.sql`. Формат данных и правила — в [campus_indoor.md](campus_indoor.md).

| Таблица | Содержимое | Ограничения |
| :--- | :--- | :--- |
| `map_versions` | Версия пакета: статус, `is_demo`, контрольная сумма, источник, `approval`, корпуса, граф проходов; для списка кабинетов — строки файла | `UNIQUE (package, checksum)`; одна `published` на пакет (частичный уникальный индекс) |
| `map_publications` | Публикации по порядку: снимок кабинетов до и после, `reverted_at` у отменённых | FK → `map_versions`, `ON DELETE CASCADE` |
| `floor_plans` | Контур, проёмы и помещения одного этажа в `JSONB` | `UNIQUE (version_id, building, level)` |

---

### 2.9. Таблица `requests` (Сервисные заявки)
Внутренняя тикетная система гимназии (IT, хозяйственная часть, клининг). Миграции: `028_CreateServiceRequestsTable.sql` и `029_SeedComprehensiveSyntheticData.sql` (столбцы переведены из enum в `VARCHAR`, FK на `rooms` снят, добавлены `sla_*` и `notes`), `041_AddRequestEnumChecks.sql` (CHECK на `type`, `status`, `priority`, BE-105), `042_DropUnusedRequestViews.sql` (удаление view `active_requests` и `service_requests`, BE-106).

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Номер тикета |
| `type` | `VARCHAR(30)` | Нет | `requests_type_check`: `IN ('IT', 'MAINTENANCE', 'CLEANING', 'OTHER')` | Тип проблемы |
| `title` | `VARCHAR(255)` (на томе из `init.sql` — `VARCHAR(200)`) | Нет | — | Краткая суть заявки |
| `description` | `TEXT` | Нет | — | Подробное описание неисправности |
| `status` | `VARCHAR(30)` | Нет | `DEFAULT 'PENDING'`, `requests_status_check`: `IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')` | Статус выполнения |
| `priority` | `VARCHAR(20)` | Нет | `DEFAULT 'MEDIUM'`, `requests_priority_check`: `IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')` | Приоритет срочности |
| `creator_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` (`052`) | Пользователь, создавший заявку; `NULL` — учётка стёрта (в API `creatorId: ""`) |
| `assignee_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` | Ответственный исполнитель |
| `room_id` | `VARCHAR(100)` | Да | без FK (аудитория строкой) | Аудитория, где возникла проблема |
| `notes` | `TEXT` | Да | — | Последняя заметка; вся история — в `request_comments` |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Время подачи заявки |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Время смены статуса |
| `completed_at`| `TIMESTAMPTZ` | Да | `NULL` | Время закрытия заявки |
| `sla_deadline_at` | `TIMESTAMPTZ` | Да | — | Срок SLA по приоритету |
| `sla_breached` | `BOOLEAN` | Нет | `DEFAULT false` | SLA нарушен. После создания поля SLA меняются только у незакрытой заявки: SLA-воркер пишет оба (`updateSla`, если приоритет не сменили после чтения), смена приоритета пересчитывает `sla_deadline_at` от `created_at`, а `sla_breached` не снимает (BE-230) |

*Индексы*: `idx_requests_room`, `idx_requests_status`, `idx_requests_priority`, `idx_requests_creator`, `idx_requests_assignee`, `idx_requests_created_at`; на томе из `init.sql` ещё `idx_requests_type`, `idx_requests_created`, `idx_requests_status_priority` и триггер `update_requests_updated_at`. Ограничения `ON DELETE` и значения по умолчанию на таком томе — из `init.sql`.

*Представлений* у `requests` нет: `active_requests` (сортировал приоритет по алфавиту) и `service_requests` из 028/029 удалены миграцией `042` (BE-106), backend читает только таблицу.

#### Таблица `request_comments` (История заметок заявки)
Миграция: `050_CreateRequestComments.sql` (BE-131). Запись добавляется одним SQL-оператором с созданием или изменением заявки.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Идентификатор записи |
| `request_id` | `UUID` | Нет | `REFERENCES requests(id) ON DELETE CASCADE` | Заявка |
| `author_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` | Автор; `NULL` — перенесено из `requests.notes` или учётка удалена |
| `text` | `TEXT` | Нет | — | Текст заметки |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Время записи (у перенесённых — `requests.updated_at`) |

*Индексы*: `idx_request_comments_request (request_id, created_at, id)`, `idx_request_comments_author (author_id)`.

---

### 2.10. Таблицы `canteen_menu` и `menu_items` (Столовая)
Миграции: `009_CreateCanteenMenuTables.sql`, `010_SeedCanteenMenu.sql`, `045_AddScheduleAndMenuUniqueness.sql`, `068_CreateDishes.sql`, `069_CreateMenuPresets.sql`.

#### Таблица `canteen_menu`
| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор меню |
| `date` | `DATE` | Нет | — | Календарная дата подачи |
| `meal_type` | `VARCHAR(30)` | Нет | `CHECK in ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK')` | Прием пищи |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время добавления меню |

*Индексы*: `CREATE UNIQUE INDEX uq_canteen_menu_date_meal ON canteen_menu(date, meal_type);` — одно меню на день и приём пищи, скрытые (`is_active = false`) тоже считаются (BE-171).

#### Таблица `canteen_menu_archive`
Скрытые меню, у которых на ту же дату и приём пищи было видимое: миграция `045` убрала их сюда, чтобы блюда не стали видны ученикам. Приложение таблицу не читает. Столбцы: `id` (прежний id меню), `kept_menu_id`, `date`, `meal_type`, `items` (`JSONB`, строки `menu_items`), `archived_at`.

#### Таблица `menu_items`
| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY` | Идентификатор блюда |
| `menu_id` | `UUID` | Нет | `REFERENCES canteen_menu(id) ON DELETE CASCADE`| Ссылка на прием пищи |
| `name` | `VARCHAR(255)`| Нет | — | Название блюда |
| `description` | `TEXT` | Да | — | Состав блюда |
| `category` | `VARCHAR(100)`| Да | — | Категория (Супы, Салаты, Горячее) |
| `calories` | `INTEGER` | Нет | `DEFAULT 0` | Калорийность (ккал) |
| `protein` | `DECIMAL(6,2)`| Да | — | Белки (г) |
| `fat` | `DECIMAL(6,2)`| Да | — | Жиры (г) |
| `carbs` | `DECIMAL(6,2)`| Да | — | Углеводы (г) |
| `weight` | `INTEGER` | Да | — | Масса порции (граммы) |
| `image_url` | `TEXT` | Да | — | Фотография готового блюда |
| `allergens` | `TEXT[]` | Нет | `DEFAULT '{}'` | Массив аллергенов (глютен, лактоза, орехи) |
| `is_vegetarian`| `BOOLEAN` | Нет | `DEFAULT false` | Вегетарианское блюдо |
| `is_vegan` | `BOOLEAN` | Нет | `DEFAULT false` | Веганское блюдо |
| `price` | `DECIMAL(8,2)`| Да | — | Цена (в рублях) |
| `display_order`| `INTEGER` | Нет | `DEFAULT 0` | Порядок отображения в меню |

---
| `dish_id` | `UUID` | Да | `REFERENCES dishes(id)` | Блюдо общего списка; остальные поля — его копия на момент составления меню (BE-290) |
| `name_en`, `description_en` | `VARCHAR(255)`, `TEXT` | Да | — | Перевод; пусто — показывается русский текст |

#### Таблица `dishes` (BE-290)
Общий список блюд: `id`, `name`, `name_en`, `description`, `description_en`, `category`, КБЖУ, `weight`, `price`, `image_url`, `is_vegetarian`, `is_vegan`, `allergens`, `archived_at`. Убранное блюдо получает `archived_at`, а не удаляется: на него ссылаются составленные меню. `uq_dishes_active_name` — название уникально среди неубранных без учёта регистра. Миграция `068` заводит блюда из уже существующих `menu_items`.

#### Таблицы `menu_presets`, `menu_preset_items`, `canteen_weeks` (BE-291, BE-292)
- `menu_presets` — готовое меню: `id`, `name` (уникально без учёта регистра), `created_at`.
- `menu_preset_items` — его блюда: `preset_id`, `day` (1 — понедельник), `meal_type`, `dish_id`, `display_order`.
- `canteen_weeks` — чем заполнена неделя: `week_start` (понедельник, уникален), `preset_id`, `is_customized` (изменена вручную). Недели с меню, но без строки здесь, составлены до появления календаря и считаются изменёнными вручную. Приложение читает только `canteen_menu` и `menu_items`.

#### Таблицы `surveys`, `survey_questions`, `survey_completions`, `survey_answers`, `survey_question_bank` (СОП, BE-295, BE-296, BE-305)
- `surveys` — опрос: `title`, `title_en`, `starts_on`, `ends_on`, `published_at` (когда результаты открыты учителям), `teacher_id` и `subject` (оба пусты — опрос обо всех преподавателях класса), `groups` (классы, которым виден опрос; пусто — всем). При удалении учётки преподавателя его опросы удаляются вместе с ответами.
- `survey_questions` — вопросы опроса: `position`, `kind` (`RATING` или `TEXT`), `text`, `text_en`.
- `survey_question_bank` — пул вопросов: `position` (порядок добавления), `kind`, `text`, `text_en`, `is_default` (входит в заготовку). С `survey_questions` не связан: вопросы копируются.
- `survey_completions` — факт прохождения: ключ `(survey_id, teacher_id, student_id)`. Времени нет намеренно.
- `survey_answers` — ответы: `question_id`, `teacher_id`, `rating` (пусто — «затрудняюсь ответить»), `comment`, `is_hidden`. Ученика, времени и номера анкеты нет намеренно.

При отправке отметки о прохождении об этом учителе переписываются заново вперемешку: иначе порядок строк и номер транзакции (`xmin`) связали бы ученика с ответами. От администратора БД с журналом WAL или резервными копиями за каждый момент это не защищает.

### 2.11. Таблица `audit_logs` (Журнал аудита действий администрации)
Миграции: `019_CreateAuditLogsTable.sql`, `037_RemoveRatingBodyFromAuditLogs.sql`, `048_RemoveBodiesFromAuditLogs.sql`, `052_AnonymisePurgedUserRecords.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор записи аудита |
| `user_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` | Администратор, выполнивший действие |
| `action` | `VARCHAR(100)`| Нет | — | Тип операции (`CREATE_USER`, `DELETE_USER`, `SUBSTITUTE_TEACHER`...) |
| `entity` | `VARCHAR(50)` | Нет | — | Затронутая сущность (`USER`, `SCHEDULE`, `SUBJECT`, `CANTEEN`...) |
| `entity_id` | `VARCHAR(100)`| Да | — | ID затронутой сущности: из URL (при удалении урока — id урока, BE-218) или созданной записи; при неудачном создании пусто, `id` из тела запроса не используется (BE-181) |
| `details` | `JSONB` | Да | — | Дополнительный контекст операции в формате JSON: метод, путь, статус ответа, id из параметров; тело запроса — только поля схемы меню для `/canteen/*`, остальные запросы пишутся без него (BE-64, `037`), из старых записей оно удалено (BE-122, `048`). `changes` — новые значения `role`, `isActive` (учётка), `status`, `priority` (заявка), `status` (отзыв), только допустимые схемой (BE-123). Из URL берутся только UUID: другой id пишется как `[invalid]` (`entity_id` пуст), путь несуществующего маршрута — `[unmatched]` (BE-124) |
| `ip_address` | `VARCHAR(45)` | Да | — | IP-адрес инициатора запроса |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время фиксации действия в аудит-логе |

*Индексы*: `idx_audit_logs_created_at`, `idx_audit_logs_user_id`, `idx_audit_logs_action`, `idx_audit_logs_entity`.

*Стирание учётки* (BE-68): в записях о человеке (`entity_id`) и о его действиях (`user_id`) `details` и `ip_address` → `NULL`; действие, время и сущность остаются.

---

### 2.12. Таблицы `subjects` и `teacher_subjects` (Справочник дисциплин и аккредитация)
Миграции: `020_CreateSubjectsAndTeacherSubjectsTable.sql`, `024_SeedStandardSubjects.sql`.

#### Таблица `subjects` (Дисциплины)
| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор дисциплины |
| `name` | `VARCHAR(150)`| Нет | `UNIQUE` | Название предмета (например, `Алгебра и начала анализа`) |
| `description` | `TEXT` | Да | — | Описание кафедры / направленности дисциплины |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата добавления дисциплины |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата изменения параметров |

#### Таблица `teacher_subjects` (Матрица закрепления преподавателей)
Связывает преподавателей со списком предметов, которые они имеют право вести в гимназии.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `teacher_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Идентификатор преподавателя |
| `subject_id` | `UUID` | Нет | `REFERENCES subjects(id) ON DELETE CASCADE` | Идентификатор учебного предмета |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Дата и время закрепления |

*Первичный ключ*: Составной `PRIMARY KEY (teacher_id, subject_id)`.  
*Индексы*: `idx_teacher_subjects_teacher`, `idx_teacher_subjects_subject`.

---

### 2.13. Таблица `system_settings` (Системные настройки)
Миграции: `021_CreateSystemSettingsTable.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `key` | `VARCHAR(100)`| Нет | `PRIMARY KEY` | Ключ параметра (например, `canteen_ordering_enabled`) |
| `value` | `JSONB` | Нет | — | Значение настройки в JSON-формате |
| `description` | `TEXT` | Да | — | Описание назначения конфигурационного параметра |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время обновления настройки |
| `updated_by` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` | Пользователь, изменивший настройку |

*Индексы*: `idx_system_settings_updated_by ON (updated_by)` (`039`).

---

### 2.14. Таблица `deadline_notifications` (Логирование отправки push-уведомлений)
Миграции: `022_CreateDeadlineNotificationsTable.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор отправленного алерта |
| `deadline_id` | `UUID` | Нет | `REFERENCES deadlines(id) ON DELETE CASCADE` | Задача, по которой отправлен пуш |
| `notification_type`| `VARCHAR(50)`| Нет | `CHECK in ('24h', '2h')` | Горизонт срабатывания алерта |
| `sent_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Момент фактической отправки уведомления |

*Ограничение уникальности*: `CONSTRAINT uq_deadline_notification_type UNIQUE (deadline_id, notification_type)`.  
*Индексы*: `idx_deadline_notifications_lookup ON (deadline_id, notification_type)`.  
*Сбой чтения журнала*: `hasNotificationBeenSent` возвращает `Result.fail`, воркер пропускает дедлайн до следующего тика — повторного пуша нет (BE-107).

#### Таблица `notification_preferences` (Настройки уведомлений)
Миграция: `044_CreateNotificationPreferences.sql` (BE-166).

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `user_id` | `UUID` | Нет | `PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE` | Владелец настроек |
| `push_enabled` | `BOOLEAN` | Нет | `DEFAULT TRUE` | Push на устройство; на список уведомлений не влияет (BE-176) |
| `deadline_notifications` | `BOOLEAN` | Нет | `DEFAULT TRUE` | О дедлайнах: и push, и запись в список |
| `schedule_notifications` | `BOOLEAN` | Нет | `DEFAULT TRUE` | О расписании: запись в список |
| `announcement_notifications` | `BOOLEAN` | Нет | `DEFAULT TRUE` | Об объявлениях |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Время изменения |

Нет строки — всё включено. Воркер дедлайнов читает те же настройки; если их не прочитать, уведомление не отправляется до следующего тика.

#### Таблица `notifications` (Список уведомлений пользователя)
Миграция: `055_CreateNotifications.sql` (BE-176).

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор |
| `user_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Получатель |
| `type` | `VARCHAR(30)` | Нет | `CHECK in ('DEADLINE_ALERT', 'SCHEDULE_CHANGE', 'LEAVE_DECISION')` | Тип |
| `title` | `VARCHAR(200)` | Нет | | Заголовок |
| `body` | `TEXT` | Нет | | Текст; без контактов, причин и ФИО других людей |
| `data` | `JSONB` | Нет | `DEFAULT '{}'` | Ссылка на сущность и поля для экрана |
| `dedupe_key` | `VARCHAR(200)` | Да | `UNIQUE (user_id, dedupe_key)` | Ключ события: повтор не записывается; `NULL` — без проверки |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Время создания, от него считается срок хранения |
| `read_at` | `TIMESTAMPTZ` | Да | | Время первого прочтения |

*Индексы*: `idx_notifications_user_created (user_id, created_at DESC, id DESC)` — страницы; `idx_notifications_user_unread (user_id) WHERE read_at IS NULL` — число непрочитанных; `idx_notifications_created (created_at)` — очистка.  
*Ключи*: дедлайн — `deadline:<id>:<24h|2h>:<срок>` (перенос срока даёт новую запись), выезд — `leave:<id заявки>`; у замены ключа нет, повтор отсекает сравнение с прежним учителем.  
*Срок хранения*: `NOTIFICATION_RETENTION_DAYS` (90 дней), `DataRetentionWorker`.

---

### 2.15. Таблица `grades` (Академическая успеваемость и оценки МЭШ)
Миграции: `026_CreateGradesTable.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор оценки; при импорте МЭШ — хеш содержания (`importedGradeId.ts`), поэтому повторный импорт не создаёт дублей (BE-148); импорт удаляет оценки, которых больше нет в ведомости (BE-204) |
| `student_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Гимназист |
| `subject_id` | `VARCHAR(255)` | Нет | — | Ключ предмета из его названия; со справочником `subjects` не связан |
| `subject_name`| `VARCHAR(255)`| Нет | — | Название дисциплины (для отчетов МЭШ) |
| `value` | `NUMERIC(3,1)` | Нет | `CHECK (value BETWEEN 2 AND 5)` | Балл оценки (от 2 до 5) |
| `weight` | `NUMERIC(3,1)`| Нет | `DEFAULT 1.0`, `CHECK (weight > 0)` | Весовой коэффициент (1 — ДЗ, 1.5 — проверочная, 2 — контрольная) |
| `date` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Дата оценки; при импорте — время импорта |
| `period` | `VARCHAR(100)` | Нет | — | Учебный период (например, `1 триместр`, `2 триместр`) |
| `topic` | `VARCHAR(255)`| Да | — | Тема проверочной/контрольной работы |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время фиксации в системе |

*Индексы*: `idx_grades_student_period ON (student_id, period)`, `idx_grades_subject ON (subject_id)`.

---

### 2.16. Таблица `house_point_transactions` (Лига Домов — транзакции баллов)
Миграции: `027_CreateHouseAndBoardingTables.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор транзакции |
| `house` | `VARCHAR(10)` | Нет | `CHECK in ('NORTH', 'SOUTH', 'EAST', 'WEST')` | Дом гимназии |
| `points` | `INTEGER` | Нет | `CHECK (points > 0)` | Количество начисленных баллов |
| `category` | `VARCHAR(50)` | Нет | `CHECK in ('ACADEMIC', 'OLYMPIAD', 'SPORTS', 'CHARITY', 'CULTURE')` | Категория достижения |
| `reason` | `TEXT` | Нет | — | Текстовое обоснование начисления; пустая строка — учётка ученика стёрта (BE-68) |
| `awarded_by` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` (`034`) | Педагог или администратор; `NULL` — учётка стёрта окончательно (BE-13) |
| `student_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` (`034`) | Ученик, лично принесший баллы |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время начисления |

*Индексы*: `idx_house_transactions_house ON (house)`, `idx_house_transactions_created_at ON (created_at DESC)`, `idx_house_transactions_awarded_by ON (awarded_by)`, `idx_house_transactions_student ON (student_id)` (`039`).

---

### 2.17. Таблица `boarding_checkins` (Вечерняя перекличка в пансионе)
Миграции: `027_CreateHouseAndBoardingTables.sql`, `049_AddCheckInCampusPresence.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор отметки |
| `student_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Ученик пансиона |
| `check_in_time`| `TIMESTAMPTZ`| Нет | `DEFAULT CURRENT_TIMESTAMP` | Время фактического чекина |
| `status` | `VARCHAR(20)` | Нет | `CHECK in ('PRESENT', 'LATE', 'ABSENT')` | Статус присутствия |
| `notes` | `TEXT` | Да | — | Заметки воспитателя или ученика |
| `campus_presence` | `VARCHAR(20)` | Нет | `DEFAULT 'UNKNOWN'`, `CHECK in ('ON_CAMPUS', 'OFF_CAMPUS', 'UNKNOWN')` | Сделана ли отметка на кампусе (BE-137); координаты не хранятся |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время создания записи |

*Индексы*: `idx_boarding_checkins_student_date ON (student_id, check_in_time DESC)`.

---

### 2.18. Таблица `weekend_leave_requests` (Заявления на выезд из пансиона на выходные)
Миграции: `027_CreateHouseAndBoardingTables.sql`, `047_AddPendingLeaveIndex.sql`, `057_AddBoardingHistoryIndexes.sql`, `058_AddLeavePendingNotice.sql`.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Идентификатор заявления |
| `student_id` | `UUID` | Нет | `REFERENCES users(id) ON DELETE CASCADE` | Ученик пансиона |
| `departure_date`| `VARCHAR(50)`| Нет | — | Планируемая дата и время выезда, строка в формате клиента (без часового пояса — московское время) |
| `return_date` | `VARCHAR(50)`| Нет | — | Планируемая дата и время возвращения, формат тот же |
| `transport_type`| `VARCHAR(50)`| Нет | `CHECK in ('PARENTS', 'PUBLIC_TRANSPORT', 'SHUTTLE')` | Способ передвижения |
| `status` | `VARCHAR(20)` | Нет | `CHECK in ('PENDING', 'APPROVED', 'REJECTED')` | Статус согласования |
| `guardian_confirmed`| `BOOLEAN`| Нет | `DEFAULT false` | Подтверждение законного представителя |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT CURRENT_TIMESTAMP` | Время подачи заявления |
| `pending_notice` | `VARCHAR(10)` | Да | `CHECK in ('DECIDED', 'EXPIRED')` | Ученик ещё не уведомлён о решении: сотрудника или автоматическом. `NULL` — досылать нечего (BE-257) |
| `expired` | `BOOLEAN` | Нет | `DEFAULT false` | Заявку закрыла система: до возвращения её не рассмотрели. В отличие от `pending_notice` не стирается (BE-306) |

*Индексы*: `idx_weekend_leave_student ON (student_id)`, частичный `idx_weekend_leave_pending_created ON (created_at DESC, id) WHERE status = 'PENDING'` (страницы нерешённых заявок, BE-233), частичный `idx_weekend_leave_approved_return` по дню возвращения `WHERE status = 'APPROVED'` (выезды, которые ещё могут действовать, BE-253), частичный `idx_weekend_leave_pending_notice ON (id) WHERE pending_notice IS NOT NULL`.

---

#### Таблица `boarding_departure_marks` (отметки «уехал / не уехал», BE-285)

Записи только добавляются. Колонки: `id`, `student_id` (→ `users`, `ON DELETE CASCADE`), `group_name` (класс на момент отметки), `departed`, `marked_by` (→ `users`, `ON DELETE SET NULL`), `marked_at`. Индексы: по времени, по ученику и времени, по автору.

---

### 2.19. Таблица `requests` (Заявки Service Desk / Helpdesk кампуса)
Миграции: `028_CreateServiceRequestsTable.sql`, `029_SeedComprehensiveSyntheticData.sql`.

Централизованный трекер сервисных заявок кампуса (IT-поддержка, хозяйственный ремонт, клининг) с автоматическим расчетом SLA-дедлайнов и эскалацией.

| Столбец | Тип данных | Nullable | Ограничения / Default | Описание |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | Нет | `PRIMARY KEY DEFAULT gen_random_uuid()` | Уникальный идентификатор заявки |
| `type` | `VARCHAR(30)` | Нет | — (значения проверяет API) | Тип службы: `IT`, `MAINTENANCE`, `CLEANING`, `OTHER` |
| `title` | `VARCHAR(255)` | Нет | — | Краткая формулировка проблемы |
| `description` | `TEXT` | Нет | — | Подробное описание неисправности |
| `status` | `VARCHAR(30)` | Нет | `DEFAULT 'PENDING'` | Статус (`PENDING`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`) |
| `priority` | `VARCHAR(20)` | Нет | `DEFAULT 'MEDIUM'` | Приоритет (`LOW`, `MEDIUM`, `HIGH`, `URGENT`) |
| `creator_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` (`052`) | Инициатор заявки (учитель, ученик, персонал); `NULL` — учётка стёрта (в API `creatorId: ""`) |
| `assignee_id` | `UUID` | Да | `REFERENCES users(id) ON DELETE SET NULL` | Назначенный специалист-исполнитель |
| `room_id` | `VARCHAR(100)` | Да | — | Локация/аудитория проблемы (`305-A`, `201-A`, `Атриум`) |
| `created_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Время регистрации заявки |
| `updated_at` | `TIMESTAMPTZ` | Нет | `DEFAULT NOW()` | Время последнего изменения статуса |
| `completed_at` | `TIMESTAMPTZ` | Да | `NULL` | Время фактического решения |
| `sla_deadline_at` | `TIMESTAMPTZ` | Да | `NULL` | Расчетный предельный дедлайн регламента SLA |
| `sla_breached` | `BOOLEAN` | Нет | `DEFAULT false` | Маркер нарушения SLA сторожевым таймером |
| `notes` | `TEXT` | Да | `NULL` | Последняя заметка (её видит и создатель заявки); история — в `request_comments` |

*Индексы*: `idx_requests_status`, `idx_requests_priority`, `idx_requests_creator`, `idx_requests_assignee`, `idx_requests_created_at`, `idx_requests_room`.

*Сортировка очередей*: по рангу приоритета `URGENT` → `HIGH` → `MEDIUM` → `LOW` (столбец строковый, `ORDER BY priority` дал бы алфавитный порядок).

---

## 3. Реестр миграций базы данных

Расположение: [backend/src/infrastructure/database/migrations/](../backend/src/infrastructure/database/migrations)

Миграции выполняются автоматически при старте сервера модулем [migrationRunner.ts](../backend/src/infrastructure/database/migrations/migrationRunner.ts) с контролем выполнения через таблицу служебных записей `migrations`. Одновременно миграции выполняет один процесс (advisory lock `123456789`): второй экземпляр ждёт до 2 минут и затем применяет недостающие, а если блокировка не освободилась — не стартует (BE-119). Обрыв соединения, которое держит блокировку, останавливает миграции с ошибкой `Migration lock connection lost` (BE-198). Обрыв соединения самой миграции не роняет процесс: соединение уничтожается, миграция повторяется на новом (до 5 попыток). Перед выполнением файла транзакция блокирует таблицу `migrations` и ещё раз проверяет имя, поэтому миграция, которую другой процесс успел закоммитить, второй раз не выполняется. Таймаут 5 минут на запрос действует только внутри транзакции миграции (BE-225); у долгих запросов миграции клиентский предел — 5 минут 10 секунд вместо 2 минут у пула, поэтому слишком долгий запрос отменяет сам сервер БД (BE-236). При сборке Docker-контейнера скрипт `scripts/copy-migrations.js` гарантированно копирует все `.sql` файлы в директорию `dist/`.

| № | Файл миграции | Назначение и SQL-изменения |
| :---: | :--- | :--- |
| `001` | `001_CreateUsersTable.sql` | Создание базовой таблицы `users` со столбцами аутентификации и ролями. |
| `001a`| `001a_AddGroupNameToUsers.sql` | Добавление столбца `group_name` для поддержки привязки к школьным классам. |
| `001b`| `001b_AlignLegacySchedules.sql` | Для БД из старого `init.sql` (удалён из `backend/`, BE-46): добавляет `schedules.group_id` (класс берётся из `users.group_name`) и снимает `NOT NULL` с `user_id`, иначе падала `002`. На чистой БД ничего не делает. |
| `002` | `002_CreateSchedulesTable.sql` | Создание таблицы `schedules` с поддержкой `user_id` и `group_id`. |
| `002a`| `002a_CreateLessonsTable.sql` | Создание таблицы `lessons` с внешними ключами на расписание, учителя и аудиторию. |
| `003` | `003_CreateDeadlinesTable.sql` | Создание таблицы `deadlines` с индексами по пользователю и статусу задачи. |
| `004` | `004_CreateRatingsTable.sql` | Создание таблицы `ratings` со шкалой 1-5, полем `version` (OCC) и `ip_hash`. |
| `005` | `005_CreateAnnouncementsTable.sql` | Создание таблицы `announcements` с категоризацией объявлений. |
| `006` | `006_CreateStoriesTable.sql` | Создание таблицы `stories` для публикации медиа-контента гимназии. |
| `007` | `007_SeedUsers.sql` | Первоначальное наполнение учетных записей (тестовые ученики, учителя, админ). |
| `008` | `008_AddDeletedAtToUsers.sql` | Внедрение столбца `deleted_at` для мягкого удаления пользователей. |
| `009` | `009_CreateCanteenMenuTables.sql` | Создание связанных таблиц `canteen_menu` и `menu_items` с КБЖУ и аллергенами. |
| `010` | `010_SeedCanteenMenu.sql` | Сидирование недельного рациона столовой гимназии. |
| `010a`| `010a_AlignLegacySchemaForSeeds.sql` | Идемпотентно добавляет колонки, которые ждут сиды `011`+ и репозитории: `stories.author_id/content/deleted_at/updated_at` (и `author` без `NOT NULL`), `announcements.published_at/deleted_at`, `lessons.floor/updated_at` (`room_floor` без `NOT NULL`). |
| `011` | `011_SeedStories.sql` | Сидирование стартовых школьных новостей в формате сторис. |
| `012` | `012_CreateStoryViewsTable.sql` | Создание таблицы `story_views` с уникальным индексом `(story_id, user_id)`. |
| `013` | `013_AddCommentToRatings.sql` | Добавление текстового столбца `comment` в таблицу `ratings`. |
| `014` | `014_AlignAnnouncementsSchema.sql`| Синхронизация полей объявлений (`date`, `category`, `image_url`). |
| `015` | `015_AddHomeworkDescriptionToLessons.sql`| Расширение таблицы `lessons` текстовым полем `homework_description`. |
| `016` | `016_AddLinkFieldsToStories.sql` | Добавление столбцов `link_url` и `link_text` для кликабельных кнопок в сторис. |
| `017` | `017_SeedNewStoriesFixed.sql` | Обновление демонстрационного пула историй актуальными событиями. |
| `018` | `018_AddAvatarAndTwoFactorToUsers.sql` | Добавление полей `avatar_url` и `two_factor_enabled` в таблицу `users` для поддержки расширенного профиля и 2FA. |
| `019` | `019_CreateAuditLogsTable.sql` | Создание таблицы `audit_logs` для системного аудита действий администраторов. |
| `020` | `020_CreateSubjectsAndTeacherSubjectsTable.sql` | Создание справочника `subjects` и матрицы закрепления `teacher_subjects`. |
| `021` | `021_CreateSystemSettingsTable.sql` | Создание таблицы `system_settings` для хранения динамических конфигураций. |
| `022` | `022_CreateDeadlineNotificationsTable.sql` | Создание таблицы `deadline_notifications` для дедупликации пуш-алертов за 24ч и 2ч. |
| `023` | `023_SeedLargeScaleUsersAndClasses.sql` | Масштабное сидирование 110+ учащихся и 27 педагогов по всем 24 классам гимназии с нормализацией классов через дефис (`10-А`, `11-А`). |
| `024` | `024_SeedStandardSubjects.sql` | Первоначальное наполнение справочника 25 ключевыми гимназическими дисциплинами по 5 кафедрам. |
| `025` | `025_AddUserProfileFields.sql` | Добавление полей профиля `birth_date`, `phone`, `telegram` в таблицу `users`, сидирование ДР и контактов тестовых пользователей. |
| `026` | `026_CreateGradesTable.sql` | Создание таблицы успеваемости `grades` с поддержкой весов оценок, периодов и тем работ. |
| `027` | `027_CreateHouseAndBoardingTables.sql` | Создание таблиц `house_point_transactions`, `boarding_checkins`, `weekend_leave_requests` и добавление колонок `house`, `is_boarding`, `room_number` в `users`. |
| `028` | `028_CreateServiceRequestsTable.sql` | Создание таблицы `requests` для заявок Service Desk со статусами, приоритетами, исполнителями и SLA-контролем. Каскадный сброс старых VIEW, перевод `room_id` в `VARCHAR(100)` и пересоздание `active_requests` и `service_requests`. |
| `029` | `029_SeedComprehensiveSyntheticData.sql` | Комплексный сидинг реалистичных данных: 14 дней расписаний с ДЗ и аудиториями, триместровые оценки, транзакции Домов, меню столовой с КБЖУ, заявки Helpdesk, отзывы учителей, пансион. Включает самовосстанавливающийся DDL (`DROP VIEW CASCADE`, `DROP NOT NULL`, динамические FK и идемпотентные вставки). |
| `030` | `030_AddPasswordLifecycleToUsers.sql` | ACC-01: колонки `users.must_change_password` (`BOOLEAN NOT NULL DEFAULT FALSE`), `password_changed_at`, `temp_password_expires_at` (`TIMESTAMPTZ`). Существующие учётки не меняются — режим обязательной смены включается сбросом пароля в админке. |
| `031` | `031_AlignRoomsAndSchedules.sql` | Справочник `rooms` (`CREATE TABLE IF NOT EXISTS`, индексы, 7 базовых аудиторий, если таблица пуста). `schedules.group_id` становится `NOT NULL` (строки без класса помечаются `__unassigned__`), у старых строк обнуляется `user_id`, чтобы удаление ученика не стирало расписание класса. |
| `032` | `032_FixMalformedSeedEmail.sql` | Исправляет адрес `marina.cher nova@…` из сида `023` (пробел ронял `GET /api/admin/users`). |
| `034` | `034_ExplicitUserForeignKeyActions.sql` | BE-13: внешние ключи `house_point_transactions.awarded_by/student_id` и `stories.author_id` на `users` пересоздаются как `ON DELETE SET NULL NOT VALID` (старые находятся по столбцу, имя не важно); `awarded_by` теряет `NOT NULL`. После неё ни один ключ на `users` не блокирует окончательное удаление учётки. |
| `035` | `035_AddStaffRole.sql` | BE-23: роль `STAFF` (сотрудники, которые не преподают). На чистой БД CHECK на `users.role` пересоздаётся как `users_role_check` (старый находится по столбцу); на томе из `init.sql` в enum `user_role` добавляется значение `STAFF`. |
| `036` | `036_AddRatingStatus.sql` | BE-55: столбец `ratings.status` (`APPROVED`/`HIDDEN`/`PENDING`, по умолчанию `APPROVED`) для модерации отзывов. |
| `037` | `037_RemoveRatingBodyFromAuditLogs.sql` | BE-64: удаляет `details.body` из уже записанных строк `audit_logs` с `entity = 'RATING'`. |
| `038` | `038_AddLessonTeacherForeignKey.sql` | BE-69: `lessons.teacher_id` теряет `NOT NULL`, ссылки на несуществующих пользователей обнуляются, ключ на `users` создаётся как `ON DELETE SET NULL` (старые находятся по столбцу), индекс `idx_lessons_teacher`. |
| `039` | `039_AddUserForeignKeyIndexes.sql` | BE-70: полные индексы на все столбцы внешних ключей на `users`, у которых их не было (`announcements.author_id`, `stories.author_id`, `house_point_transactions.awarded_by` и `student_id`, `ratings.user_id`, `system_settings.updated_by`). |
| `040` | `040_ValidateUserForeignKeys.sql` | BE-71: в `house_point_transactions.awarded_by/student_id` и `stories.author_id` ссылки на несуществующих пользователей обнуляются (строки остаются), затем три ограничения из `034` проверяются (`VALIDATE CONSTRAINT`). |
| `041` | `041_AddRequestEnumChecks.sql` | BE-105: значения `requests.type/status/priority` приводятся к верхнему регистру без пробелов, неизвестные заменяются (`MAINTENANCE`; `COMPLETED` при заполненном `completed_at`, иначе `PENDING`; `MEDIUM`), затем добавляются CHECK `requests_type_check`, `requests_status_check`, `requests_priority_check`. |
| `042` | `042_DropUnusedRequestViews.sql` | BE-106: удаляются неиспользуемые view `active_requests` (сортировал `priority` по алфавиту: URGENT, MEDIUM, LOW, HIGH) и `service_requests` (`SELECT * FROM requests`). Без `CASCADE`, данные не затрагиваются. |
| `043` | `043_DropLegacyAuthorIndexes.sql` | BE-128: на томе из старого `init.sql` удаляются частичные `idx_stories_author` и `idx_announcements_author`, дублирующие полные индексы из `039`. На чистой БД ничего не меняет. |
| `044` | `044_CreateNotificationPreferences.sql` | BE-166: таблица `notification_preferences` — настройки уведомлений пользователя (раньше хранились в памяти процесса). |
| `045` | `045_AddScheduleAndMenuUniqueness.sql` | BE-171: объединяет дубли расписаний (класс + день) и меню (день + приём пищи), перенося уроки (только на свободное время, остальные — в `lessons_archive`) и блюда; полностью одинаковые не задваиваются, скрытые меню рядом с видимым уходят в `canteen_menu_archive`. Уникальные индексы `uq_schedules_group_date` и `uq_canteen_menu_date_meal` заменяют `idx_schedules_group_date` и `idx_canteen_menu_date`. |
| `046` | `046_AddLessonSubstitutionComment.sql` | BE-213: колонка `lessons.substitution_comment`; пометки `[Замена: …]` из конца `homework_description` переносятся в неё (из нескольких — последняя), текст ДЗ сохраняется. |
| `047` | `047_AddPendingLeaveIndex.sql` | BE-233: частичный индекс `idx_weekend_leave_pending_created` на `weekend_leave_requests (created_at DESC, id) WHERE status = 'PENDING'`: страницы нерешённых заявок читаются по индексу, а не просмотром всей таблицы. Данные не меняются. |
| `048` | `048_RemoveBodiesFromAuditLogs.sql` | BE-122: необратимо удаляет `details.body` из старых строк `audit_logs`, кроме меню столовой (`details.path` начинается с `/canteen/`; путь хранится без `/api/admin`). Записи без `path` тоже очищаются; строки без `body` и с `details` не объектом не обновляются. |
| `049` | `049_AddCheckInCampusPresence.sql` | BE-137: колонка `boarding_checkins.campus_presence` (`ON_CAMPUS` / `OFF_CAMPUS` / `UNKNOWN`); прежние отметки — `UNKNOWN`. |
| `050` | `050_CreateRequestComments.sql` | BE-131: таблица `request_comments` — история заметок заявки; непустые `requests.notes` переносятся первой записью без автора, со временем `updated_at`. |
| `051` | `051_RemoveExternalAvatars.sql` | BE-184: `users.avatar_url`, который не является `data:image` в base64 (png, jpeg, webp, gif, до 200 000 символов), → `NULL`; картинки сторис не меняются. Необратимо. |
| `052` | `052_AnonymisePurgedUserRecords.sql` | BE-68: `announcements.author_id` и `requests.creator_id` — nullable, ключи на `users` пересозданы как `ON DELETE SET NULL` вместо `CASCADE` (старые находятся по столбцу). Из `audit_logs.details` записей `BOARDING_CURFEW_VIOLATION` и `SLA_BREACH_DETECTED` необратимо удалены `studentName`, `groupName`, `roomNumber`, `title`. |
| `053` | `053_CreateUserSessions.sql` | BE-164: таблица `user_sessions` — сессии входа, которые можно отозвать; существующие данные не меняются. |
| `054` | `054_AddDeadlineSourceLesson.sql` | BE-153: колонка `deadlines.source_lesson_id` и уникальный частичный индекс «урок + ученик». Существующие дедлайны не меняются, по старым ДЗ дедлайны не создаются. |
| `055` | `055_CreateNotifications.sql` | BE-176: таблица `notifications` — список уведомлений пользователя на сервере. Прошлые события в неё не переносятся. |
| `056` | `056_AlignServerSchema.sql` | BE-260: приводит старую базу сервера к схеме миграций: `stories.image_url`, `stories.author_id` и `announcements.content` необязательны, у `story_views` появляются `id` по умолчанию и уникальная пара (повторные просмотры удаляются, остаётся самый ранний), `menu_items.name` — до 255 знаков, удалено неиспользуемое `todays_menu`. На чистой базе ничего не меняет. |
| `057` | `057_AddBoardingHistoryIndexes.sql` | BE-253: индекс `idx_boarding_checkins_student_date` вместо `idx_boarding_checkins_student` и частичный `idx_weekend_leave_approved_return`. Данные не меняются. |
| `058` | `058_AddLeavePendingNotice.sql` | BE-257: колонка `weekend_leave_requests.pending_notice` и частичный индекс по ней. Прежние решения (`NULL`) не досылаются. |
| `059` | `059_AddIndoorMaps.sql` | Планы этажей: таблицы `map_versions`, `map_publications`, `floor_plans`, новые столбцы `rooms`. Номер кабинета уникален в пределах корпуса, а не школы. Прежние записи `rooms` не удаляются. |
| `060` | `060_CreateStoryLikes.sql` | BE-265: таблица `story_likes` — лайки сторис, один от пользователя. Существующие данные не меняются. |
| `061` | `061_AddMusicToStories.sql` | BE-266: необязательный столбец `stories.music_url`. Существующие данные не меняются. |
| `062` | `062_CreateQuotes.sql` | BE-270: таблица `quotes` и одна цитата — та, что была зашита в приложении. |
| `063` | `063_AddOtherRequestType.sql` | BE-271: в `requests_type_check` добавлена категория `OTHER` («Другое»). |
| `064` | `064_AddAnnouncementAudience.sql` | BE-275: аудитория (`audience_roles`, `audience_classes`) и срок (`expires_on`) объявлений. |
| `065` | `065_AddAnnouncementEnglish.sql` | BE-276: английские заголовок и текст объявления (`title_en`, `content_en`, оба NULL). |
| `066` | `066_AddQuoteEnglish.sql` | BE-283: английские текст и автор цитаты (`text_en`, `author_en`, оба NULL). |
| `067` | `067_CreateBoardingDepartureMarks.sql` | BE-285: история отметок «уехал / не уехал». |
| `068` | `068_CreateDishes.sql` | BE-290: список блюд `dishes`, ссылка и перевод в `menu_items`; блюда заводятся из существующих меню. |
| `069` | `069_CreateMenuPresets.sql` | BE-291, BE-292: готовые меню и сведения о неделях календаря. |
| `070` | `070_CreateTeachingSurveys.sql` | BE-295, BE-296: опросы СОП, вопросы, факт прохождения и анонимные ответы. |
| `071` | `071_CreateUserActivityDays.sql` | BE-297: дни с заходом пользователей; начальные строки — из последней активности существующих сессий. |
| `072` | `072_AlignCanteenMealType.sql` | BE-300: на старой базе сервера `canteen_menu.meal_type` был ENUM; становится `VARCHAR(20)` с CHECK, как в `009`. На чистой базе ничего не меняет. |
| `073` | `073_AllowDeadlinesWithoutDueDate.sql` | BE-302: `deadlines.due_date` может быть `NULL` — дедлайн без срока. Существующие строки не меняются. |
| `075` | `075_AddContactVisibility.sql` | BE-307: `users.show_phone` и `users.show_telegram`, у всех существующих учёток — `false`. |
| `076` | `076_AddSurveyTargetsAndQuestionBank.sql` | BE-305: преподаватель, предмет и классы опроса СОП, пул вопросов с базовым набором из шести. Прежние опросы не меняются. |
| `077` | `077_WidenLegacyLessonColumns.sql` | BE-301: на старой базе сервера `lessons.subject`, `room_number` и `room_building` были короче, чем принимает API (100/20/20 знаков); становятся 255/50/100, как в `002a`. На чистой базе ничего не меняет. |
| `078` | `078_AddLeaveExpired.sql` | BE-306: колонка `weekend_leave_requests.expired`; прежние автоматические отказы отмечаются по `pending_notice` и журналу аудита. |
| `033` | `033_DisableDemoPasswords.sql` | BE-06: у учёток с демо-хешем из `007`/`023` пароль заменяется значением, не совпадающим ни с одним паролем; `password_changed_at = NOW()` отзывает токены. Сменённые пароли не меняются. |
