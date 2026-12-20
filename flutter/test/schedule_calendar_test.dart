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

class RecordingSchedule extends ScheduleNotifier {
  RecordingSchedule() : super(ScheduleService());
  final dates = <String>[];

  @override
  Future<void> fetchSchedule(String userId, String date) async {
    dates.add(date);
  }
}

void main() {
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
          overrides: [scheduleProvider.overrideWith((ref) => schedule)],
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
