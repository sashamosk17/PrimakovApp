# Flutter • FL-*
Из flutter/ (SDK как в .github/workflows/ci.yml):
- flutter pub get
- flutter analyze --no-fatal-infos
- flutter test --dart-define=API_BASE_URL=http://127.0.0.1:13000/api (для одного теста добавь путь test/..._test.dart)
- flutter devices, затем flutter run -d chrome --dart-define=API_BASE_URL=http://127.0.0.1:13000/api с запущенным стендом. Android Emulator использует 10.0.2.2 вместо 127.0.0.1. Без define клиент отклоняет конфигурацию. Для выпуска нужен HTTPS.
- node ../scripts/perf/check.mjs (бюджет размера; правила — docs/engineering/performance.md)

От lib/screens и widgets проследи состояние Riverpod в providers, вызовы Dio в services/api и модели в models. Для offline проверь services/cache и смену пользователя. Для UI сначала widget-тест с ProviderScope и overrides, проверь загрузку, данные, пустой ответ и сбой.

Из корня открой .claude/rules/dart-coding-style.md и dart-patterns.md для кода, dart-testing.md для тестов, dart-security.md для сессии, сети и хранения. Экраны сверяй с docs/frontend.md, контракты с docs/api_and_interfaces.md.
