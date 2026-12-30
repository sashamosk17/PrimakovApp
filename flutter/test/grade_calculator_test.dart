import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/grades.dart';
import 'package:primakov_app/providers/grades_provider.dart';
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

/// Сначала оценка, потом коэффициент: он и добавляет оценку.
Future<void> _add(WidgetTester tester, int value, {int weight = 1}) async {
  await _tap(tester, 'grade-$value');
  await _tap(tester, 'add-weight-$weight');
}

OutlinedButton _button(WidgetTester tester, String key) =>
    tester.widget<OutlinedButton>(find.byKey(ValueKey(key)));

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

    testWidgets('сначала оценка: коэффициент ждёт её выбора', (tester) async {
      await _open(tester);
      expect(
        tester.getTopLeft(find.byKey(const ValueKey('grade-5'))).dy,
        lessThan(
            tester.getTopLeft(find.byKey(const ValueKey('add-weight-1'))).dy),
      );
      expect(_button(tester, 'add-weight-2').onPressed, isNull);

      await _tap(tester, 'grade-4');
      await _tap(tester, 'grade-3');
      expect(find.byType(InputChip), findsNothing);
      await _tap(tester, 'add-weight-2');

      expect(find.text('3 × 2'), findsOneWidget);
      expect(_button(tester, 'add-weight-2').onPressed, isNull);
    });

    testWidgets('добавление отзывается вибрацией', (tester) async {
      final haptics = <Object?>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'HapticFeedback.vibrate') {
            haptics.add(call.arguments);
          }
          return null;
        },
      );
      addTearDown(() => tester.binding.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null));
      await _open(tester);
      await _tap(tester, 'grade-5');
      haptics.clear();

      await _tap(tester, 'add-weight-1');

      expect(haptics, ['HapticFeedbackType.heavyImpact']);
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

  testWidgets('предмет без оценок виден и считается с нуля', (tester) async {
    await pumpApp(tester, const GradesScreen(),
        reply: (_) => jsonReply(200, {
              'status': 'success',
              'data': [_subject('Биология', [])],
            }));
    expect(find.text('Биология'), findsOneWidget);
    expect(find.text('Оценок пока нет'), findsOneWidget);
    expect(find.text('ср. 0.00'), findsNothing);

    await tester.tap(find.text('Калькулятор'));
    await tester.pumpAndSettle();
    await _add(tester, 5, weight: 2);
    expect(_textOf(tester, 'current-score'), '—');
    expect(_textOf(tester, 'projected-score'), '5.00');
  });

  testWidgets('расчёт по предмету из конца списка показывает его чип',
      (tester) async {
    final names = [for (var i = 1; i <= 14; i++) 'Предмет номер $i'];
    await pumpApp(tester, const GradesScreen(),
        reply: (_) => jsonReply(200, {
              'status': 'success',
              'data': [for (final name in names) _subject(name, [])],
            }));
    final button = find.text('Расчёт оценки').last;
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    await tester.pumpAndSettle();

    final chip = find.widgetWithText(ChoiceChip, names.last);
    expect(tester.widget<ChoiceChip>(chip).selected, isTrue);
    expect(chip.hitTestable(), findsOneWidget);
  });

  testWidgets('открытие экрана запрашивает свежие оценки', (tester) async {
    var values = [5];
    await pumpApp(
      tester,
      Consumer(builder: (context, ref, _) {
        ref.watch(gradesProvider);
        return Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const GradesScreen())),
            child: const Text('Открыть'),
          ),
        );
      }),
      reply: (_) => jsonReply(200, {
        'status': 'success',
        'data': [_subject('Физика', values)],
      }),
    );
    values = [5, 2];

    await tester.tap(find.text('Открыть'));
    await tester.pumpAndSettle();

    expect(find.text('ср. 3.50'), findsOneWidget);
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

  testWidgets('скринридер слышит выбранную оценку и что удалит нажатие',
      (tester) async {
    final semantics = tester.ensureSemantics();
    await _open(tester);
    await _add(tester, 4, weight: 2);

    await _tap(tester, 'grade-5');
    for (final value in [2, 3, 4, 5]) {
      expect(
        tester.getSemantics(find.bySemanticsLabel('Оценка $value')),
        isSemantics(isButton: true, isSelected: value == 5),
        reason: '$value',
      );
    }
    expect(find.bySemanticsLabel('Добавить оценку 5, Коэффициент 3'),
        findsOneWidget);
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
