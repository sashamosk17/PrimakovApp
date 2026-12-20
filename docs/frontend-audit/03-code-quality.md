# Качество кода

Порядок ревью определяется последствиями. Сначала grades_provider.dart, offline_cache_service.dart и App.tsx, затем AnnouncementsView, DashboardView, CanteenView и schedule_provider.dart. После регрессий — home_screen.dart (2380 строк) и profile_screen.dart (2716). В первом одна подписка экрана охватывает несколько карточек. Во втором следует начать с независимой секции статистики (:1011 и далее). Делить файлы на части произвольной длины нецелесообразно.

## Примеры границ

В AnnouncementsView.tsx:40–43 последовательность сейчас такая.

```tsx
onCreateAnnouncement(title, category, fullContent);
showToast("Объявление успешно опубликовано", "success");
setTitle("");
setContent("");
```

Эскиз для будущего обработчика с callback типа Promise<void>. Подтверждение должно означать именно выполненную запись. При сбое перечитывания нужен отдельный текст.

```tsx
if (pending) return;
setPending(true);
try {
  await onCreateAnnouncement(title, category, fullContent);
  setTitle("");
  setContent("");
  showToast("Объявление опубликовано", "success");
} catch (error: unknown) {
  setFormError(toMessage(error));
} finally {
  setPending(false);
}
```

В DashboardView выражение `metrics.dauCount || 1120` подменяет ноль. Для подтверждённой метрики возможен `metrics.dauCount ?? "Нет данных"` после отделения загрузки и пересмотра EMPTY_METRICS. Замены оператора недостаточно для расчётных рядов.

Вместо генерации после пустого ответа в grades_provider.dart:47–54 возможна такая граница. Идентификатор запроса меняется также при выходе, запись относится к сохранённому ключу запроса.

```dart
final fresh = await service.getMyGrades(period: key.period);
if (!mounted || requestId != activeRequest) return;
state = AsyncValue.data(fresh);
await cache.save(key, fresh);
```

Это иллюстрации для обсуждения. Отказ кеша следует обработать отдельно от отказа чтения API.

## Сигналы для сопровождения

- В src 48 лексических вхождений any по rg, среди них параметры и catch. Это не число дефектов. Начать с A2 и статуса заявки App.tsx:579. Не добавлять утверждения типов ради чистого отчёта. tsconfig.app.json включает noUnusedLocals и noUnusedParameters. Отсутствие явной строки strict не доказывает выключенную строгость.
- Oxlint отметил Date при render в StoriesView.tsx:194, UserProfileModal.tsx:26,121 и синхронные обновления в эффектах App.tsx:445, EditUserModal.tsx:34. Для вычисляемых значений предпочесть расчёт на чтении. Для формы с черновиком явно определить момент сброса. Мемоизацию добавлять только по профилю.
- Анализатор Flutter указал async gap в boarding_screen.dart:198 и house_cup_screen.dart:162. Проверять mounted именно того контекста, который используется после await. Отдельно F4. Из 293 info наиболее часты deprecated_member_use и avoid_print. Переход withOpacity → withValues проверять по цветам, замену onPopPage в main.dart:93 — по навигации.
- Граф import/export/part от main.dart оставил 11 кандидатов вне пути старта. Это три файла *_old.dart, settings_screen.dart и виджеты deadline_card, glassmorphic_app_bar, lesson_card, primakov_badge, story_card, today_schedule_widget, upcoming_deadlines_widget. Badge используется тестом primakov_design_system_test.dart:6. До удаления проверить тесты, иные точки входа и владельца. Отдельные экспорты и зависимости полностью не доказаны как неиспользуемые.
- Inline стили и повторяющиеся обработчики Dio создают две разные задачи. [Дизайн](05-design-system.md) и [контракты](08-state-and-api.md) разделены. Числовую сложность функций и полное дублирование AST не измерял.
