---
name: performance-audit
description: Measure-first performance audit for PrimakovApp - baseline, isolate each heavy component with A/B runs, fix, re-run the same scenario, compare with the budget. Use when rendering, caching or architecture changes, when adding heavy dependencies or large assets, for complex screens, before a release, or when asked why the app is slow or uses too much memory.
---

# Аудит производительности

Правила, цели и команды — `docs/engineering/performance.md`. Здесь только порядок.

1. **Дёшево.** `node scripts/perf/check.mjs`. Если вопрос только о размере, этого и `--analyze-size` достаточно.
2. **База.** Собери исходный коммит. Проверь, что APK новая и содержит нужный код. Минимум два прогона `frames` и один `memory`: разброс покажет, какая разница что-то значит.
3. **Изоляция.** Во временной копии проекта добавь переключатели, по одному на компонент, и собери один раз. Отключай по одному; подозреваемого выбирают числа, а не догадка. Отдельно проверяй показ и изготовление: тяжёлым может быть заполнение кэша, а не его рисование.
4. **Исправление.** Сначала падающий тест на причину (например, «запись не содержит размытий»), затем минимальная правка. Переключатели в репозиторий не попадают.
5. **Повтор** того же сценария, сравнение картинки до и после, проверка на устройстве.
6. **Итог.** Таблица «было / стало / цель», отвергнутые гипотезы, ухудшения, непроверенное. Улучшение закрепи в `scripts/perf/budget.json`.

Признаки в `dumpsys meminfo`: растёт `GL mtrack` — буферы и текстуры; `EGL mtrack` зависит от экрана; `Native Heap` — записи рисунка и декодированные картинки; рост без затухания по циклам — утечка.
