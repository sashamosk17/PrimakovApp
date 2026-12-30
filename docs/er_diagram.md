# Схема базы данных (Entity-Relationship Diagram): PrimakovApp

Данный документ содержит полную спецификацию схемы реляционной базы данных **PostgreSQL 14+** экосистемы **PrimakovApp**, сформированную на основе 30 версионированных миграций Clean Architecture.

---

## 1. Интерактивная ER-диаграмма (Mermaid)

```mermaid
erDiagram
    %% ==========================================
    %% 1. ИДЕНТИФИКАЦИЯ И ПРОФИЛИ (CORE USERS)
    %% ==========================================
    users {
        uuid id PK
        varchar email UK "Корпоративный email @primakov.school"
        varchar password_hash "Bcrypt hash"
        varchar first_name "Имя"
        varchar last_name "Фамилия"
        varchar role "STUDENT, TEACHER, ADMIN, SUPERADMIN"
        varchar group_name "Класс, напр. 10-А, 11-Б"
        date birth_date "Дата рождения"
        varchar phone "Контактный телефон"
        varchar telegram "Telegram handle"
        boolean show_phone "Phone visible to other users"
        boolean show_telegram "Telegram visible to other users"
        varchar avatar_url "Аватар профиля"
        varchar house "NORTH, SOUTH, EAST, WEST"
        boolean is_boarding "Флаг проживания в пансионе"
        varchar room_number "Номер комнаты в пансионе"
        boolean two_factor_enabled "2FA TOTP статус"
        boolean is_active "Активен / заблокирован"
        timestamp deleted_at "Soft delete"
        timestamptz created_at
        timestamptz updated_at
    }

    audit_logs {
        uuid id PK
        uuid user_id FK "Инициатор действия"
        varchar action "POST, PUT, DELETE, PATCH"
        varchar entity "Справочник / Сущность"
        varchar entity_id "ID затронутой записи"
        jsonb details "Измененный payload"
        varchar ip_address "IP-адрес клиента"
        timestamptz created_at
    }

    system_settings {
        varchar key PK "Ключ конфигурации"
        jsonb value "Параметры системы"
        text description "Назначение настройки"
        timestamptz updated_at
    }

    %% ==========================================
    %% 2. АКАДЕМИЧЕСКИЙ ПРОЦЕСС И РАСПИСАНИЕ
    %% ==========================================
    subjects {
        uuid id PK
        varchar name UK "Название предмета"
        text description "Кафедра / описание"
        timestamptz created_at
        timestamptz updated_at
    }

    teacher_subjects {
        uuid teacher_id PK,FK
        uuid subject_id PK,FK
        timestamptz created_at
    }

    schedules {
        uuid id PK
        varchar group_id "Идентификатор учебной группы/класса"
        date date "Дата учебного дня"
        timestamptz created_at
        timestamptz updated_at
    }

    lessons {
        uuid id PK
        uuid schedule_id FK
        varchar subject "Наименование предмета"
        uuid teacher_id FK "Преподаватель урока"
        varchar start_time "Время начала (08:30)"
        varchar end_time "Время окончания (09:15)"
        varchar room_number "Номер кабинета (314)"
        varchar room_building "Корпус кампуса"
        integer floor "Этаж"
        boolean has_homework "Наличие ДЗ"
        text homework_description "Текст домашнего задания"
        varchar substitution_comment "Комментарий к замене учителя"
        timestamptz created_at
        timestamptz updated_at
    }

    deadlines {
        uuid id PK
        uuid user_id FK "Ученик"
        varchar title "Заголовок задания"
        text description "Детали и критерии сдачи"
        varchar subject "Учебный предмет"
        varchar status "PENDING, COMPLETED"
        timestamptz due_date "Срок сдачи"
        timestamptz completed_at "Дата отметки выполнения"
        uuid source_lesson_id FK "Урок, из ДЗ которого создан"
        timestamptz created_at
        timestamptz updated_at
    }

    deadline_notifications {
        uuid id PK
        uuid deadline_id FK
        varchar notification_type "24h, 2h"
        timestamptz sent_at "Время отправки push-уведомления"
    }

    notifications {
        uuid id PK
        uuid user_id FK "Получатель"
        varchar type "DEADLINE_ALERT, SCHEDULE_CHANGE, LEAVE_DECISION"
        varchar title
        text body
        jsonb data
        varchar dedupe_key "UNIQUE вместе с user_id"
        timestamptz created_at
        timestamptz read_at "NULL — не прочитано"
    }

    notification_preferences {
        uuid user_id PK "FK users"
        boolean push_enabled
        boolean deadline_notifications
        boolean schedule_notifications
        boolean announcement_notifications
        timestamptz updated_at
    }

    grades {
        uuid id PK
        uuid student_id FK "Ученик"
        varchar subject_id "ID предмета"
        varchar subject_name "Предмет"
        numeric value "Оценка (2.0 - 5.0)"
        numeric weight "Вес оценки (1.0, 1.5, 2.0)"
        varchar period "Триместр / Полугодие"
        varchar topic "Тема контрольной работы"
        timestamptz date "Дата выставления"
        timestamptz created_at
    }

    %% ==========================================
    %% 3. ЖИЗНЬ В ПАНСИОНЕ И КАМПУСНЫЙ HELPDESK
    %% ==========================================
    boarding_checkins {
        uuid id PK
        uuid student_id FK "Воспитанник пансиона"
        varchar status "PRESENT, LATE, ABSENT, ON_LEAVE"
        timestamptz check_in_time "Время чекина"
        varchar campus_presence "ON_CAMPUS, OFF_CAMPUS, UNKNOWN"
        text notes "Пояснение воспитателя"
        timestamptz created_at
    }

    weekend_leave_requests {
        uuid id PK
        uuid student_id FK "Воспитанник пансиона"
        varchar departure_date "Дата и время отъезда"
        varchar return_date "Дата и время возвращения"
        varchar transport_type "SHUTTLE, PARENTS, INDEPENDENT"
        varchar status "PENDING, APPROVED, REJECTED"
        boolean guardian_confirmed "Подтверждение родителей"
        timestamptz created_at
    }

    requests {
        uuid id PK
        uuid creator_id FK "Автор заявки"
        uuid assignee_id FK "Назначенный мастер/инженер"
        varchar type "IT, MAINTENANCE, CLEANING"
        varchar priority "LOW, MEDIUM, HIGH, URGENT"
        varchar status "PENDING, IN_PROGRESS, COMPLETED, CANCELLED"
        varchar title "Суть проблемы"
        text description "Подробное описание поломки"
        varchar room_id "Номер кабинета/локации"
        timestamptz sla_deadline_at "Контрольный срок SLA"
        boolean sla_breached "Флаг просрочки SLA"
        text notes "Отчет исполнителя"
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    %% ==========================================
    %% 4. ПИТАНИЕ, СООБЩЕСТВО И ОБРАТНАЯ СВЯЗЬ
    %% ==========================================
    canteen_menu {
        uuid id PK
        date date "Дата рациона питания"
        varchar meal_type "BREAKFAST, LUNCH, DINNER, SNACK"
        boolean is_active "Актуально ли меню"
        timestamp created_at
        timestamp updated_at
    }

    menu_items {
        uuid id PK
        uuid menu_id FK "Прием пищи"
        varchar name "Наименование блюда"
        varchar category "Супы, Горячее, Салаты..."
        integer calories "Калорийность (ккал)"
        numeric protein "Белки (г)"
        numeric fat "Жиры (г)"
        numeric carbs "Углеводы (г)"
        integer weight "Вес порции (г)"
        numeric price "Стоимость (руб.)"
        text allergens "Список аллергенов (глютен, орехи...)"
        boolean is_vegetarian "Вегетарианское"
        boolean is_vegan "Веганское"
        integer display_order "Порядок подачи"
        timestamp created_at
    }

    house_point_transactions {
        uuid id PK
        varchar house "NORTH, SOUTH, EAST, WEST"
        integer points "Количество баллов (+/-)"
        varchar category "ACADEMIC, OLYMPIAD, SPORTS, CHARITY, CULTURE"
        text reason "Основание начисления"
        uuid awarded_by FK "Педагог/Администратор"
        uuid student_id FK "Ученик (опционально)"
        timestamptz created_at
    }

    ratings {
        uuid id PK
        uuid teacher_id FK "Оцениваемый преподаватель"
        uuid user_id FK "Гимназист (анонимизировано)"
        integer value "Оценка (1-5 звезд)"
        text comment "Анонимный отзыв"
        varchar ip_hash "Хеш для защиты от накрутки"
        integer version "Счетчик изменений"
        timestamptz created_at
        timestamptz updated_at
    }

    announcements {
        uuid id PK
        uuid author_id FK "Автор объявления"
        varchar title "Заголовок новости"
        text description "Краткий анонс"
        text content "Полный текст объявления"
        varchar category "ACADEMIC, EVENT, GENERAL, URGENT"
        varchar image_url "Обложка анонса"
        timestamptz date "Дата события/публикации"
        timestamptz created_at
        timestamptz updated_at
    }

    stories {
        uuid id PK
        varchar title "Заголовок сторис"
        text description "Текстовая плашка"
        text image_url "Медиафайл (1080x1920)"
        text music_url "Трек истории (https)"
        varchar link_url "Интерактивная гиперссылка"
        varchar link_text "Текст на кнопке"
        varchar author "Отдел/Кафедра автор"
        timestamptz expires_at "Срок жизни (24-72 ч)"
        timestamptz created_at
        timestamptz updated_at
    }

    story_views {
        uuid story_id PK,FK
        uuid user_id PK,FK
        timestamptz viewed_at "Время первого просмотра"
    }

    story_likes {
        uuid story_id PK,FK
        uuid user_id PK,FK
        timestamptz liked_at "Когда поставлен лайк"
    }

    quotes {
        uuid id PK
        varchar text "Цитата «Мысли дня»"
        varchar author "NULL - не указан"
        timestamptz created_at
    }

    %% ==========================================
    %% СВЯЗИ И КАРДИНАЛЬНОСТИ (RELATIONSHIPS)
    %% ==========================================
    users ||--o{ audit_logs : "triggers"
    users ||--o{ teacher_subjects : "specializes"
    subjects ||--o{ teacher_subjects : "taught_by"

    schedules ||--|{ lessons : "contains"
    users ||--o{ lessons : "teaches"

    users ||--o{ deadlines : "manages"
    lessons ||--o{ deadlines : "homework"
    deadlines ||--o{ deadline_notifications : "sends"
    users ||--o| notification_preferences : "configures"
    users ||--o{ notifications : "receives"

    users ||--o{ grades : "receives"

    users ||--o{ boarding_checkins : "checks_in"
    users ||--o{ weekend_leave_requests : "requests_leave"

    users ||--o{ requests : "files_ticket"
    users ||--o{ requests : "resolves_ticket"

    canteen_menu ||--|{ menu_items : "comprises"

    users ||--o{ house_point_transactions : "awards"
    users ||--o{ house_point_transactions : "earns"

    users ||--o{ ratings : "submits_eval"
    users ||--o{ ratings : "receives_eval"

    users ||--o{ announcements : "authors"

    stories ||--o{ story_views : "accumulates"
    users ||--o{ story_views : "watches"
    stories ||--o{ story_likes : "collects"
    users ||--o{ story_likes : "likes"
```

---

## 2. Архитектурная декомпозиция по доменным контекстам

| Домен (Context) | Сущности (Таблицы) | Ключевые инварианты и связи |
| :--- | :--- | :--- |
| **Identity & Security** | `users`, `notification_preferences`, `audit_logs`, `system_settings` | Единая ролевая модель (RBAC: `STUDENT`, `TEACHER`, `ADMIN`, `SUPERADMIN`), сквозной аудит мутирующих операций в `audit_logs`, поддержка 2FA и мягкого удаления `deleted_at`. |
| **Academic Core** | `schedules`, `lessons`, `subjects`, `teacher_subjects`, `deadlines`, `deadline_notifications`, `grades` | Расписание связывает группу с уроками, контроль коллизий учителей/кабинетов (`ScheduleCollisionGuard`), автосинхронизация ДЗ в `deadlines` с Push-воркером уведомлений за 24 ч и 2 ч. |
| **Campus Operations & Boarding** | `boarding_checkins`, `weekend_leave_requests`, `requests` (Helpdesk) | Учет пансиона (помета, сделан ли чекин на кампусе, QR-пропуск на выезд), Helpdesk с контролем жестких сроков регламента (`sla_deadline_at`, `sla_breached`). |
| **Campus Life & Dining** | `canteen_menu`, `menu_items`, `house_point_transactions`, `ratings`, `announcements`, `stories`, `story_views`, `story_likes`, `quotes` | Меню столовой с расчетом КБЖУ и аллергенов, турнирная таблица 4 Домов гимназии, анонимный сбор обратной связи о педагогах с защитой от спама через `ip_hash`. |

---

## 3. Индексы и оптимизация производительности

Для обеспечения максимального отклика мобильного клиента (TTV $<100$ мс) в схеме БД созданы следующие составные и функциональные индексы:
*   `idx_schedules_group_date ON schedules(group_id, date)` — мгновенная выборка уроков на день по классу.
*   `idx_deadlines_user_due ON deadlines(user_id, due_date)` — ускорение выборки активных дедлайнов ученика.
*   `idx_grades_student_period ON grades(student_id, period)` — быстрый расчет средневзвешенного GPA за триместр.
*   `idx_boarding_checkins_student_time ON boarding_checkins(student_id, check_in_time DESC)` — проверка вечерней переклички в пансионе.
*   `idx_requests_status_sla ON requests(status, sla_deadline_at)` — работа сторожевого воркера просроченных заявок `ServiceDeskSLAWorker`.

