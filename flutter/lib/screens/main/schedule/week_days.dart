import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

import '../../../config/app_colors.dart';
import '../../../widgets/tap_target.dart';

/// С этой ширины расписание делится на две части: дни слева, уроки справа.
const double scheduleWideWidth = 720;

List<DateTime> _weekOf(DateTime date) {
  final monday = DateUtils.addDaysToDate(date, DateTime.monday - date.weekday);
  return [for (var i = 0; i < 7; i++) DateUtils.addDaysToDate(monday, i)];
}

String _format(BuildContext context, String pattern, DateTime date) =>
    DateFormat(pattern, Localizations.localeOf(context).languageCode).format(date);

/// Лента дней недели над уроками на телефоне.
class WeekStrip extends StatefulWidget {
  const WeekStrip({super.key, required this.selected, required this.today, required this.onSelect});

  final DateTime selected;
  final DateTime today;
  final ValueChanged<DateTime> onSelect;

  @override
  State<WeekStrip> createState() => _WeekStripState();
}

class _WeekStripState extends State<WeekStrip> {
  static const double _minCellWidth = 50;
  final _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    _revealSelected();
  }

  @override
  void didUpdateWidget(WeekStrip oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.selected != widget.selected) _revealSelected();
  }

  /// На узком телефоне семь дней не помещаются: край недели с выбранным днём прокручивается в видимую часть.
  void _revealSelected() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      final position = _scroll.position;
      final weekday = widget.selected.weekday;
      if (weekday >= DateTime.saturday) position.jumpTo(position.maxScrollExtent);
      if (weekday <= DateTime.tuesday) position.jumpTo(0);
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 84,
      margin: const EdgeInsets.symmetric(horizontal: 13, vertical: 6),
      child: LayoutBuilder(
        builder: (context, constraints) => ListView(
          controller: _scroll,
          scrollDirection: Axis.horizontal,
          itemExtent: max(_minCellWidth, constraints.maxWidth / 7),
          children: [
            for (final date in _weekOf(widget.selected))
              _DayTarget(
                date: date,
                selected: DateUtils.isSameDay(date, widget.selected),
                today: DateUtils.isSameDay(date, widget.today),
                onSelect: widget.onSelect,
                margin: const EdgeInsets.symmetric(horizontal: 3),
                builder: (context, colors) => Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      _format(context, 'EEE', date).toUpperCase(),
                      style: TextStyle(
                        fontFamily: 'Manrope',
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.8,
                        color: colors.caption,
                      ),
                    ),
                    const SizedBox(height: 5),
                    _DayNumber(date: date, color: colors.text),
                    if (colors.dot != null) ...[
                      const SizedBox(height: 4),
                      _TodayDot(color: colors.dot!),
                    ],
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Дни недели столбцом слева от уроков на планшете.
class WeekColumn extends StatefulWidget {
  const WeekColumn({super.key, required this.selected, required this.today, required this.onSelect});

  final DateTime selected;
  final DateTime today;
  final ValueChanged<DateTime> onSelect;

  @override
  State<WeekColumn> createState() => _WeekColumnState();
}

class _WeekColumnState extends State<WeekColumn> {
  final _selectedKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    _revealSelected();
  }

  @override
  void didUpdateWidget(WeekColumn oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.selected != widget.selected) _revealSelected();
  }

  /// На низком экране неделя не помещается: выбранный день прокручивается к середине столбца.
  void _revealSelected() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final row = _selectedKey.currentContext;
      if (row != null) Scrollable.ensureVisible(row, alignment: 0.5);
    });
  }

  @override
  Widget build(BuildContext context) {
    final selected = widget.selected;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final date in _weekOf(selected))
          _DayTarget(
            key: DateUtils.isSameDay(date, selected) ? _selectedKey : null,
            date: date,
            selected: DateUtils.isSameDay(date, selected),
            today: DateUtils.isSameDay(date, widget.today),
            onSelect: widget.onSelect,
            margin: const EdgeInsets.symmetric(vertical: 4),
            builder: (context, colors) => Container(
              constraints: const BoxConstraints(minHeight: 54),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(
                children: [
                  ConstrainedBox(
                    constraints: const BoxConstraints(minWidth: 28),
                    child: _DayNumber(date: date, color: colors.text),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        toBeginningOfSentenceCase(_format(context, 'EEEE', date)),
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: colors.text,
                        ),
                      ),
                    ),
                  ),
                  if (colors.dot != null) ...[
                    const SizedBox(width: 8),
                    _TodayDot(color: colors.dot!),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }
}

typedef _DayColors = ({Color text, Color caption, Color? dot});

/// Нажимаемый день: рамка, заливка и подпись для диктора одинаковы для ленты и столбца.
class _DayTarget extends StatelessWidget {
  const _DayTarget({
    super.key,
    required this.date,
    required this.selected,
    required this.today,
    required this.onSelect,
    required this.margin,
    required this.builder,
  });

  final DateTime date;
  final bool selected;
  final bool today;
  final ValueChanged<DateTime> onSelect;
  final EdgeInsets margin;
  final Widget Function(BuildContext context, _DayColors colors) builder;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primary = isDark ? AppColors.darkPrimary : AppColors.primary;
    final _DayColors colors = selected
        ? (text: Colors.white, caption: Colors.white.withOpacity(0.85), dot: today ? Colors.white : null)
        : (
            text: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
            caption: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
            dot: today ? primary : null,
          );

    return TapTarget(
      label: _format(context, 'EEEE, d MMMM', date),
      selected: selected,
      fill: true,
      radius: 18,
      onTap: () {
        HapticFeedback.selectionClick();
        onSelect(date);
      },
      child: Container(
        margin: margin,
        decoration: BoxDecoration(
          gradient: selected && !isDark ? AppColors.primaryGradient : null,
          color: selected
              ? (isDark ? AppColors.darkPrimaryContainer : null)
              : (isDark ? AppColors.darkBackgroundSecondary : Colors.white),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: selected
                ? Colors.transparent
                : today
                    ? primary
                    : (isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder),
            width: today && !selected ? 1.5 : 1,
          ),
        ),
        child: builder(context, colors),
      ),
    );
  }
}

class _DayNumber extends StatelessWidget {
  const _DayNumber({required this.date, required this.color});

  final DateTime date;
  final Color color;

  @override
  Widget build(BuildContext context) => Text(
        '${date.day}',
        style: TextStyle(
          fontFamily: 'Manrope',
          fontSize: 19,
          fontWeight: FontWeight.w700,
          letterSpacing: -0.4,
          color: color,
        ),
      );
}

class _TodayDot extends StatelessWidget {
  const _TodayDot({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) => Container(
        width: 5,
        height: 5,
        decoration: BoxDecoration(shape: BoxShape.circle, color: color),
      );
}
