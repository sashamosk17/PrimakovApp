import 'dart:async';
import 'package:primakov_app/config/school_time.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:clock/clock.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:primakov_app/providers/schedule_provider.dart';
import 'package:primakov_app/screens/main/schedule_screen.dart';
import 'package:primakov_app/services/api/schedule_service.dart';

class EmptyCache extends OfflineCacheService {
  @override
  Future<void> saveSchedule(String userId, String date, Schedule schedule) async {}

  @override
  Future<Schedule?> getSchedule(String userId, String date) async => null;
}

class RecordingSchedule extends ScheduleService {
  final dates = <String>[];

  @override
  Future<Schedule> getScheduleByDate(String userId, String date) async {
    dates.add(date);
    throw Exception('offline');
  }
}

class DelayedTimetable extends ScheduleService {
  final dates = <String, Completer<Schedule>>{};
  @override
  Future<Schedule> getScheduleByDate(String userId, String date) {
    if (dates.containsKey(date)) throw StateError('duplicate GET');
    return (dates[date] = Completer<Schedule>()).future;
  }

  void finish(String date, String subject) {
    dates[date]!
        .complete(Schedule(id: date, groupId: 'A', date: date, lessons: [
      Lesson(
          id: '1',
          subject: subject,
          teacherId: 'teacher',
          startTime: '08:00',
          endTime: '09:00',
          room: '101',
          floor: 1,
          hasHomework: false)
    ]));
  }
}

void main() {
  testWidgets('F1 school midnight, tomorrow resolves first, home retains today',
      (tester) async {
    final service = DelayedTimetable();
    await withClock(Clock.fixed(DateTime.utc(2027, 1, 3, 23, 30)), () async {
      await tester.pumpWidget(ProviderScope(
          overrides: [
            userIdProvider.overrideWithValue('A'),
            offlineCacheServiceProvider.overrideWithValue(EmptyCache()),
            scheduleServiceProvider.overrideWithValue(service)
          ],
          child: MaterialApp(
              localizationsDelegates: GlobalMaterialLocalizations.delegates,
              supportedLocales: const [Locale('ru', 'RU')],
              home: Column(children: [
                Consumer(
                    builder: (context, ref, _) => Text(ref
                            .watch(currentScheduleProvider)
                            ?.lessons
                            .single
                            .subject ??
                        'waiting')),
                const Expanded(child: ScheduleScreen()),
              ]))));
      await tester.pump();
      expect(service.dates.keys, [schoolDate()]);
      await tester.tap(find.text('5'));
      await tester.pump();
      service.finish('2027-01-05', 'Tuesday');
      await tester.pump();
      service.finish('2027-01-04', 'Monday');
      await tester.pumpAndSettle();
      expect(find.text('Tuesday'), findsOneWidget);
      expect(find.text('Monday'), findsOneWidget);
    });
  });

  setUpAll(() => initializeDateFormatting('ru'));
  for (final day in [
    DateTime(2026, 12, 31),
    DateTime(2027),
    DateTime(2027, 1, 2)
  ]) {
    testWidgets('F2 opens on $day and loads Monday January 4', (tester) async {
      final schedule = RecordingSchedule();
      await withClock(Clock.fixed(day), () async {
        await tester.pumpWidget(ProviderScope(
          overrides: [
            userIdProvider.overrideWithValue('A'),
            offlineCacheServiceProvider.overrideWithValue(EmptyCache()),
            scheduleServiceProvider.overrideWithValue(schedule)
          ],
          child: const MaterialApp(
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            supportedLocales: [Locale('ru', 'RU')],
            home: ScheduleScreen(),
          ),
        ));
        await tester.pumpAndSettle();
        await tester.tap(find.byIcon(LucideIcons.calendar).first);
        await tester.pumpAndSettle();
        final picker =
            tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
        expect(picker.lastDate.isBefore(DateTime(2027, 1, 4)), isFalse);
        expect(picker.initialDate, day);
        if (day.month == 12) {
          await tester.tap(find.byTooltip('Следующий месяц'));
          await tester.pumpAndSettle();
        }
        await tester.tap(find.descendant(
            of: find.byType(CalendarDatePicker), matching: find.text('4')));
        await tester.tap(find.byType(TextButton).last);
        await tester.pumpAndSettle();
        expect(schedule.dates,
            [day.toIso8601String().split('T').first, '2027-01-04']);
        expect(find.text('4'), findsOneWidget);
        await tester.tap(find.text('5'));
        await tester.pumpAndSettle();
        expect(schedule.dates.last, '2027-01-05');
      });
    });
  }
}
