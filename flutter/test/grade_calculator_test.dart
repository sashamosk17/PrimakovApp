import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/grades.dart';
import 'package:primakov_app/screens/main/grades_screen.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

Map<String, Object?> _subject(String name, List<int> values) => {
      'subjectName': name,
      'averageScore':
          values.isEmpty ? 0 : values.reduce((a, b) => a + b) / values.length,
      'grades': [
        for (final (i, value) in values.indexed)
          {'id': '$name$i', 'value': value, 'weight': 1, 'date': '2026-12-20'},
      ],
    };

/// Открывает калькулятор: по физике одна пятёрка, по истории одна тройка.
Future<void> _open(
  WidgetTester tester, {
  String lang = 'ru',
  double width = 390,
  bool dark = false,
  List<Map<String, Object?>>? subjects,
}) async {
  await pumpApp(
    tester,
    const GradesScreen(),
    lang: lang,
    width: width,
    dark: dark,
    reply: (_) => jsonReply(200, {
      'status': 'success',
      'data': subjects ??
          [
            _subject('Физика', [5]),
            _subject('История', [3])
          ],
    }),
  );
  await tester.tap(find.byKey(const ValueKey('open-grade-calculator')));
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final target = find.byKey(ValueKey(key));
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

/// Коэффициент выбирается один раз и действует на следующие оценки.
Future<void> _add(WidgetTester tester, int value, {int? weight}) async {
  if (weight != null) await _tap(tester, 'weight-$weight');
  await _tap(tester, 'add-grade-$value');
}

String _textOf(WidgetTester tester, String key) =>
    tester.widget<Text>(find.byKey(ValueKey(key))).data!;

void main() {
  setUpAll(loadFonts);

  group('оценка и коэффициент', () {
    for (final (value, weight, score, mark) in [
      (2, 1, '3.50', '4'),
      (2, 3, '2.75', '3'),
      (3, 2, '3.67', '4'),
      (4, 3, '4.25', '4'),
      (5, 3, '5.00', '5'),
    ]) {
      testWidgets('к пятёрке добавлена $value с коэффициентом $weight',
          (tester) async {
        await _open(tester);

        await _add(tester, value, weight: weight);

        expect(_textOf(tester, 'projected-score'), score);
        expect(_textOf(tester, 'projected-mark'), mark);
        expect(find.text('$value × $weight'), findsOneWidget);
      });
    }

    testWidgets('сначала коэффициент 1, выбранный остаётся для следующих',
        (tester) async {
      await _open(tester);

      await _add(tester, 4);
      await _add(tester, 3, weight: 2);
      await _add(tester, 2);

      expect(find.text('4 × 1'), findsOneWidget);
      expect(find.text('3 × 2'), findsOneWidget);
      expect(find.text('2 × 2'), findsOneWidget);
    });
  });

  testWidgets('удаление и сброс возвращают исходный балл', (tester) async {
    await _open(tester);
    await _add(tester, 2, weight: 3);
    await _add(tester, 4, weight: 1);

    await tester.tap(find.byTooltip('Удалить').first);
    await tester.pumpAndSettle();
    expect(_textOf(tester, 'projected-score'), '4.50');

    await tester.tap(find.text('Сбросить'));
    await tester.pumpAndSettle();
    expect(_textOf(tester, 'projected-score'), '5.00');
    expect(find.text('Сбросить'), findsNothing);
  });

  testWidgets('другой предмет считается от своих оценок', (tester) async {
    await _open(tester);
    await _add(tester, 2);

    await tester.tap(find.widgetWithText(ChoiceChip, 'История'));
    await tester.pumpAndSettle();

    expect(_textOf(tester, 'projected-score'), '3.00');
    expect(find.text('2 × 1'), findsNothing);
  });

  testWidgets('без оценок итога нет, пока не добавлена первая', (tester) async {
    await _open(tester, subjects: [_subject('Химия', [])]);
    expect(_textOf(tester, 'projected-score'), '—');
    expect(_textOf(tester, 'projected-mark'), '—');

    await _add(tester, 2);
    expect(_textOf(tester, 'projected-mark'), '2');
  });

  for (final lang in ['ru', 'en']) {
    for (final dark in [false, true]) {
      testWidgets('узкий экран, много оценок: $lang, тёмная тема $dark',
          (tester) async {
        await _open(tester, lang: lang, width: 320, dark: dark);
        for (var i = 0; i < 30; i++) {
          await _add(tester, 2 + i % 4, weight: 1 + i % 3);
        }
        expect(tester.takeException(), isNull);
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      });
    }
  }

  testWidgets('английский интерфейс без русских подписей', (tester) async {
    await _open(tester, lang: 'en', subjects: [
      _subject('Physics', [5])
    ]);
    await _add(tester, 2, weight: 3);

    final sheet = find.byType(BottomSheet);
    final texts = tester
        .widgetList<Text>(
            find.descendant(of: sheet, matching: find.byType(Text)))
        .map((text) => text.data ?? '');
    expect(texts.where((text) => text.contains(RegExp('[А-Яа-я]'))), isEmpty);
  });

  testWidgets('скринридер слышит выбранный коэффициент и что удалит нажатие',
      (tester) async {
    final semantics = tester.ensureSemantics();
    await _open(tester);
    await _add(tester, 4, weight: 2);

    for (final weight in [1, 2, 3]) {
      expect(
        tester.getSemantics(find.bySemanticsLabel('Коэффициент $weight')),
        isSemantics(isButton: true, isSelected: weight == 2),
        reason: '$weight',
      );
    }
    expect(find.bySemanticsLabel(RegExp('4 × 2, Удалить')), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('крупный шрифт на узком экране не рвёт числа и слова',
      (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await _open(tester, width: 320);
    await _add(tester, 2, weight: 3);

    expect(tester.takeException(), isNull);
    for (final text in [
      find.byKey(const ValueKey('current-score')),
      find.byKey(const ValueKey('projected-score')),
      find.descendant(
        of: find.byType(BottomSheet),
        matching: find.text('Расчёт оценки'),
      ),
    ]) {
      final paragraph = tester.renderObject<RenderParagraph>(
        find.descendant(of: text, matching: find.byType(RichText)),
      );
      final longestWord = paragraph.getMinIntrinsicWidth(double.infinity);
      expect(paragraph.size.width, greaterThanOrEqualTo(longestWord));
    }
  });

  test('итог округляется как на сервере', () {
    GpaSimulator of(List<int> values) => GpaSimulator(
          summary: SubjectGradeSummary.fromJson(_subject('Физика', values)),
        );
    expect(of([4, 5]).projectedMark, 5);
    expect(of([2, 3, 2]).projectedMark, 2);
    // Сначала до сотых: 3,4975 → 3,50 → 4.
    expect(
      of([...List.filled(100, 3), ...List.filled(99, 4)]).projectedMark,
      4,
    );
    expect(of([]).projectedMark, isNull);
  });
}
