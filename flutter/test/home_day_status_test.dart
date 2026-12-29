import 'package:clock/clock.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/screens/main/schedule_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

/// Карточка «статус дня» на главной до первого урока и ночью (FL-72).
void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  // Вторник; школьное время — UTC+3
  const today = '2027-03-02';
  const tomorrow = '2027-03-03';

  Map<String, Object> lesson(String subject, String start, String end) => {
        'id': subject,
        'subject': subject,
        'startTime': start,
        'endTime': end,
        'room': '201',
        'floor': 2,
        'teacherId': 't1',
        'hasHomework': false,
      };
  final algebra = lesson('Алгебра', '09:00', '09:45');
  final physics = lesson('Физика', '10:15', '11:00');

  /// [days] — уроки по датам; даты без записи отвечают ошибкой.
  Future<void> openAt(WidgetTester tester, String time, Map<String, List<Object>> days,
      {String lang = 'ru', String role = 'STUDENT', double width = 390, Future<void> Function()? then}) {
    final parts = time.split(':').map(int.parse).toList();
    final moment = DateTime.utc(2027, 3, 2, parts[0], parts[1]).subtract(const Duration(hours: 3));
    return withClock(Clock.fixed(moment), () async {
      await pumpApp(tester, const HomeScreen(), lang: lang, role: role, width: width, reply: (o) {
        if (!o.path.startsWith('/schedule')) return jsonReply(200, {'status': 'success', 'data': <Object>[]});
        final date = o.path.split('/').last;
        final lessons = days[date];
        if (lessons == null) return jsonReply(500, {'status': 'error'});
        return jsonReply(200, {
          'status': 'success',
          'data': {'id': date, 'groupId': 'u1', 'date': date, 'lessons': lessons},
        });
      });
      await then?.call();
    });
  }

  final school = {today: <Object>[algebra, physics], tomorrow: <Object>[physics]};

  testWidgets('ночью перед уроками: пора спать и время первого урока', (tester) async {
    for (final time in ['00:01', '04:59']) {
      await openAt(tester, time, school);
      expect(find.text('Уже поздно, пора спать'), findsOneWidget, reason: time);
      expect(find.text('Первый урок в 09:00'), findsOneWidget, reason: time);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('поздно вечером время берётся из расписания на завтра', (tester) async {
    for (final time in ['22:00', '23:59']) {
      await openAt(tester, time, school);
      expect(find.text('Уже поздно, пора спать'), findsOneWidget, reason: time);
      expect(find.text('Завтра первый урок в 10:15'), findsOneWidget, reason: time);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('вечером до 22:00 — «Учебный день завершен»', (tester) async {
    await openAt(tester, '21:59', school);
    expect(find.text('Уже поздно, пора спать'), findsNothing);
    expect(find.text('Учебный день завершен'), findsOneWidget);
  });

  testWidgets('поздно вечером в день без уроков статус тот же', (tester) async {
    await openAt(tester, '22:30', {today: [], tomorrow: [algebra]});
    expect(find.text('Уже поздно, пора спать'), findsOneWidget);
    expect(find.text('Завтра первый урок в 09:00'), findsOneWidget);
  });

  testWidgets('завтра нет уроков — так и написано', (tester) async {
    await openAt(tester, '22:30', {today: [algebra], tomorrow: []});
    expect(find.text('Уже поздно, пора спать'), findsOneWidget);
    expect(find.text('Завтра уроков нет'), findsOneWidget);
  });

  testWidgets('расписание на завтра не загрузилось — время не выдумывается', (tester) async {
    await openAt(tester, '22:30', {today: [algebra]});
    expect(find.text('Уже поздно, пора спать'), findsOneWidget);
    expect(find.textContaining('Завтра'), findsNothing);
  });

  testWidgets('сегодняшнее расписание не загрузилось — ночью всё равно пора спать', (tester) async {
    await openAt(tester, '22:30', {tomorrow: [algebra]});
    expect(find.text('Уже поздно, пора спать'), findsOneWidget);
    expect(find.text('Завтра первый урок в 09:00'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());

    await openAt(tester, '00:30', {});
    expect(find.text('Уже поздно, пора спать'), findsOneWidget);
    expect(find.text('Нет уроков на сегодня'), findsNothing);
  });

  testWidgets('учитель и сотрудник видят тот же статус', (tester) async {
    for (final role in ['TEACHER', 'STAFF']) {
      await openAt(tester, '22:30', school, role: role);
      expect(find.text('Завтра первый урок в 10:15'), findsOneWidget, reason: role);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('утром за час и больше — время первого урока без отсчёта', (tester) async {
    for (final time in ['05:00', '08:00']) {
      await openAt(tester, time, school);
      expect(find.text('Первый урок в 09:00'), findsOneWidget, reason: time);
      expect(find.text('Алгебра • Кабинет 201'), findsOneWidget, reason: time);
      expect(find.textContaining('До первого урока'), findsNothing, reason: time);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('меньше часа до урока — обратный отсчёт', (tester) async {
    for (final (time, minutes) in [('08:01', 59), ('08:35', 25), ('08:59', 1)]) {
      await openAt(tester, time, school);
      expect(find.text('До первого урока $minutes мин'), findsOneWidget, reason: time);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('первый урок ищется по времени, а не по порядку в ответе', (tester) async {
    await openAt(tester, '08:35', {today: [physics, algebra]});
    expect(find.text('До первого урока 25 мин'), findsOneWidget);
  });

  testWidgets('английский', (tester) async {
    await openAt(tester, '22:30', school, lang: 'en');
    expect(find.text('It is late, time to sleep'), findsOneWidget);
    expect(find.text('First lesson tomorrow at 10:15'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await openAt(tester, '07:00', school, lang: 'en');
    expect(find.text('First lesson at 09:00'), findsOneWidget);
  });

  testWidgets('ночная карточка открывает расписание', (tester) async {
    await openAt(tester, '22:30', school, then: () async {
      await tester.tap(find.text('Уже поздно, пора спать'));
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
      expect(find.byType(ScheduleScreen), findsOneWidget);
    });
  });

  for (final lang in ['ru', 'en']) {
    testWidgets('крупный шрифт на 320 dp: текст не обрезан, $lang', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await openAt(tester, '22:30', school, lang: lang, width: 320);
      expect(tester.takeException(), isNull);
      for (final text in lang == 'ru'
          ? ['Уже поздно, пора спать', 'Завтра первый урок в 10:15']
          : ['It is late, time to sleep', 'First lesson tomorrow at 10:15']) {
        final paragraph = tester.renderObject<RenderParagraph>(find.text(text));
        expect(paragraph.didExceedMaxLines, isFalse, reason: text);
      }
    });
  }
}
