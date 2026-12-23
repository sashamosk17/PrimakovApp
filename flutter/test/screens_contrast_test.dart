import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/app_screens.dart';

/// FL-30: контраст текста не ниже WCAG AA в светлой и тёмной теме.
/// Шрифты намеренно не загружены: буквы — сплошные прямоугольники, сглаживание не искажает цвет.
void main() {
  setUpAll(initializeDateFormatting);

  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final MapEntry(key: name, value: build) in screens.entries) {
    for (final dark in [false, true]) {
      testWidgets('$name, ${dark ? 'тёмная' : 'светлая'} тема', (tester) async {
        final handle = tester.ensureSemantics();
        await pumpApp(tester, build(), width: 600, dark: dark);
        // Широкий тестовый шрифт может не поместиться в строку: обрезание проверяет соседний тест
        tester.takeException();

        final result = await textContrastGuideline.evaluate(tester);
        expect(result.reason ?? '', isEmpty);
        handle.dispose();
        await tester.pumpWidget(const SizedBox());
        tester.takeException();
      });
    }
  }
}
