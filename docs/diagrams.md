# Архитектурные, процессные и системные диаграммы: PrimakovApp

Документ содержит полный комплект визуальных диаграмм (в стандарте **Mermaid**) для проектной защиты, технической документации и презентации стейкхолдерам.

---

## 1. Общая системная архитектура (System Container Architecture)

Диаграмма иллюстрирует взаимодействие клиентских приложений, защитного периметра, 4-слойной серверной архитектуры (Clean Architecture), базы данных, офлайн-кэша и автономных фоновых воркеров.

```mermaid
flowchart TD
    subgraph Clients["Клиентский уровень (Presentation Clients)"]
        Mobile["Flutter Mobile App<br/>(iOS & Android / Riverpod / Hive)"]
        AdminWeb["Admin Web Dashboard<br/>(React 18 / TypeScript / Vite)"]
    end

    subgraph Perimeter["Сетевой периметр и безопасность"]
        Nginx["Reverse Proxy Nginx<br/>(HTTPS / SSL Certbot / 301 Redirect)"]
        RateLimit["Express Rate Limiter<br/>& DoS Protection"]
    end

    subgraph Backend["Серверный бэкенд (Node.js 20 / Express / Clean Architecture)"]
        subgraph LayerPresentation["Presentation Layer"]
            Routes["API Routes & Middlewares<br/>(JWT, RBAC, AuditLog, ErrorHandler)"]
            Controllers["Controllers & DTOs<br/>(Result Pattern Mapper)"]
        end

        subgraph LayerApplication["Application Layer (Use Cases)"]
            UC_Schedule["Schedule & Collision Guard"]
            UC_Homework["AutoHomeworkSync UseCase"]
            UC_Boarding["Boarding & Curfew UseCases"]
            UC_Requests["Helpdesk & SLA AutoRouter"]
            UC_Canteen["Canteen & Allergen Guard"]
        end

        subgraph LayerDomain["Domain Layer"]
            Entities["Entities & Value Objects<br/>(User, Schedule, Lesson, Deadline, Request)"]
            ResultPattern["Result Pattern<br/>(Success / Failure Monad)"]
        end

        subgraph LayerInfra["Infrastructure Layer"]
            Repos["PostgreSQL Repositories<br/>(pg Pool / Prepared Statements)"]
            AuditService["Audit Trail Logger"]
        end
    end

    subgraph Workers["Автономные фоновые сервисы (Background Workers)"]
        SLAWorker["ServiceDesk SLA Watchdog<br/>(Контроль просрочек 2ч / 4ч / 24ч / 48ч)"]
        CurfewWorker["Boarding Curfew Worker<br/>(21:30 Комендантский час)"]
        NotificationWorker["Deadline Notification Worker<br/>(Алерты за 24ч и 2ч)"]
    end

    subgraph Storage["Уровень постоянного хранения (Storage)"]
        Postgres[("PostgreSQL 14+<br/>(51 миграция, VIEWs, Индексы)")]
        LocalCache[("Офлайн-хранилище Hive<br/>(Mobile Local Storage)")]
    end

    %% Потоки данных
    Mobile <-->|HTTPS / REST API| Nginx
    AdminWeb <-->|HTTPS / REST API| Nginx
    Mobile <-->|Instant Read / Write Cache| LocalCache

    Nginx --> RateLimit
    RateLimit --> Routes
    Routes --> Controllers
    Controllers --> LayerApplication
    LayerApplication --> LayerDomain
    LayerApplication --> LayerInfra

    Repos <-->|pg Pool / SQL| Postgres

    SLAWorker -->|Проверка дедлайнов заявок| Postgres
    CurfewWorker -->|Проверка неявившихся в пансион| Postgres
    NotificationWorker -->|Выборка срочных ДЗ| Postgres
```

---

## 2. Разделение слоев чистой архитектуры (Clean Architecture & Result Pattern)

Диаграмма фиксирует строгое соблюдение правил устава: контроллеры изолированы от базы данных, работа идет через интерфейсы репозиториев, а ошибки обрабатываются через `Result<T>`.

```mermaid
flowchart LR
    subgraph Presentation["1. Presentation Layer"]
        C["Controller"]
        MW["Auth / RBAC Middleware"]
    end

    subgraph Application["2. Application Layer"]
        UC["Use Case / Interactor"]
        Guard["Domain Guards<br/>(Collision, Allergen, SLA)"]
    end

    subgraph Domain["3. Domain Layer"]
        E["Domain Entity"]
        VO["Value Objects<br/>(Email, Password, Role)"]
        R["Result Pattern<br/>(isSuccess / isFailure)"]
    end

    subgraph Infrastructure["4. Infrastructure Layer"]
        IRepo["Repository Interface"]
        PGRepo["PostgreSQL Repository"]
        DB[("Database PostgreSQL")]
    end

    MW --> C
    C -->|Вызывает с DTO| UC
    UC --> Guard
    UC --> E
    UC -->|Запрос через интерфейс| IRepo
    PGRepo -.->|Реализует| IRepo
    PGRepo -->|SQL Queries| DB
    UC -->|Возвращает Result Object| C
    C -->|JSON 200 / 400 / 403 / 404| MW
```

---

## 3. Путь пользователя: «Один день гимназиста» (User Journey Flowchart)

Сквозной сценарий взаимодействия ученика с приложением с утра до отбоя в пансионе.

```mermaid
flowchart TD
    Start([08:00 • Пробуждение]) --> OpenApp["Запуск PrimakovApp"]
    
    OpenApp --> DayGlance{"Экран Day Glance<br/>(данные из кэша Hive)"}
    DayGlance -->|До 1-го урока 20 мин| ViewLesson["«Алгебра, Каб. 314» • Проверка наличия ДЗ"]
    
    ViewLesson --> LessonStep["08:30 - 12:45 • Посещение уроков"]
    LessonStep --> LunchTime["13:00 • Большая перемена / Обед"]
    
    LunchTime --> CanteenCheck["Открытие вкладки «Столовая»"]
    CanteenCheck --> AllergenFilter["Просмотр меню: фильтр аллергенов<br/>и подсчет КБЖУ рациона"]
    
    AllergenFilter --> AfternoonLessons["14:00 - 17:00 • Спецкурсы и самоподготовка"]
    AfternoonLessons --> HomeworkSync["Учитель назначает ДЗ в веб-админке"]
    
    HomeworkSync --> AutoSync["AutoHomeworkSync: дедлайн появляется<br/>в мобильном трекере ученика"]
    
    AutoSync --> EveningStep{"Проживает ли ученик в пансионе?"}
    
    EveningStep -->|Да (Boarder)| CurfewCheck["21:00 • Комендантский час"]
    CurfewCheck --> GeoCheckin["Чекин в один тап"]
    GeoCheckin --> Sleep([22:00 • Отбой])
    
    EveningStep -->|Нет| WeekendPlan["Планирование недели и просмотр историй"]
    WeekendPlan --> Sleep
```

---

## 4. Сценарий: Назначение ДЗ и цепочка Push-уведомлений (Sequence Diagram)

Демонстрирует автоматический расчет даты сдачи к следующему уроку, фоновый воркер и доставку пушей.

```mermaid
sequenceDiagram
    autonumber
    actor T as Преподаватель (Web Admin)
    participant API as Backend Controller
    participant UC as AutoHomeworkSyncUseCase
    participant DB as PostgreSQL
    participant Worker as DeadlineNotificationWorker
    actor S as Ученик (Flutter App)

    T->>API: Добавление урока / назначение ДЗ (предмет: Физика, группа: 10-А)
    API->>DB: Урок сохранён (ScheduleCollisionGuard)
    API->>UC: execute(lessonId)
    UC->>DB: ДЗ урока под блокировкой и следующий урок физики для 10-А
    DB-->>UC: Дата следующего урока: 07.11 09:30
    UC->>UC: Расчет срока сдачи (дедлайн = 07.11 09:30, начало урока)
    UC->>DB: INSERT INTO deadlines (user_id, source_lesson_id, due_date, status='PENDING') ON CONFLICT DO UPDATE
    DB-->>API: 201 Created (ученикам сформированы задачи)
    API-->>T: Успешное сохранение в расписании

    Note over Worker,DB: Автономный фоновый процесс (каждые 15 минут)
    Worker->>DB: SELECT deadlines WHERE due_date <= NOW() + 24h AND NOT notified
    DB-->>Worker: Список задач с истекающим сроком
    Worker->>S: Push-уведомление: «Напоминание: ДЗ по Физике до завтра 09:30!»
    Worker->>DB: INSERT INTO deadline_notifications (deadline_id, '24h')

    S->>S: Открытие приложения -> Выполнение ДЗ -> Чекбокс
    S->>API: PATCH /api/deadlines/:id/complete
    API->>DB: UPDATE deadlines SET status='COMPLETED', completed_at=NOW()
    API-->>S: 200 OK -> Анимация конфетти во Flutter
```

---

## 5. Сценарий: Вечерний чекин в пансионе и контроль комендантского часа (Sequence Diagram)

Показывает отметку присутствия с пометой о кампусе (BE-137) и работу сторожевого таймера `BoardingCurfewWorker`.

```mermaid
sequenceDiagram
    autonumber
    actor B as Воспитанник пансиона
    participant App as Мобильный клиент
    participant API as Backend (BoardingCheckInUseCase)
    participant DB as PostgreSQL
    participant Worker as BoardingCurfewWorker
    actor Master as Дежурный воспитатель (Web Admin)

    Note over B,App: 21:00 • Начало вечерней переклички
    B->>App: Нажатие кнопки «Я в спальном корпусе»
    App->>API: POST /api/boarding/check-in {notes, координаты — если приложение их шлёт}
    API->>API: Сравнение с зоной кампуса: ON_CAMPUS / OFF_CAMPUS / UNKNOWN (отметка не запрещается)
    API->>DB: INSERT INTO boarding_checkins (статус и помета, без координат)
    DB-->>API: 200 OK
    API-->>App: Статус подтвержден (зеленый бейдж)

    Note over Worker,DB: 21:30 • Срабатывание комендантского часа
    Worker->>DB: SELECT students WHERE is_boarding = true AND NOT checked_in_since_20_00
    DB-->>Worker: Список отсутствующих воспитанников (status = 'ABSENT')
    Worker->>DB: Массовая фиксация статуса ABSENT
    Worker->>Master: Срочный системный алерт в Web Admin Dashboard!
    Master->>DB: Просмотр списка неявившихся и звонок тьютору корпуса
```

---

## 6. Жизненный цикл сервисной заявки: SLA Watchdog (State Diagram)

Диаграмма состояний сервисной заявки (Helpdesk) с контролем регламентных сроков устранения аварий.

```mermaid
stateDiagram-v2
    [*] --> PENDING: Создание заявки пользователем (IT, Ремонт, Клининг)
    
    state PENDING {
        [*] --> TimerStarted: Назначение контрольного срока (sla_deadline_at)
        TimerStarted --> InQueue: Автомаршрутизация по службам
    }

    PENDING --> IN_PROGRESS: Мастер принял заявку в работу (assignee_id)
    
    state IN_PROGRESS {
        [*] --> WorkActive
        WorkActive --> SlaBreached: Время превысило регламент SLA
        SlaBreached --> Escalated: Уведомление начальника службы
    }

    IN_PROGRESS --> COMPLETED: Проблема решена, заполнен отчет
    PENDING --> CANCELLED: Отклонено / дубликат

    COMPLETED --> [*]: Фиксация времени completed_at и расчет итогового SLA
    CANCELLED --> [*]
```

---

## 7. Жизненный цикл цифрового пропуска на выезд из пансиона (State Diagram)

Процесс согласования выезда воспитанника домой на выходные: от заявления до верификации на КПП.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Заполнение формы учеником (Транспорт, Дата отъезда/возврата)
    
    DRAFT --> PENDING_GUARDIAN: Отправка запроса
    
    PENDING_GUARDIAN --> PENDING_ADMIN: Подтверждение родителем (guardian_confirmed = true)
    PENDING_GUARDIAN --> REJECTED: Родитель отклонил выезд
    
    PENDING_ADMIN --> APPROVED: Воспитатель пансиона одобрил заявку
    PENDING_ADMIN --> REJECTED: Завуч/Тьютор отклонил по учебным причинам
    
    state APPROVED {
        [*] --> QRGenerated: Генерация динамического QR-пропуска (TOTP 60 сек)
        QRGenerated --> GateScanned: Сканирование охраной на КПП СКУД
    }

    APPROVED --> COMPLETED: Ученик вернулся в пансион в установленный срок
    APPROVED --> OVERDUE: Нарушение срока возвращения (алерт службе безопасности)
    
    REJECTED --> [*]
    COMPLETED --> [*]
    OVERDUE --> [*]
```

---

## 8. Ролевая модель доступа (RBAC Matrix Flow)

Иерархия привилегий и разграничение прав доступа к эндпоинтам и данным.

```mermaid
flowchart TD
    subgraph Roles["Ролевая иерархия RBAC"]
        Superadmin["SUPERADMIN<br/>(Директорат)"]
        Admin["ADMIN<br/>(Учебная часть / Диспетчеры)"]
        Teacher["TEACHER<br/>(Учителя / Тьюторы)"]
        Staff["STAFF<br/>(Инженеры / Клининг)"]
        Student["STUDENT<br/>(Гимназисты)"]
    end

    subgraph ScopeStudent["Контекст гимназиста"]
        S1["Личное расписание и дедлайны"]
        S2["Меню столовой и КБЖУ"]
        S3["Чекин в пансионе и QR-пропуск"]
        S4["Анонимная оценка учителей"]
    end

    subgraph ScopeTeacher["Контекст учителя"]
        T1["Назначение ДЗ и дедлайнов на класс"]
        T2["Заявки на ремонт оборудования"]
        T3["Просмотр академических ведомостей"]
    end

    subgraph ScopeAdmin["Контекст диспетчера / инженера"]
        A1["Управление расписанием и замена уроков"]
        A2["Редактирование меню шеф-поваром"]
        A3["Исполнение сервисных заявок Helpdesk"]
        A4["Модерация выездов пансиона"]
    end

    subgraph ScopeSuper["Контекст директората"]
        SA1["Сквозной журнал аудита (Audit Trail)"]
        SA2["Аналитический дашборд (CSI, DAU, SLA)"]
        SA3["Управление учетными записями и ролями"]
    end

    Student --> ScopeStudent
    Teacher --> ScopeStudent
    Teacher --> ScopeTeacher
    Staff --> ScopeStudent
    Staff --> A3
    Admin --> ScopeTeacher
    Admin --> ScopeAdmin
    Superadmin --> ScopeAdmin
    Superadmin --> ScopeSuper
```

