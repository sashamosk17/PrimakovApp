import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/app_screens.dart';

/// FL-30, FL-31: у команд есть имя и размер от 48 dp, на узком и широком экране ничего не обрезано.
void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final MapEntry(key: name, value: build) in screens.entries) {
    testWidgets('$name: подписи и цели 48 dp', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpApp(tester, build());

      final problems = <String>[];
      for (final guideline in [labeledTapTargetGuideline, androidTapTargetGuideline]) {
        final result = await guideline.evaluate(tester);
        if (!result.passed) problems.add(result.reason ?? guideline.description);
      }
      expect(problems.join('\n'), isEmpty);
      handle.dispose();
    });

    testWidgets('$name: ничего не обрезано на 320 и на ПК, RU и EN', (tester) async {
      for (final (width, lang) in [(320.0, 'ru'), (320.0, 'en'), (1440.0, 'ru')]) {
        await pumpApp(tester, build(), lang: lang, width: width);
        expect(tester.takeException(), isNull, reason: '$width $lang');
        await tester.pumpWidget(const SizedBox());
      }
    });
  }
}
