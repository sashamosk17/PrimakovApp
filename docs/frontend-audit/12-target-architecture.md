# Целевая архитектура

|Вариант|Сложность и миграция|Масштаб и поддержка|Вывод|
|---|---|---|---|
|Оставить структуру и исправить дефекты|Низкие|Быстро для P0, App остаётся общей точкой правок|Первый этап|
|Модули по функции внутри текущего клиента|Средние, по одному сценарию|Локальные изменения и тесты при небольшом числе правил|Рекомендую|
|Полный Feature-Sliced Design|Высокие, новые уровни и импорты|Пригоден для нескольких команд с разделённой ответственностью|Для 31 файла Web избыточен|
|Самостоятельные пакеты и сборки модулей|Высокие, требуется версионирование|Нужны независимые релизы и владельцы|Нет подтверждённой потребности|

## Возможная структура после пилота

```text
admin-web/src
  main.tsx
  App.tsx                         композиция, сессия и выбор раздела
  app/
    sections.ts                   ключ, доступность, подпись, иконка
    session.ts                    жизненный цикл входа
  api/client.ts                   транспорт
  features/
    announcements/
      api.ts
      useAnnouncements.ts
      AnnouncementsView.tsx
    users/
      api.ts
      useUsers.ts
      UsersView.tsx
    dashboard/
      metrics.ts
      DashboardView.tsx
  components/
    ui/Field.tsx
    ui/Dialog.tsx
    Header.tsx
    Sidebar.tsx
  pages/                          разделы до их очереди
  context/                        язык и уведомления
  access.ts
flutter/lib
  main.dart
  config/
    api_config.dart
    app_theme.dart
  providers/
    session_client_provider.dart
    grades_provider.dart
    schedule_provider.dart
  models/
    grades.dart
    api_models.dart
  services/
    api/grades_service.dart
    cache/offline_cache_service.dart
  screens/main/
    home_screen.dart
    home/grades_card.dart
    home/today_schedule_card.dart
    grades_screen.dart
  widgets/
    notification_bell_icon.dart
```

Создавать только при переносе конкретного поведения. Для Flutter оставить горизонтальные каталоги и локально группировать крупные экраны. Стек Riverpod, Dio, Hive, Axios и обычный React достаточен.

## Последовательность миграции

|Сейчас → цель|Изменение зависимостей|Риск и страховка|
|---|---|---|
|1. App.tsx → app/session.ts|App вызывает один переход состояния из API-события, client не импортирует React|Циклический logout. W7, тест временного пароля|
|2. App.tsx и pages/AnnouncementsView.tsx → features/announcements|Сначала извлечь api.ts с импортом ../../api/client, затем hook, последним перенести view и заменить импорт в App. Обновить пути к context и types|Двойная загрузка. W1, W2 и W6 до переноса|
|3. App.tsx и pages/UsersView.tsx → features/users|Header сообщает строку, hook владеет ключом, api возвращает проверенную страницу|Поиск и пагинация. P1A и W8|
|4. pages/DashboardView.tsx → features/dashboard|Карточки используют metrics.ts, тип сводки не импортирует форму объявления|Расчётные KPI. W3 и отдельное решение об источниках|
|5. Sidebar и App → app/sections.ts|Оба меню читают один список, доступ проверяется существующим access.ts|Скрытые разделы STAFF. Тесты роли и W9|
|6. LoginModal и AddUserModal → components/ui|Формы импортируют Field и Dialog, общие компоненты не знают ролей|Потеря фокуса. U3, W5|
|7. Flutter providers/* → session_client_provider.dart|Сервисы получают Dio через провайдер, не импортируют экраны. Сначала оценки, затем остальные|Рекурсивное чтение auth. Проверить создание клиента и F5|
|8. models/api_models.dart → models/grades.dart|Поменять импорты сервиса, провайдера и тестов журнала, временно re-export при большом числе клиентов|Дублирование типа. Проверить десериализацию G1/G2|
|9. home_screen.dart → home/*.dart|Карточки сами читают узкий ключ, родитель оставляет композицию|Повторные fetch при mount. F1/G3 и счётчик запросов|
|10. notification_bell_icon.dart остаётся на месте|Удалить импорт экрана через параметр onPressed, обновить вызывающие экраны|Маршрут возврата. A1 и тест открытия уведомления|

Пункты 1–6 и 7–10 независимы между клиентами. Изменения поведения сначала защищать тестом на текущем пути. Один перенос за изменение, проверять старый маршрут до отключения прежней реализации. Контроль графа — запрет новых циклов, импортов pages из api и screens из services, а также прямых зависимостей общих компонентов от features. Временные исключения перечислять по файлам и удалять в том же плане.
