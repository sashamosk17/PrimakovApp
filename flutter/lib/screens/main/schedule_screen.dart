/// Shows weekly schedule with lesson cards, live lesson status, and homework details
/// Apple Human Interface • Bento Grid 2.0 • Fluid Motion

import 'dart:ui';
import '../../config/school_time.dart';
import '../../providers/school_day_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../config/app_spacing.dart';
import '../../config/app_typography.dart';
import '../../models/api_models.dart';
import '../../providers/schedule_provider.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/soft_offline_badge.dart';
import '../../widgets/notification_bell_icon.dart';
import 'notification_center_screen.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'lesson_detail_screen.dart';
import 'deadline_screen.dart';
import '../canteen_menu_screen.dart';
import '../../widgets/tap_target.dart';
import '../../widgets/centered_sliver.dart';

class ScheduleScreen extends ConsumerStatefulWidget {
  const ScheduleScreen({Key? key}) : super(key: key);

  @override
  ConsumerState<ScheduleScreen> createState() => _ScheduleScreenState();
}

class _ScheduleScreenState extends ConsumerState<ScheduleScreen> {
  DateTime? _selection;
  DateTime get _selectedDate=>_selection??DateUtils.dateOnly(schoolNow());

  String get _dateKey=>_selectedDate.toIso8601String().split('T').first;

  Future<void> _loadData() async {
    HapticFeedback.lightImpact();
    final userId=ref.read(userIdProvider);
    if(userId!=null) await ref.read(scheduleDayProvider(_dateKey).notifier).fetchSchedule(userId,_dateKey);
  }



  Future<void> _pickDate() async {
    HapticFeedback.selectionClick();
    final today = schoolNow();
    final first = DateTime(today.year - 1);
    final last = DateTime(today.year + 1, 12, 31);
    final picked = await showDatePicker(
      context: context,
      currentDate: today,
      initialDate: _selectedDate,
      firstDate: _selectedDate.isBefore(first) ? _selectedDate : first,
      lastDate: _selectedDate.isAfter(last) ? _selectedDate : last,
      locale: Localizations.localeOf(context),
      builder: (context, child) {
        final isDarkLocal = Theme.of(context).brightness == Brightness.dark;
        return Theme(
          data: Theme.of(context).copyWith(
            colorScheme: isDarkLocal
                ? const ColorScheme.dark(
                    primary: AppColors.darkPrimary,
                    onPrimary: Colors.white,
                    surface: AppColors.darkSurface,
                  )
                : const ColorScheme.light(
                    primary: AppColors.primary,
                    onPrimary: Colors.white,
                    surface: Colors.white,
                  ),
          ),
          child: child!,
        );
      },
    );

    if (mounted && picked != null && picked != _selectedDate) {
      setState(() {
        _selection = picked;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final monday = DateUtils.addDaysToDate(
      _selectedDate, DateTime.monday - _selectedDate.weekday,
    );
    final today = DateTime.parse(ref.watch(schoolDayProvider));
    final scheduleState = ref.watch(scheduleDayProvider(_dateKey));
    final schedule = scheduleState.currentSchedule;
    final scheduleLoading = scheduleState.isLoading;
    final scheduleError = scheduleState.error;

    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final scaffoldBg = isDark ? AppColors.darkBackgroundPrimary : AppColors.backgroundPrimary;
    final primaryColor = isDark ? AppColors.darkPrimary : AppColors.primary;

    return Scaffold(
      backgroundColor: scaffoldBg,
      body: RefreshIndicator(
        onRefresh: _loadData,
        color: primaryColor,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            // Glassmorphic App Bar
            SliverAppBar(
              floating: true,
              pinned: false,
              backgroundColor: isDark
                  ? const Color(0xCC0E1116)
                  : const Color(0xE6F7F8FA),
              elevation: 0,
              flexibleSpace: ClipRect(
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                  child: Container(color: Colors.transparent),
                ),
              ),
              title: Text(
                AppLocalizations.of(context).translate('schedule'),
                style: TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 24,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.5,
                  color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                ),
              ),
              actions: [
                NotificationBellIcon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationCenterScreen()))),
                IconButton(
                  tooltip: AppLocalizations.of(context).translate('pickDate'),
                  icon: Icon(LucideIcons.calendar, color: primaryColor, size: 22),
                  onPressed: _pickDate,
                ),
                const SizedBox(width: 8),
              ],
            ),

            // Offline Cache Badge
            if (scheduleState.isFromCache)
              CenteredSliver(
                sliver: SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                    child: SoftOfflineBadge(
                      lastUpdated: scheduleState.lastCachedAt,
                      onRefresh: _loadData,
                    ),
                  ),
                ),
              ),

            // Date Header
            CenteredSliver(sliver: SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(18, 12, 18, 8),
                child: Row(
                  children: [
                    Expanded(child: Text(
                      DateFormat('EEEE, d MMMM', Localizations.localeOf(context).languageCode).format(_selectedDate).toUpperCase(),
                      style: AppTypography.microBadge.copyWith(
                        color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                        letterSpacing: 1.2,
                        fontSize: 11,
                      ),
                    )),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: isDark ? AppColors.darkSurfaceContainerHighest : AppColors.surfaceContainerLow,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '${AppLocalizations.of(context).translate('timetableCount')} · ${schedule?.lessons.length ?? 0}',
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: primaryColor,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            )),

            // Interactive Week Days Selector
            CenteredSliver(sliver: SliverToBoxAdapter(
              child: Container(
                height: 84,
                margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: 6,
                  itemBuilder: (context, index) {
                    final date = DateUtils.addDaysToDate(monday, index);
                    final isSelected = DateUtils.isSameDay(date, _selectedDate);
                    final isToday = DateUtils.isSameDay(date, today);

                    return TapTarget(
                      label: DateFormat('EEEE, d MMMM', Localizations.localeOf(context).languageCode).format(date),
                      selected: isSelected,
                      fill: true,
                      radius: 18,
                      onTap: () {
                        HapticFeedback.selectionClick();
                        setState(() {
                          _selection = date;
                        });
                      },
                      child: Container(
                        width: 58,
                        margin: const EdgeInsets.only(right: 10),
                        decoration: BoxDecoration(
                          gradient: isSelected
                              ? (isDark ? null : AppColors.primaryGradient)
                              : null,
                          color: isSelected
                              ? (isDark ? AppColors.darkPrimaryContainer : null)
                              : (isDark ? AppColors.darkBackgroundSecondary : Colors.white),
                          borderRadius: BorderRadius.circular(18),
                          border: isToday && !isSelected
                              ? Border.all(color: primaryColor, width: 1.5)
                              : Border.all(
                                  color: isSelected
                                      ? Colors.transparent
                                      : (isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder),
                                  width: 1,
                                ),
                          boxShadow: isSelected
                              ? [
                                  BoxShadow(
                                    color: primaryColor.withOpacity(0.25),
                                    blurRadius: 12,
                                    offset: const Offset(0, 4),
                                  ),
                                ]
                              : (isDark ? AppColors.darkCardShadow : AppColors.cardShadow),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              DateFormat('EEE', Localizations.localeOf(context).languageCode).format(date).toUpperCase(),
                              style: TextStyle(
                                fontFamily: 'Manrope',
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: isSelected
                                    ? Colors.white.withOpacity(0.85)
                                    : (isDark ? AppColors.darkTextSecondary : AppColors.textSecondary),
                                letterSpacing: 0.8,
                              ),
                            ),
                            const SizedBox(height: 5),
                            Text(
                              '${date.day}',
                              style: TextStyle(
                                fontFamily: 'Manrope',
                                fontSize: 19,
                                fontWeight: FontWeight.w700,
                                letterSpacing: -0.4,
                                color: isSelected
                                    ? Colors.white
                                    : (isDark ? AppColors.darkTextPrimary : AppColors.textPrimary),
                              ),
                            ),
                            if (isToday)
                              Container(
                                margin: const EdgeInsets.only(top: 4),
                                width: 5,
                                height: 5,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: isSelected ? Colors.white : primaryColor,
                                ),
                              ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            )),

            // Content
            if (scheduleLoading && schedule == null)
              const SliverFillRemaining(
                child: Center(child: CircularProgressIndicator()),
              )
            else if (scheduleError != null && schedule == null)
              SliverFillRemaining(
                child: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(
                        LucideIcons.alertCircle,
                        size: 52,
                        color: Color(0xFFBA1A1A),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        AppLocalizations.of(context).translate('dayUnavailable'),
                        style: TextStyle(
                          color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                        ),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 16),
                      ElevatedButton(
                        onPressed: _loadData,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: primaryColor,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        child: Text(AppLocalizations.of(context).translate('retry')),
                      ),
                    ],
                  ),
                ),
              )
            else if (schedule == null || schedule.lessons.isEmpty)
              SliverFillRemaining(
                child: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        width: 72,
                        height: 72,
                        decoration: BoxDecoration(
                          color: isDark ? AppColors.darkSurfaceContainerHigh : AppColors.surfaceContainerLow,
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          LucideIcons.calendarX,
                          size: 32,
                          color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        AppLocalizations.of(context).translate('timetableEmpty'),
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                          color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
              )
            else
              CenteredSliver(sliver: SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, index) {
                      final lesson = schedule.lessons[index];

                      // Add big break after 2nd lesson
                      if (index == 2) {
                        return Column(
                          children: [
                            _LessonCard(
                              today: DateUtils.isSameDay(today,_selectedDate),
                              lesson: lesson,
                              onTap: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (context) => LessonDetailScreen(lesson: lesson, date: _selectedDate),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 14),
                            _BigBreakCard(),
                            const SizedBox(height: 14),
                          ],
                        );
                      }

                      return Padding(
                        padding: const EdgeInsets.only(bottom: 14),
                        child: _LessonCard(
                          today: DateUtils.isSameDay(today,_selectedDate),
                          lesson: lesson,
                          onTap: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (context) => LessonDetailScreen(lesson: lesson, date: _selectedDate),
                              ),
                            );
                          },
                        ),
                      );
                    },
                    childCount: schedule.lessons.length,
                  ),
                ),
              )),
          ],
        ),
      ),
    );
  }
}

class _LessonCard extends StatelessWidget {
  final Lesson lesson;
  final VoidCallback onTap;

  final bool today;
  const _LessonCard({
    required this.today,
    required this.lesson,
    required this.onTap,
  });

  bool _isCurrentlyActive() {
    try {
      if(!today)return false;
      final now = schoolNow();
      final nowMinutes = now.hour * 60 + now.minute;
      final startParts = lesson.startTime.split(':');
      final endParts = lesson.endTime.split(':');
      if (startParts.length >= 2 && endParts.length >= 2) {
        final start = int.parse(startParts[0]) * 60 + int.parse(startParts[1]);
        final end = int.parse(endParts[0]) * 60 + int.parse(endParts[1]);
        return nowMinutes >= start && nowMinutes <= end;
      }
    } catch (_) {}
    return false;
  }

  String _floorLabel(BuildContext context, String room) {
    if (room.isNotEmpty && int.tryParse(room[0]) != null) {
      return '${AppLocalizations.of(context).translate('timetableFloor')} ${room[0]} • ';
    }
    return '';
  }

  void _showHomeworkDialog(BuildContext context) {
    HapticFeedback.lightImpact();
    final role = ProviderScope.containerOf(context).read(authProvider).userRole;
    final hasStudentFeatures = role?.hasStudentFeatures ?? true;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (context) {
        return Container(
          decoration: BoxDecoration(
            color: isDark ? AppColors.darkBackgroundSecondary : Colors.white,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            boxShadow: isDark ? AppColors.darkFloatingShadow : AppColors.floatingShadow,
          ),
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: isDark ? Colors.white24 : Colors.black12,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(
                      LucideIcons.bookOpen,
                      color: isDark ? AppColors.darkPrimary : AppColors.primary,
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          AppLocalizations.of(context).translate('homework'),
                          style: TextStyle(
                            fontFamily: 'Manrope',
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -0.4,
                            color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                          ),
                        ),
                        Text(
                          lesson.subject,
                          style: TextStyle(
                            fontFamily: 'Inter',
                            fontSize: 13,
                            color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.darkSurfaceContainerLow : AppColors.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(
                  lesson.homeworkDescription != null && lesson.homeworkDescription!.isNotEmpty
                      ? lesson.homeworkDescription!
                      : AppLocalizations.of(context).translate('timetableDetails'),
                  style: TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 14,
                    height: 1.5,
                    color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                  ),
                ),
              ),
              const SizedBox(height: 20),
              if (hasStudentFeatures) SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: () {
                    Navigator.of(context).pop();
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (context) => const DeadlineScreen()),
                    );
                  },
                  icon: const Icon(LucideIcons.clock, size: 16),
                  label: Text(AppLocalizations.of(context).translate('timetableDeadlines')),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: isDark ? AppColors.darkPrimary : AppColors.primary,
                    foregroundColor: isDark ? AppColors.darkOnPrimary : Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final cardColor = isDark ? AppColors.darkBackgroundSecondary : AppColors.backgroundSecondary;
    final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
    final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final primaryColor = isDark ? AppColors.darkPrimary : AppColors.primary;
    final isActive = _isCurrentlyActive();

    return Material(
      color: cardColor,
      borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
      child: InkWell(
        onTap: () {
          HapticFeedback.lightImpact();
          onTap();
        },
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        child: Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
            border: Border.all(
              color: isActive
                  ? primaryColor.withOpacity(0.6)
                  : (isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder),
              width: isActive ? 1.5 : 1.0,
            ),
            boxShadow: isActive
                ? [
                    BoxShadow(
                      color: primaryColor.withOpacity(0.12),
                      blurRadius: 18,
                      offset: const Offset(0, 6),
                    ),
                  ]
                : (isDark ? AppColors.darkCardShadow : AppColors.cardShadow),
          ),
          child: Row(
            children: [
              // Time Column
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    lesson.startTime,
                    style: TextStyle(
                      fontFamily: 'Manrope',
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.3,
                      color: isActive ? primaryColor : textPrimary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    lesson.endTime,
                    style: TextStyle(
                      fontFamily: 'Inter',
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      color: textSecondary,
                    ),
                  ),
                ],
              ),
              const SizedBox(width: 14),

              // Divider Line
              Container(
                width: 3.5,
                height: 48,
                decoration: BoxDecoration(
                  gradient: isDark ? null : AppColors.primaryGradient,
                  color: isDark ? primaryColor : null,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(width: 14),

              // Subject and Details
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            lesson.subject,
                            style: TextStyle(
                              fontFamily: 'Manrope',
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.3,
                              color: textPrimary,
                            ),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        if (isActive) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                            decoration: BoxDecoration(
                              color: isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: primaryColor.withOpacity(0.3),
                                width: 0.8,
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 6,
                                  height: 6,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    color: primaryColor,
                                    boxShadow: [
                                      BoxShadow(
                                        color: primaryColor.withOpacity(0.6),
                                        blurRadius: 4,
                                        spreadRadius: 1,
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  AppLocalizations.of(context).translate('timetableLive'),
                                  style: AppTypography.microBadge.copyWith(
                                    color: primaryColor,
                                    fontSize: 9.5,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 8,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        // Room & Floor Chip
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: isDark ? AppColors.darkSurfaceContainerHigh : AppColors.surfaceContainerLow,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                LucideIcons.mapPin,
                                color: isDark ? AppColors.darkPrimary : AppColors.primary,
                                size: 12,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                '${_floorLabel(context, lesson.room)}${AppLocalizations.of(context).translate('timetableRoom')} ${lesson.room}',
                                style: TextStyle(
                                  fontFamily: 'Inter',
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w600,
                                  color: textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        // Interactive Homework Chip
                        if (lesson.hasHomework) ...[
                          TapTarget(
                            label: '${AppLocalizations.of(context).translate('homeworkOf')}: ${lesson.subject}',
                            radius: 8,
                            onTap: () => _showHomeworkDialog(context),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 9,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(
                                  color: primaryColor.withOpacity(0.2),
                                  width: 0.8,
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    LucideIcons.pencil,
                                    size: 13,
                                    color: primaryColor,
                                  ),
                                  const SizedBox(width: 3),
                                  Text(
                                    AppLocalizations.of(context).translate('timetableHW'),
                                    style: TextStyle(
                                      fontFamily: 'Manrope',
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                      color: primaryColor,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),

              // Arrow
              Icon(
                LucideIcons.chevronRight,
                size: 15,
                color: textSecondary.withOpacity(0.6),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _BigBreakCard extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bgColor = isDark ? AppColors.darkPastelAmber : AppColors.pastelAmber;
    const accentColor = Color(0xFFE65100);

    return Material(
      color: bgColor,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: () {
          HapticFeedback.lightImpact();
          Navigator.of(context).push(
            MaterialPageRoute(builder: (context) => const CanteenMenuScreen()),
          );
        },
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: accentColor.withOpacity(0.2),
              width: 1,
            ),
          ),
          child: Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: accentColor.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(
                  LucideIcons.utensils,
                  color: accentColor,
                  size: 18,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      AppLocalizations.of(context).translate('timetableBreak'),
                      style: TextStyle(
                        fontFamily: 'Manrope',
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: accentColor,
                      ),
                    ),
                    SizedBox(height: 2),
                    Text(
                      AppLocalizations.of(context).translate('timetableMeal'),
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 11.5,
                        color: Color(0xFFBF360C),
                      ),
                    ),
                  ],
                ),
              ),
              const Icon(
                LucideIcons.chevronRight,
                color: accentColor,
                size: 15,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
