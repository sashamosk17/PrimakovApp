import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/main.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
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

  // Карточка — одна кнопка, общая проверка отдельных надписей в ней не видит (FL-78)
  for (final dark in [false, true]) {
    for (final (score, status) in [(4.8, 'Претендент на медаль'), (4.0, 'Хорошист')]) {
      testWidgets('успеваемость на главной, ${dark ? 'тёмная' : 'светлая'} тема, $status', (tester) async {
        await pumpApp(tester, const MainNavigator(), width: 600, dark: dark, reply: (options) => jsonReply(200, {
          'status': 'success',
          'data': options.path.startsWith('/grades')
              ? [{'subjectName': 'Физика', 'averageScore': score, 'grades': <Object>[]}]
              : <Object>[],
        }));
        tester.view.physicalSize = const Size(600, 4000);
        await tester.pump(const Duration(milliseconds: 400));
        tester.takeException();

        final card = find.ancestor(of: find.text('Калькулятор'), matching: find.byType(InkWell)).first;
        final texts = find.descendant(of: card, matching: find.byType(Text));
        expect(find.descendant(of: card, matching: find.text(status)), findsOneWidget);
        for (final element in texts.evaluate()) {
          final text = element.widget as Text;
          expect(_contrast(text.style!.color!, _backgroundOf(element)), greaterThanOrEqualTo(4.5), reason: text.data);
        }
        for (final element in find.descendant(of: card, matching: find.byType(Icon)).evaluate()) {
          expect(_contrast((element.widget as Icon).color!, _backgroundOf(element)), greaterThanOrEqualTo(3));
        }
        await tester.pumpWidget(const SizedBox());
        tester.takeException();
      });
    }
  }
}

/// Полупрозрачные заливки контейнеров над элементом, наложенные друг на друга.
Color _backgroundOf(Element element) {
  final fills = <Color>[];
  element.visitAncestorElements((ancestor) {
    if (ancestor.widget case DecoratedBox(decoration: BoxDecoration(:final color?))) fills.add(color);
    return fills.isEmpty || fills.last.a < 1;
  });
  return fills.reversed.reduce((below, above) => Color.alphaBlend(above, below));
}

double _contrast(Color a, Color b) {
  final (first, second) = (a.computeLuminance(), b.computeLuminance());
  return (math.max(first, second) + .05) / (math.min(first, second) + .05);
}
