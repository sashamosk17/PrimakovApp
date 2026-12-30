import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/screens/main/deadline_screen.dart';
import 'package:primakov_app/screens/main/schedule_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

/// Расписание: на планшете дни слева, уроки справа; воскресенье — день отдыха (FL-71).
void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  const subject = 'Вероятность и статистика, углублённый курс';
  final friday = Clock.fixed(DateTime.utc(2026, 12, 25, 9));
  final sunday = Clock.fixed(DateTime.utc(2026, 12, 27, 9));
  final lessonCard = find.ancestor(of: find.text(subject), matching: find.byType(InkWell)).first;

  ResponseBody empty(RequestOptions o) => jsonReply(200, {'status': 'success', 'data': null});

  for (final width in [720.0, 768.0, 1280.0]) {
    testWidgets('$width: семь дней слева, уроки справа до края', (tester) async {
      await withClock(friday, () => pumpApp(tester, const ScheduleScreen(), width: width));
      final monday = tester.getRect(find.text('Понедельник'));
      final last = tester.getRect(find.text('Воскресенье'));
      final lesson = tester.getRect(lessonCard);

      expect(last.top, greaterThan(monday.bottom));
      expect(last.left, closeTo(monday.left, 1));
      expect(monday.left, lessThan(80));
      expect(lesson.left, greaterThan(last.right));
      expect(lesson.right, closeTo(width - 16, 2));
    });
  }

  testWidgets('на телефоне дни остаются лентой сверху, воскресенье видно', (tester) async {
    await withClock(friday, () => pumpApp(tester, const ScheduleScreen()));
    expect(find.text('Понедельник'), findsNothing);
    final sundayCell = tester.getRect(find.text('ВС'));
    expect(sundayCell.right, lessThan(390));
    expect(tester.getRect(lessonCard).top, greaterThan(sundayCell.bottom));
  });

  testWidgets('нажатие на день слева открывает его уроки', (tester) async {
    final asked = <String>[];
    await withClock(friday, () async {
      await pumpApp(tester, const ScheduleScreen(), width: 1024, reply: (o) {
        if (o.path.startsWith('/schedule')) asked.add(o.path.split('/').last);
        return empty(o);
      });
      await tester.tap(find.text('Вторник'));
      await tester.pumpAndSettle();
    });
    expect(asked, ['2026-12-25', '2026-12-22']);
    expect(find.text('ВТОРНИК, 22 ДЕКАБРЯ'), findsOneWidget);
    expect(find.text('Нет уроков на эту дату'), findsOneWidget);
  });

  for (final width in [390.0, 1024.0]) {
    testWidgets('$width: в воскресенье отдых и переход к дедлайнам', (tester) async {
      await withClock(sunday, () async {
        await pumpApp(tester, const ScheduleScreen(), width: width, reply: empty);
        expect(find.text('Воскресенье — день отдыха'), findsOneWidget);
        expect(find.text('Нет уроков на эту дату'), findsNothing);
        expect(find.textContaining('Уроков ·'), findsNothing);
        await tester.tap(find.text('Перейти в дедлайны'));
        await tester.pumpAndSettle();
      });
      expect(find.byType(DeadlineScreen), findsOneWidget);
    });
  }

  testWidgets('уроки в воскресенье показываются, если они есть', (tester) async {
    await withClock(sunday, () => pumpApp(tester, const ScheduleScreen()));
    expect(find.text(subject), findsWidgets);
    expect(find.text('Воскресенье — день отдыха'), findsNothing);
  });

  testWidgets('сбой загрузки в воскресенье не выдаётся за отдых', (tester) async {
    await withClock(sunday, () => pumpApp(tester, const ScheduleScreen(), reply: (o) => jsonReply(400, {'status': 'error'})));
    expect(find.text('Расписание недоступно'), findsOneWidget);
    expect(find.text('Воскресенье — день отдыха'), findsNothing);
  });

  testWidgets('у сотрудника в воскресенье нет ссылки на дедлайны', (tester) async {
    await withClock(sunday, () => pumpApp(tester, const ScheduleScreen(), role: 'STAFF', reply: empty));
    expect(find.text('Воскресенье — день отдыха'), findsOneWidget);
    expect(find.text('Перейти в дедлайны'), findsNothing);
  });

  testWidgets('на узком телефоне выбранное воскресенье прокручено в видимую часть', (tester) async {
    await withClock(sunday, () => pumpApp(tester, const ScheduleScreen(), width: 320, reply: empty));
    expect(tester.getRect(find.text('ВС')).right, lessThan(304));
  });

  testWidgets('на низком широком экране выбранный день прокручен в видимую часть', (tester) async {
    await withClock(sunday, () async {
      await pumpApp(tester, const ScheduleScreen(), width: 600, reply: empty);
      tester.view.physicalSize = const Size(844, 360);
      await tester.pumpAndSettle();
    });
    final row = tester.getRect(find.text('Воскресенье'));
    expect(row.top, greaterThan(56));
    // Снизу над содержимым плавает панель вкладок
    expect(row.bottom, lessThan(360 - 80));
  });

  testWidgets('диктор читает сначала дни, потом уроки', (tester) async {
    final handle = tester.ensureSemantics();
    await withClock(friday, () => pumpApp(tester, const ScheduleScreen(), width: 1024));
    final labels = tester.semantics.simulatedAccessibilityTraversal().map((n) => n.label).toList();
    int at(String text) => labels.indexWhere((l) => l.contains(text));
    expect(at('воскресенье, 27'), greaterThanOrEqualTo(0));
    expect(at(subject), greaterThan(at('воскресенье, 27')));
    handle.dispose();
  });

  testWidgets('поворот планшета сохраняет выбранный день', (tester) async {
    await withClock(friday, () async {
      await pumpApp(tester, const ScheduleScreen(), width: 1024, reply: empty);
      await tester.tap(find.text('Вторник'));
      await tester.pumpAndSettle();
      tester.view.physicalSize = const Size(600, 1024);
      await tester.pumpAndSettle();
    });
    expect(find.text('ВТОРНИК, 22 ДЕКАБРЯ'), findsOneWidget);
    expect(find.text('Понедельник'), findsNothing);
  });

  for (final lang in ['ru', 'en']) {
    for (final (width, height) in [(320.0, 568.0), (720.0, 360.0), (1280.0, 800.0)]) {
      for (final (day, clock) in [('пятница', friday), ('воскресенье', sunday)]) {
        testWidgets('без переполнений при крупном шрифте: $lang $width $day', (tester) async {
          tester.platformDispatcher.textScaleFactorTestValue = 1.5;
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
          await withClock(clock, () async {
            await pumpApp(tester, const ScheduleScreen(), lang: lang, width: width, dark: true, reply: day == 'пятница' ? null : empty);
            tester.view.physicalSize = Size(width, height);
            await tester.pumpAndSettle();
          });
          expect(tester.takeException(), isNull);
        });
      }
    }
  }
}
