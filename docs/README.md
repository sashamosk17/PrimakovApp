# PrimakovApp Documentation Hub

Центральный портал технической и архитектурной документации кроссплатформенного образовательного комплекса **PrimakovApp** («Гимназия им. Е.М. Примакова»).

---

## 1. Назначение проекта и скоуп

**PrimakovApp** — цифровая экосистема сервисов для учащихся, преподавателей и администрации гимназии. В отличие от типовых систем (МЭШ, Дневник.ру), решение спроектировано под индивидуализированный учебный процесс гимназии:
- Персонализированное расписание каждого ученика (не просто сетка по классу).
- Модуль успеваемости (МЭШ): пакетный импорт CSV ведомостей, расчет средневзвешенного балла (веса 1 / 1.5 / 2) и интерактивный калькулятор GPA Simulator.
- Кубок Лиги Домов (House Cup): турнирный лидерборд 4 Домов («Север», «Юг», «Восток», «Запад»), баллы за спорт, науку, творчество и волонтерство.
- Жизнь гимназического пансиона (Boarding Life): вечерняя перекличка с GPS-валидацией, цифровой QR-пропуск, оформление и 1-клик согласование увольнительных записок.
- Справочник людей кампуса (Campus Directory) со сквозным поиском учащихся и учителей, бейджами дней рождения 🎂 и быстрой связью в 1 клик.
- Детальный профиль пользователя с расписанием дня, контактами и академическим статусом.
- Интегрированный трекер дедлайнов и домашних заданий.
- Анонимный рейтинг преподавателей с оптимистической блокировкой и защитой от накрутки.
- Новостная лента в формате Stories (Instagram/Telegram style) с медиа, внешними ссылками и паузой по удержанию.
- Интерактивное меню столовой с расчетом калорийности, КБЖУ и аллергенов.
- Навигация по кампусу (поиск аудиторий по корпусам, этажам и координатам).
- Сервис внутренних заявок (IT-поддержка, хозяйственная служба, клининг).
- Ролевая модель доступа (RBAC) с JWT-аутентификацией.
- Веб-панель администратора на React 19 (Primakov School Admin Web): дашборд здоровья продукта (System Pulse, DAU, посещаемость, SLA, CSI, Alerts), адаптивная мобильная версия (Drawer + Bottom Nav Bar) и поддержка двуязычия (RU/EN).
- Архитектурная концепция мобильной админки (PWA + нативный Flutter модуль): см. [docs/mobile_admin_architecture_and_design.md](mobile_admin_architecture_and_design.md).

---

## 2. Технологический стек (Tech Stack)

### 2.1. Backend (Серверная часть)
| Компонент / Слой | Технология | Версия / Требования | Назначение |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js | `>= 20.10.x LTS` | Среда выполнения JavaScript |
| **Язык** | TypeScript | `^5.3.3` | Строгая статическая типизация |
| **Веб-фреймворк** | Express.js | `^4.18.2` | Маршрутизация, контроллеры, middleware |
| **СУБД** | PostgreSQL | `>= 14.x` | Реляционная база данных |
| **Драйвер БД** | `pg` (node-postgres) | `^8.20.0` | Пул соединений и выполнение SQL-запросов |
| **Валидация данных** | Zod | `^4.4.1` | Валидация схем запросов на уровне контроллеров |
| **Безопасность** | Helmet | `^8.1.0` | Установка защитных HTTP-заголовков |
| **Ограничение частоты**| express-rate-limit | `^8.4.1` | Защита от DDoS и брутфорса |
| **Хеширование паролей**| bcrypt | `^6.0.0` | Соленое хеширование учетных записей |
| **Аутентификация** | jsonwebtoken | `^9.0.2` | Выпуск и верификация токенов (TTL: 7 дней) |
| **Тестирование** | Jest + ts-jest | `^29.7.0` | Модульные и интеграционные тесты |
| **Контейнеризация** | Docker / Compose | Docker v24+, Compose v2+ | Развертывание сервиса и базы данных |

### 2.2. Frontend (Мобильное приложение)
| Компонент / Слой | Технология | Версия / Требования | Назначение |
| :--- | :--- | :--- | :--- |
| **Фреймворк** | Flutter SDK | `>= 3.0.0 < 4.0.0` (Dart 3.x) | Кроссплатформенный UI-движок (Android/iOS) |
| **Управление состоянием**| flutter_riverpod | `^2.4.0` | Реактивный State Management, DI |
| **Кодогенерация state**| riverpod_annotation | `^2.2.0` / `build_runner` | Типобезопасные провайдеры |
| **HTTP-клиент** | Dio | `^5.3.0` | Сетевые запросы, перехватчики (JWT, логи) |
| **Локальное хранилище**| shared_preferences, hive_flutter | `^2.2.0`, `^1.1.0` | Хранение JWT токена, языка, офлайн-кэш расписания, меню, GPA |
| **Билингвальность и локализация**| AppLocalizations, localeProvider | ru/en (100+ ключей) | Динамическое переключение языка интерфейса (RU / EN) |
| **Современные иконки** | lucide_icons | `^0.257.0` | Единая премиальная библиотека векторных иконок |
| **Микроанимации** | flutter_animate, confetti | `^4.5.0`, `^0.7.0` | Плавные входы карточек, микровзаимодействия, конфетти |
| **Типографика** | Google Fonts Manrope & Inter | Локальные шрифты | Корпоративная типографика Гимназии им. Примакова |
| **Внешние ссылки** | url_launcher | `^6.2.0` | Переход по ссылкам из Stories, контактов и регламентов |

### 2.3. Frontend (Веб-панель администратора — Primakov School Admin Web: Desktop & Mobile)
| Компонент / Слой | Технология | Версия / Требования | Назначение |
| :--- | :--- | :--- | :--- |
| **Фреймворк** | React | `^19.3.x` | Компонентный интерфейс панели управления |
| **Сборщик / Dev Server** | Vite | `^8.3.x` | Молниеносная HMR-сборка |
| **Стилизация** | Tailwind CSS v4 | `^4.3.x` (@tailwindcss/vite) | Академическая дизайн-система "The Academic Curator" |
| **HTTP-клиент** | Axios | `^1.21.x` | Автоматическая инъекция Bearer токенов, перехватчики 401 |
| **Типизация** | TypeScript | `~7.0.x` | Строгие типы DTO и сущностей |
| **Дизайн-система** | Stitch UI / Material Symbols | #6c0c08 (Primakov Red) | Бенто-сетка, графики активности, адаптивность |

---

## 3. Инструкции по сборке и запуску

### 3.1. Запуск Backend

#### 3.1.1. Локальная разработка (Node.js + PostgreSQL)
1. Убедитесь, что установлены `Node.js 20+` и запущен сервер `PostgreSQL 14+`.
2. Перейдите в каталог бэкенда:
   ```bash
   cd backend
   ```
3. Скопируйте файл переменных окружения:
   ```bash
   cp .env.example .env
   ```
   *Параметры `.env`:*
   ```ini
   PORT=3000
   NODE_ENV=development
   DB_HOST=localhost
   DB_PORT=5433   # docker-compose.dev.yml публикует Postgres на 5433 (5432 на Windows часто занят локальным Postgres)
   DB_NAME=primakov_app
   DB_USER=postgres
   DB_PASSWORD=your_password
   DB_POOL_MAX=20
   DB_POOL_IDLE_TIMEOUT=30000
   DB_POOL_CONNECTION_TIMEOUT=2000
   # замените: openssl rand -hex 32; со значением ниже сервер не стартует
   JWT_SECRET=super_secret_jwt_key_at_least_32_chars_long
   JWT_EXPIRES_IN=7d
   CORS_ORIGIN=*
   # DEMO_MODE=false   # true | false; по умолчанию выключен, иное значение останавливает старт
   # AUDIT_RETENTION_DAYS=365   # срок хранения журнала аудита в днях; старые записи удаляются
   # REVIEW_RETENTION_DAYS=730  # срок хранения отзывов об учителях в днях (от создания); старые удаляются
   # DELETED_USER_RETENTION_DAYS=30  # через сколько дней после удаления учётка стирается окончательно
   # MIN_APP_VERSION=0.0.0  # минимальная версия мобильного приложения (X.Y.Z) для GET /api/version
   # TRUST_PROXY_IPS=172.30.0.10  # точные IP прокси, чьему X-Forwarded-For верим; не задан — заголовок игнорируется; подсеть или число останавливает старт
   ```
4. Установите зависимости:
   ```bash
   npm install
   ```
5. Запустите сервер в режиме разработки (миграции накатываются автоматически при старте через [migrationRunner.ts](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/backend/src/infrastructure/database/migrations/migrationRunner.ts)):
   ```bash
   npm run dev
   ```
6. Сборка production-бандла и запуск:
   ```bash
   npm run build
   npm start
   ```

#### 3.1.2. Запуск через Docker Compose (Production на сервере)
Сервер развернут на VPS по адресу `152.234.214.123` с использованием Docker Compose:
```bash
cd backend
docker compose -f docker-compose.prod.yml up -d --build
```
Для быстрого обновления бэкенда на сервере используется готовый скрипт:
```bash
./scripts/server/deploy.sh
```
Подробная инструкция, параметры окружения и регламент бэкапов описаны в [docs/DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

#### 3.1.3. Проверка работоспособности (Healthcheck)
- Эндпоинт проверки здоровья: `http://152.234.214.123:3000/health` (или локально `http://localhost:3000/health`).
- Возвращает JSON: `{ "status": "ok", "uptime": 120, "database": "connected", "version": "0.2.0" }`.

---

### 3.2. Сборка и запуск Flutter приложения

1. Перейдите в каталог `flutter`:
   ```bash
   cd flutter
   ```
2. Установите зависимости Flutter:
   ```bash
   flutter pub get
   ```
3. Запуск в режиме отладки:
   ```bash
   flutter run --dart-define=API_BASE_URL=http://localhost:3000/api
   ```
4. Сборка релизного APK (Android):
   ```bash
   flutter build apk --release --dart-define=API_BASE_URL=http://152.234.214.123:3000/api
   ```
   *Результат:* `flutter/build/app/outputs/flutter-apk/app-release.apk`
5. Сборка для iOS:
   - Откройте `flutter/ios/Runner.xcworkspace` в Xcode.
   - Настройте `Signing & Capabilities` (Team, Bundle Identifier).
   - Выполните сборку через Cmd+R или команду:
   ```bash
   flutter build ios --release --no-codesign --dart-define=API_BASE_URL=http://152.234.214.123:3000/api
   ```

---

## 4. Структура проекта (Repository Layout)

```text
Primakov_App/
├── backend/                              # Серверное приложение на Node.js / TypeScript
│   ├── src/
│   │   ├── domain/                       # Слой ядра предметной области (Entities, Value Objects, Interfaces)
│   │   ├── application/                  # Сценарии использования (Use Cases)
│   │   ├── infrastructure/               # Реализации репозиториев (PostgreSQL, Memory), конфиги, миграции
│   │   ├── presentation/                 # REST API: роуты, контроллеры, middleware
│   │   ├── shared/                       # Общие типы, роли (RBAC), утилиты
│   │   └── main.ts                       # Точка входа: DI-сборка, запуск сервера
│   ├── tests/                            # Модульные и интеграционные тесты
│   ├── Dockerfile                        # Докеризация Node.js
│   └── package.json                      # Зависимости и скрипты
├── admin-web/                            # Административная веб-панель (React 19 + Tailwind v4 + Vite)
│   ├── src/
│   │   ├── api/                          # HTTP-клиент с JWT инъекцией и селектором серверов
│   │   ├── components/                   # Сайдбар, шапка, модалки добавления/импорта пользователей
│   │   ├── pages/                        # Дашборд, Пользователи, Заявки, Рейтинги, Объявления
│   │   └── data/mockData.ts              # Автономный Demo-режим при недоступности бэкенда
│   └── package.json
├── flutter/                              # Мобильный клиент на Flutter / Dart
│   ├── lib/
│   │   ├── config/                       # Конфигурация API, тем, типографики, палитры цветов
│   │   ├── models/                       # Модели данных (DTO, Json-десериализация)
│   │   ├── providers/                    # Riverpod провайдеры состояния
│   │   ├── screens/                      # Экраны приложения (Авторизация, Расписание, Дедлайны, Меню и др.)
│   │   ├── services/api/                 # API-клиенты на Dio для каждого домена
│   │   ├── widgets/                      # Переиспользуемые UI-компоненты
│   │   └── main.dart                     # Точка входа Flutter приложения
│   ├── assets/                           # Шрифты Manrope/Inter, SVG-иконки, изображения
│   └── pubspec.yaml                      # Зависимости Flutter
└── docs/                                 # Документация проекта (LLM-ready)
    ├── README.md                         # Точка входа в документацию (текущий файл)
    ├── features.md                       # Матрица фич (готовые, backlog, MoSCoW, RICE, дорожная карта)
    ├── architecture.md                   # Системный дизайн, DDD, C4 и UML диаграммы
    ├── frontend.md                       # Детальная архитектура Flutter, экранов, провайдеров и виджетов
    ├── database.md                       # Полная спецификация БД PostgreSQL, схемы таблиц и 26 миграций
    ├── api_and_interfaces.md             # Спецификация REST API (11 модулей, включая /api/admin)
    ├── file_catalog.md                   # Пофайловый реестр всех модулей проекта с описанием их роли
    ├── development_plan.md               # План развития по итогам аудита, P0-блокеры, порядок работ
    ├── verification_c1_c2.md             # Как проверить C1/C2 (ACC-01) и какие файлы за что отвечают
    └── llm_context.xml                   # Высокоплотный XML-манифест для контекста нейросетей
```

---

## 5. Карта документации (Documentation Map)

| Документ | Основное содержание | Целевая аудитория |
| :--- | :--- | :--- |
| [docs/README.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/README.md) | Назначение, стек технологий, инструкции сборки и развертывания, алгоритм навигации LLM | Разработчики, DevOps, LLM |
| [docs/SERVER_UPDATE_GUIDE.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/SERVER_UPDATE_GUIDE.md) | Пошаговое руководство по обновлению сервера (v0.5.8), накат миграций 028/029, сидинг данных и проверка воркеров | DevOps, Backend Devs, QA |
| [docs/DEPLOYMENT_GUIDE.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/DEPLOYMENT_GUIDE.md) | Инфраструктура VPS (152.234.214.123), Docker Compose, бэкапы, порты и SSL | DevOps, SysAdmins, LLM |
| [docs/features.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/features.md) | Полный реестр готовых и планируемых фич, матрицы MoSCoW и RICE, релизная дорожная карта | Product Managers, Заказчик, LLM |
| [docs/architecture.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/architecture.md) | Чистая архитектура (DDD), схемы взаимодействия, Mermaid C4/Sequence диаграммы, ERD базы данных, 13 Bounded Contexts, алгоритмические решения | Архитекторы, Senior Devs, LLM |
| [docs/frontend.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/frontend.md) | Полная декомпозиция Flutter и Web Admin: 21 экран, 14 Riverpod-провайдеров, 10 кастомных виджетов, дизайн-система, полный веб-админ центр | Flutter Developers, UI/UX, LLM |
| [docs/database.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/database.md) | Спецификация PostgreSQL: 19 таблиц, типы столбцов, ключи, индексы, мягкое удаление, OCC, реестр 27 миграций | Backend Devs, DBA, LLM |
| [docs/api_and_interfaces.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/api_and_interfaces.md) | Контракты REST API (все 14 модулей, включая `/api/admin`, `/api/grades`, `/api/houses`, `/api/boarding`), DTO, валидация Zod, коды ошибок | Frontend/Backend Devs, QA, LLM |
| [docs/file_catalog.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/file_catalog.md) | Реестр абсолютно каждого исходного файла проекта с его ролью, экспортами и зависимостями | Code Reviewers, LLM |
| [docs/llm_context.xml](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/llm_context.xml) | Высокоплотный структурированный XML-манифест проекта со всеми правилами, сущностями и актуальным статусом | LLM (Claude, Gemini, GPT) |

---

## 6. Алгоритм навигации LLM по документации (LLM Traversal Pipeline)

Для нейросетей (LLM) и разработчиков чтение документации организовано в строгом иерархическом порядке:

```mermaid
graph TD
    Start([Старт сессии LLM]) --> Step1[Шаг 1: Чтение docs/llm_context.xml]
    Step1 --> Decision{Какая задача поставлена?}
    
    Decision -->|Общая ориентация / Сборка| Step2A[docs/README.md]
    Decision -->|Требования / Приоритеты / Roadmap| Step2B[docs/features.md]
    Decision -->|Системный дизайн / Потоки данных| Step2C[docs/architecture.md]
    Decision -->|Клиент / Экран / Riverpod / UI| Step2D[docs/frontend.md]
    Decision -->|База данных / SQL / Миграции| Step2E[docs/database.md]
    Decision -->|REST API / Роуты / DTO / Валидация| Step2F[docs/api_and_interfaces.md]
    Decision -->|Поиск конкретного файла / Роль модуля| Step2G[docs/file_catalog.md]
    
    Step2A --> CodeNav[Переход к коду по прямым ссылкам file:///...]
    Step2B --> CodeNav
    Step2C --> CodeNav
    Step2D --> CodeNav
    Step2E --> CodeNav
    Step2F --> CodeNav
    Step2G --> CodeNav
```

### Как LLM использует эту структуру:
1. **Первичная загрузка контекста**: Нейросеть сначала считывает [docs/llm_context.xml](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/llm_context.xml). За счет машиночитаемого формата XML с высокой плотностью фактов LLM сразу получает ментальную модель всего репозитория: правила кодогенерации, архитектурные слои, ограничения, перечень компонентов и текущий статус разработки.
2. **Маршрутизация**: Если задаче требуется детальный контекст, LLM обращается к `docs/README.md` (или карте документации) и точечно подгружает нужный специализированный файл:
   - При вопросах по Flutter, Riverpod, UI-багам или верстке $\rightarrow$ [docs/frontend.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/frontend.md).
   - При вопросах по архитектуре мобильной панели администратора $\rightarrow$ [docs/mobile_admin_architecture_and_design.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/mobile_admin_architecture_and_design.md).
   - При вопросах по таблицам, внешним ключам, индексам или миграциям $\rightarrow$ [docs/database.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/database.md).
   - При добавлении или изменении эндпоинтов, DTO или кодов ошибок $\rightarrow$ [docs/api_and_interfaces.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/api_and_interfaces.md).
   - При проверке архитектурных границ и паттернов Clean Architecture $\rightarrow$ [docs/architecture.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/architecture.md).
   - При поиске конкретного исходного файла проекта $\rightarrow$ [docs/file_catalog.md](file:///c:/Users/sasha/ВШЭ/3%20курс/Digital_PM/Primakov_App/docs/file_catalog.md).
3. **Навигация в исходный код**: Все документы содержат прямые кликабельные ссылки на файлы исходного кода (`file:///...`), что исключает галлюцинации путей и файлов.
