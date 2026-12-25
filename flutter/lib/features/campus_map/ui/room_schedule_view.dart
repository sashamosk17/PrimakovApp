import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../data/indoor_repository.dart';
import '../domain/room_schedule.dart';
import '../rendering/campus_palette.dart';
import 'campus_sheet.dart';

final schoolTodayProvider = Provider.autoDispose<DateTime>((_) => schoolToday(DateTime.now()));

/// День в расписании кабинета; null — сегодня. Общий для всех кабинетов: их часто сравнивают на одну дату.
final roomDayProvider = StateProvider.autoDispose<DateTime?>((_) => null);

/// Занятия в кабинете по дням недели.
class RoomScheduleView extends ConsumerWidget {
  const RoomScheduleView({super.key, required this.roomId});

  final String roomId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loc = AppLocalizations.of(context), language = loc.locale.languageCode;
    final onSurface = Theme.of(context).colorScheme.onSurface;
    final today = ref.watch(schoolTodayProvider), day = ref.watch(roomDayProvider) ?? today;
    final monday = mondayOf(day), provider = roomWeekProvider((roomId: roomId, monday: monday));
    final week = ref.watch(provider);
    void go(DateTime? to) => ref.read(roomDayProvider.notifier).state = to == today ? null : to;
    final date = DateFormat(language == 'ru' ? 'EEEE, d MMMM' : 'EEEE, MMMM d', language).format(day);
    return Padding(
      padding: const EdgeInsets.only(top: 4, right: 8, bottom: 4),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(
            child: Semantics(
              liveRegion: true,
              child: Text(toBeginningOfSentenceCase(date), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: onSurface)),
            ),
          ),
          if (day != today) TextButton(style: TextButton.styleFrom(minimumSize: const Size(48, 48)), onPressed: () => go(null), child: Text(loc.translate('roomToday'))),
          IconButton(tooltip: loc.translate('roomDayPrevious'), onPressed: () => go(day.subtract(const Duration(days: 1))), icon: Icon(LucideIcons.chevronLeft, size: 18, color: onSurface)),
          IconButton(tooltip: loc.translate('roomDayNext'), onPressed: () => go(day.add(const Duration(days: 1))), icon: Icon(LucideIcons.chevronRight, size: 18, color: onSurface)),
        ]),
        MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.3,
          child: Row(children: [
            for (var i = 0; i < 7; i++)
              Expanded(child: _DayCell(day: monday.add(Duration(days: i)), selected: day, today: today, week: week.valueOrNull, onSelect: go)),
          ]),
        ),
        const SizedBox(height: 8),
        week.when(
          skipLoadingOnRefresh: false,
          loading: () => Padding(
            padding: const EdgeInsets.symmetric(vertical: 20),
            child: Center(child: SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2.5, semanticsLabel: loc.translate('roomScheduleLoading')))),
          ),
          error: (error, _) => _Failure(error: error, onRetry: () => ref.invalidate(provider)),
          data: (value) => _Lessons(day: value.day(day), isOwnOnly: value.isOwnOnly),
        ),
      ]),
    );
  }
}

class _DayCell extends StatelessWidget {
  const _DayCell({required this.day, required this.selected, required this.today, required this.week, required this.onSelect});

  final DateTime day;
  final DateTime selected;
  final DateTime today;
  final RoomWeek? week;
  final ValueChanged<DateTime> onSelect;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context), language = loc.locale.languageCode;
    final palette = CampusPalette.of(Theme.of(context).brightness);
    final isSelected = day == selected, count = week?.day(day)?.lessons.length ?? 0;
    final color = isSelected ? palette.onAccent : Theme.of(context).colorScheme.onSurface;
    return Semantics(
      button: true,
      selected: isSelected,
      label: [DateFormat('EEEE, d MMMM', language).format(day), if (count > 0) loc.translate('roomLessonsCount').replaceAll('{n}', '$count')].join(', '),
      excludeSemantics: true,
      onTap: () => onSelect(day),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => onSelect(day),
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          margin: const EdgeInsets.symmetric(horizontal: 1),
          padding: const EdgeInsets.symmetric(vertical: 5),
          decoration: BoxDecoration(
            color: isSelected ? palette.accent : null,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: day == today && !isSelected ? palette.accent : Colors.transparent),
          ),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(DateFormat('EE', language).format(day), maxLines: 1, style: TextStyle(fontSize: 11, color: isSelected ? color : campusSecondary(context))),
            Text('${day.day}', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: color)),
            const SizedBox(height: 2),
            Container(width: 5, height: 5, decoration: BoxDecoration(shape: BoxShape.circle, color: count > 0 ? color : Colors.transparent)),
          ]),
        ),
      ),
    );
  }
}

class _Lessons extends StatelessWidget {
  const _Lessons({required this.day, required this.isOwnOnly});

  final RoomDay? day;
  final bool isOwnOnly;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final onSurface = Theme.of(context).colorScheme.onSurface, secondary = campusSecondary(context);
    final lessons = day?.lessons ?? const <RoomLesson>[];
    final empty = !(day?.hasSchedule ?? false) ? 'roomNoSchedule' : (isOwnOnly ? 'roomLessonsNoneOwn' : 'roomLessonsNone');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (lessons.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 10), child: Text(loc.translate(empty), style: TextStyle(fontSize: 14, color: onSurface))),
      for (final l in lessons)
        MergeSemantics(
          child: Container(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(color: campusChip(context), borderRadius: BorderRadius.circular(12)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${l.start}\n${l.end}', style: TextStyle(fontSize: 13, height: 1.4, fontWeight: FontWeight.w600, color: onSurface)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(l.subject, style: TextStyle(fontSize: 14, height: 1.3, fontWeight: FontWeight.w600, color: onSurface)),
                  if (l.group != null || l.teacher != null) Text([l.group, l.teacher].nonNulls.join(' · '), style: TextStyle(fontSize: 12.5, height: 1.4, color: secondary)),
                ]),
              ),
            ]),
          ),
        ),
      if (isOwnOnly) Text(loc.translate('roomLessonsOwn'), style: TextStyle(fontSize: 12.5, height: 1.35, color: secondary)),
    ]);
  }
}

class _Failure extends StatelessWidget {
  const _Failure({required this.error, required this.onRetry});

  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final response = switch (error) { DioException(:final response) => response, _ => null };
    // Кабинет закрыли или сервер старше приложения: повтор не поможет
    final isGone = response?.statusCode == 404, isOffline = error is DioException && response == null;
    return Row(children: [
      Expanded(
        child: Text(
          loc.translate(isGone ? 'roomScheduleGone' : (isOffline ? 'campusNoConnection' : 'campusServerBusy')),
          style: TextStyle(fontSize: 14, height: 1.35, color: Theme.of(context).colorScheme.onSurface),
        ),
      ),
      if (!isGone) TextButton(onPressed: onRetry, child: Text(loc.translate('retry'))),
    ]);
  }
}
