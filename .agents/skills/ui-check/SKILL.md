---
name: ui-check
description: Проверить изменённый экран или явно запрошенный пользовательский сценарий PrimakovApp на локальном API.
---
Из корня запусти powershell -NoProfile -File scripts/demo.ps1 (Docker Desktop). Проверь /api/health на http://127.0.0.1:13000. Только loopback, свежий профиль.
Admin: node scripts/browser.mjs (Chrome и имеющийся puppeteer-core). Расширь сценарий под целевой экран, проверь результат на 1440 и 390 px, консоль, загрузку, пустой ответ и ошибку. Для состояний допустим перехват только в тесте. Основной путь через реальный API.
Flutter: команды из flutter/AGENTS.md, сначала widget-тест, затем запуск при доступном устройстве. Укажи фактическое покрытие и пропуски. Останови поднятый тобой стенд через powershell -NoProfile -File scripts/demo.ps1 stop.
