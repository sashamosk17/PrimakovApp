# Карта продукта и границы исследования

Два клиента обслуживают одну школу. Учащийся сверяет день, оценки, питание и пансион, преподаватель работает с учебными сценариями, сотрудник обрабатывает заявки, администрация управляет справочниками, контентом и сводками. Разграничение функций показано по клиенту, фактические полномочия определяет сервер. Численность команды неизвестна. План рассчитан на небольшую команду с общим ревью.

```text
Primakov_App
├─ admin-web                       npm / Vite / React
│  ├─ index.html → src/main.tsx → App.tsx
│  ├─ src/api, access.ts, types.ts  транспорт, решения по роли, формы данных
│  ├─ src/context                   язык и уведомления
│  ├─ src/pages                     11 представлений
│  ├─ src/components                каркас, модальные формы, границы ошибок
│  ├─ src/data, assets, index.css   примеры, знак школы, тема
│  ├─ public, tests                 статика и node:test
│  └─ vite.config.ts, tsconfig.*, .oxlintrc.json
├─ flutter                         pub / Flutter SDK
│  ├─ lib/main.dart, config         старт, тема, локали и адрес API
│  ├─ lib/screens/auth, main        вход и рабочие сценарии
│  ├─ lib/widgets, utils            общие элементы и утилиты
│  ├─ lib/providers, models         Riverpod, состояние и модели
│  ├─ lib/services/api, cache, notifications
│  ├─ assets, test                  шрифты, изображения и тесты
│  └─ android, ios, web, windows    платформенные оболочки
├─ backend                         REST и сборка панели в Docker
├─ docs, .github/workflows         описание, развёртывание и CI
└─ index.html, design_system_demo.html  презентация Reveal и демонстрация стиля
```

По установленным пакетам Web использует React 19.3.1, Axios 1.21.0, Tailwind 4.3.3, Vite 8.3.5, TypeScript 7.0.2, Oxlint 1.90.0. По package_config и pubspec.lock мобильный стек включает Flutter 3.41.1, Dart 3.11.0, flutter_riverpod 2.6.1, Dio 5.9.1, Hive 2.2.3 и shared_preferences 2.5.4. Для web в Docker используется Node 22, результат раздаёт backend (docs/DEPLOYMENT_GUIDE.md:114). В README.md:224–234 описана ручная сборка APK. Канал распространения iOS не установлен.

```mermaid
flowchart LR
  Login[Вход] --> Force{Смена пароля}
  Force --> Admin[App / currentTab]
  Force --> Auth[Flutter / MainNavigator]
  Admin --> Views[Разделы и модальные формы]
  Views --> Admin
  Views --> Axios
  Admin --> Axios
  Admin --> Demo[Демо в памяти]
  Auth --> Tabs[IndexedStack и Navigator]
  Tabs --> Riverpod
  Riverpod --> Hive
  Riverpod --> Services[Сервисы Dio]
  Services --> REST
  Axios --> REST
```

## Карта покрытия

|Зона|Что исследовано|Граница вывода|
|---|---|---|
|Web, 31 TS/TSX|Граф, типы, конфигурация, все 11 представлений открыты на локальных данных. Главная, пользователи, объявления и вход проверены глубже|Для расписания, столовой, заявок, рейтингов, историй, домов, пансиона и аудита открытие не доказывает CRUD|
|Flutter, 81 Dart в lib|Граф и анализатор всего дерева, тесты. Подробная трассировка входа, журнала, расписания, главной, меню и пансиона|Только вход в браузере. Профиль, справочник, уведомления, истории, дедлайны, дома и рейтинг проверены выборочно по коду и существующим тестам|
|Платформы и сборки|Web release обоих клиентов, настройки CI, зависимости, ресурсы|Нет проверки подписи, магазинов, устройств, полноценного нативного запуска|
|Смежные файлы|Назначение корневых HTML, README, docs/frontend.md, архитектура API по вызовам, отдельные use cases|Демо, слайды, backend, инфраструктура и зависимости не проходили самостоятельный аудит|

[Потоки](02-architecture-audit.md) · [Проверки](16-verification.md)
