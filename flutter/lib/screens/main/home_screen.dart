import '../../widgets/self_check_in.dart';
import '../../config/school_time.dart';
import '../../providers/school_day_provider.dart';
/// Home Screen - Main Dashboard
/// Redesigned with Bento Grid layout, Stories section, and modern UI

import 'dart:ui';
import 'dart:async';
import '../../widgets/sized_image.dart';
import '../../widgets/story_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../config/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../providers/auth_provider.dart';
import '../../providers/story_provider.dart';
import '../../providers/deadline_provider.dart';
import '../../providers/schedule_provider.dart';
import '../../providers/announcement_provider.dart';
import '../../providers/canteen_provider.dart';
import '../../providers/quote_provider.dart';
import '../../models/api_models.dart';
import '../../config/app_spacing.dart';
import '../../config/app_typography.dart';
import 'schedule_screen.dart';
import 'deadline_screen.dart';
import 'story_viewer_screen.dart';
import '../canteen_menu_screen.dart';
import 'grades_screen.dart';
import 'boarding_screen.dart';
import '../../providers/grades_provider.dart';
import '../../providers/boarding_provider.dart';
import '../../widgets/notification_bell_icon.dart';
import 'notification_center_screen.dart';
import '../../config/app_localizations.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'home/news_card.dart';
import 'home/quote_card.dart';
import '../../widgets/tap_target.dart';

part 'home/cards.dart';

/// С этой ширины плитки стоят в две колонки: каждая не уже, чем на телефоне 360 dp.
const double _twoColumnsWidth = 720;
const double _threeColumnsWidth = 1100;

/// С 22:00 до 5:00 карточка дня напоминает о сне.
const int _nightStartHour = 22;
const int _nightEndHour = 5;

String _tomorrow(DateTime now) =>
    DateTime.utc(now.year, now.month, now.day + 1).toIso8601String().split('T').first;

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({Key? key}) : super(key: key);

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  /// При повороте планшета карточка переходит в другую колонку, открытая новость остаётся.
  late final _news = NewsCard(key: GlobalKey());

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _loadData(initial:true);
    });
  }

  Future<void> _loadData({bool initial=false}) async {
    final userId = ref.read(authProvider).userId ?? 'user-1';
    final role = ref.read(currentUserProvider)?.role ?? ref.read(authProvider).userRole;
    final hasStudentFeatures = role?.hasStudentFeatures ?? true;
    final canUseBoarding = role?.canUseBoarding ?? true;

    // Load stories
    ref.read(storyProvider.notifier).fetchStories();

    // Load deadlines
    if (hasStudentFeatures) {
      ref.read(deadlineProvider.notifier).fetchDeadlines(userId);
    }

    ref.read(announcementProvider.notifier).fetchAnnouncements();
    if(initial)return;
    ref.invalidate(quoteProvider);
    final date=ref.read(schoolDayProvider);
    final now=schoolNow();
    final tomorrow=_tomorrow(now);
    await Future.wait([
      ref.read(scheduleDayProvider(date).notifier).fetchSchedule(userId,date),
      if(now.hour>=_nightStartHour)ref.read(scheduleDayProvider(tomorrow).notifier).fetchSchedule(userId,tomorrow),
      ref.read(canteenProvider.notifier).fetchTodayMenu(),
      if(role?.hasPersonalGrades ?? true)ref.read(gradesProvider.notifier).loadGrades(),
      if(canUseBoarding)ref.read(boardingProvider.notifier).loadStatus(),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final currentUser = ref.watch(currentUserProvider);
    final userName = currentUser != null
        ? '${currentUser.lastName} ${currentUser.firstName}'
        : '';
    final userRole = currentUser != null ? _roleLabel(currentUser.role, loc) : '';
    final hasStudentFeatures = currentUser?.role.hasStudentFeatures ?? true;
    final hasPersonalGrades = currentUser?.role.hasPersonalGrades ?? true;
    final canUseBoarding = currentUser?.role.canUseBoarding ?? true;
    final now = ref.watch(_schoolClock);
    final minute = now.hour * 60 + now.minute;
    final lessons = ref.watch(currentScheduleProvider)?.lessons ?? const <Lesson>[];
    final lesson = lessonAt(lessons, minute);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final width = MediaQuery.sizeOf(context).width - MediaQuery.paddingOf(context).horizontal;
    final columns = width >= _threeColumnsWidth ? 3 : width >= _twoColumnsWidth ? 2 : 1;
    final hasStories = ref.watch(allStoriesProvider).isNotEmpty;
    final glance = _buildDynamicDayGlance(hasStudentFeatures, now, lesson);
    final schedule = _ScheduleCard(lesson, minute);
    final dayPair = IntrinsicHeight(child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (hasStudentFeatures) ...[
          Expanded(child: _buildDeadlinesCard()),
          const SizedBox(width: 14),
        ],
        const Expanded(child: _CafeteriaCard()),
      ],
    ));
    final stories = [if (hasStories) _buildStoriesSection()];
    final grades = [if (hasPersonalGrades) const _AcademicGpaCard()];
    final boarding = [if (canUseBoarding && currentUser?.isBoarding == true) _buildBoardingHomeWidget()];
    const quote = QuoteCard();
    final wideColumns = columns == 2
        ? [
            [glance, ...boarding, schedule, dayPair],
            [...stories, _news, ...grades, quote],
          ]
        : [
            [glance, ...stories, ...boarding, ...grades],
            [schedule, dayPair],
            [_news, quote],
          ];

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkBackgroundPrimary : AppColors.backgroundPrimary,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _loadData,
          color: isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed,
          child: CustomScrollView(
            slivers: [
              SliverToBoxAdapter(
                child: _buildTopAppBar(userName, userRole, currentUser, loc),
              ),
              SliverToBoxAdapter(child: columns == 1
                  ? Column(
                      children: [
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 6),
                          child: glance,
                        ),
                        // Лента историй на телефоне прокручивается от края до края экрана
                        if (hasStories) Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: _buildStoriesSection(edge: AppSpacing.md),
                        ),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 8),
                          child: _tileColumn([schedule, dayPair, ...grades, ...boarding, _news, quote]),
                        ),
                      ],
                    )
                  : Padding(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 6),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          for (final (index, tiles) in wideColumns.indexed) ...[
                            if (index > 0) const SizedBox(width: AppSpacing.md),
                            // Диктор и клавиатура проходят колонку целиком, а не строками через весь экран
                            Expanded(child: FocusTraversalGroup(
                              child: Semantics(
                                container: true,
                                explicitChildNodes: true,
                                child: _tileColumn(tiles),
                              ),
                            )),
                          ],
                        ],
                      ),
                    ),
              ),
              // Место под плавающую нижнюю панель
              const SliverToBoxAdapter(child: SizedBox(height: 90)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tileColumn(List<Widget> tiles) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (index, tile) in tiles.indexed) ...[
            if (index > 0) const SizedBox(height: AppSpacing.md),
            tile,
          ],
        ],
      );

  String _roleLabel(UserRole role, AppLocalizations loc) {
    switch (role) {
      case UserRole.STUDENT:
        return loc.roleStudent;
      case UserRole.TEACHER:
        return loc.roleTeacher;
      case UserRole.STAFF:
        return loc.roleStaff;
      case UserRole.ADMIN:
        return loc.roleAdmin;
    }
  }

  String _initials(String? firstName, String? lastName) {
    final f = (firstName?.isNotEmpty == true) ? firstName![0].toUpperCase() : '';
    final l = (lastName?.isNotEmpty == true) ? lastName![0].toUpperCase() : '';
    return '$l$f';
  }

  Widget _buildTopAppBar(String userName, String userRole, User? currentUser, AppLocalizations loc) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final initials = _initials(currentUser?.firstName, currentUser?.lastName);
    final group = currentUser?.groupName;
    final roleWithClass = (group != null && group.isNotEmpty)
        ? '$group • $userRole'
        : userRole;

    return Container(
      padding: const EdgeInsets.fromLTRB(AppSpacing.md + 4, AppSpacing.md, AppSpacing.md + 4, 10),
      child: Row(
        children: [
          // Noble Squircle Avatar
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              gradient: isDark ? null : AppColors.primaryGradient,
              color: isDark ? AppColors.darkPrimaryContainer : null,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: isDark ? const Color(0x33FFFFFF) : const Color(0x1A8B0000),
                width: 1,
              ),
            ),
            child: Center(
              child: Text(
                initials.isNotEmpty ? initials : 'ГП',
                style: const TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                ),
              ),
            ),
          ),
          const SizedBox(width: 12),
          // Name and Role
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  userName.isNotEmpty ? userName : loc.translate('gymnasist'),
                  style: TextStyle(
                    fontFamily: 'Manrope',
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.5,
                    color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  roleWithClass,
                  style: TextStyle(
                    fontFamily: 'Inter',
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          NotificationBellIcon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationCenterScreen()))),
          const SizedBox(width: 10),
          Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: isDark ? AppColors.darkSurfaceContainerHigh : Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder,
                width: 0.8,
              ),
            ),
            child: Opacity(
              opacity: 0.9,
              child: Image.asset(
                'assets/images/primakov_logo.png',
                width: 22,
                height: 22,
                fit: BoxFit.contain,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDynamicDayGlance(bool hasStudentFeatures, DateTime now, Lesson? lesson) {
    final loc = AppLocalizations.of(context);
    final schedule = ref.watch(currentScheduleProvider);
    final deadlines = hasStudentFeatures ? ref.watch(allDeadlinesProvider) : const <Deadline>[];
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final daily = ref.watch(scheduleDayProvider(ref.watch(schoolDayProvider)));
    final nowMinutes = now.hour * 60 + now.minute;

    String badgeText = loc.badgeNow;
    Color badgeColor = isDark ? AppColors.darkPrimary : AppColors.primary;
    Color badgeBg = isDark ? AppColors.darkPastelRed : AppColors.pastelRed;
    IconData icon = LucideIcons.clock;
    String headline = loc.translate('appName');
    String detail = 'Primakov Gymnasium';
    VoidCallback? onTap;

    final lessons = schedule?.lessons ?? [];
    final start = lesson == null ? null : _minutes(lesson.startTime);
    // Первый урок ищем по времени: порядок в ответе сервера не гарантирован
    final untilFirst = lesson != null && lesson == lessonAt(lessons, -1) ? start! - nowMinutes : null;
    final isLateEvening = now.hour >= _nightStartHour && lesson == null;
    final isBeforeDawn = now.hour < _nightEndHour && (lesson == null || (untilFirst ?? 0) >= 60);

    if (isLateEvening || isBeforeDawn) {
      badgeText = loc.translate('badgeNight');
      badgeColor = isDark ? const Color(0xFF9FA8DA) : const Color(0xFF3F51B5);
      badgeBg = isDark ? AppColors.darkPastelIndigo : AppColors.pastelIndigo;
      icon = LucideIcons.moon;
      headline = loc.translate('timeToSleep');
      if (isLateEvening) {
        final next = ref.watch(scheduleDayProvider(_tomorrow(now))).currentSchedule;
        final first = next == null ? null : lessonAt(next.lessons, -1);
        // Расписание на завтра не загрузилось: время не выдумываем
        detail = next == null
            ? ''
            : first == null
                ? loc.translate('noLessonsTomorrow')
                : '${loc.translate('firstLessonTomorrowAt')} ${first.startTime}';
      } else {
        detail = lesson == null
            ? (schedule == null ? '' : loc.noLessonsTodayTitle)
            : '${loc.translate('firstLessonAt')} ${lesson.startTime}';
      }
      onTap = () {
        Navigator.of(context).push(
          MaterialPageRoute(builder: (context) => const ScheduleScreen()),
        );
      };
    } else if (schedule == null && (daily.isLoading || daily.error != null)) {
      headline = daily.isLoading ? loc.loading : loc.translate('dayUnavailable');
      detail = '';
    } else if (lessons.isEmpty && now.weekday == DateTime.sunday) {
      badgeText = loc.badgeWeekend;
      badgeColor = isDark ? const Color(0xFF64B5F6) : const Color(0xFF1976D2);
      badgeBg = isDark ? AppColors.darkPastelBlue : AppColors.pastelBlue;
      icon = LucideIcons.coffee;
      headline = loc.weekendTitle;
      detail = loc.weekendSubtitle;
    } else if (lessons.isEmpty) {
      final activeDeadlines = deadlines.where((d) => d.status == DeadlineStatus.PENDING).length;
      badgeText = loc.badgeDay;
      badgeColor = isDark ? const Color(0xFF81C784) : const Color(0xFF2E7D32);
      badgeBg = isDark ? AppColors.darkPastelGreen : AppColors.pastelGreen;
      icon = LucideIcons.calendar;
      headline = loc.noLessonsTodayTitle;
      detail = activeDeadlines > 0
          ? '$activeDeadlines ${loc.translate('activeDeadlinesCount')} • ${loc.translate('checkDeadlines')}'
          : loc.freeSchedule;
      if (activeDeadlines > 0) {
        onTap = () {
          Navigator.of(context).push(
            MaterialPageRoute(builder: (context) => const DeadlineScreen()),
          );
        };
      }
    } else {
      final currentLesson = start != null && start <= nowMinutes ? lesson : null;
      final nextLesson = currentLesson == null ? lesson : null;
      final minutesUntilNext = start == null ? null : start - nowMinutes;
      if (nextLesson != null && untilFirst != null) {
        final isSoon = untilFirst < 60;
        badgeText = isSoon ? loc.badgeSoon : loc.translate('badgeToday');
        badgeColor = isSoon
            ? (isDark ? const Color(0xFFFFB74D) : const Color(0xFFE65100))
            : (isDark ? const Color(0xFF81C784) : const Color(0xFF2E7D32));
        badgeBg = isSoon
            ? (isDark ? AppColors.darkPastelAmber : AppColors.pastelAmber)
            : (isDark ? AppColors.darkPastelGreen : AppColors.pastelGreen);
        icon = isSoon ? LucideIcons.clock : LucideIcons.calendar;
        headline = isSoon
            ? '${loc.translate('untilFirstLesson')} $untilFirst ${loc.translate('minutesShort')}'
            : '${loc.translate('firstLessonAt')} ${nextLesson.startTime}';
        detail = '${nextLesson.subject} • ${loc.room} ${nextLesson.room}';
        onTap = () {
          Navigator.of(context).push(
            MaterialPageRoute(builder: (context) => const ScheduleScreen()),
          );
        };
      } else if (currentLesson != null) {
        badgeText = loc.badgeInProgress;
        badgeColor = isDark ? const Color(0xFFFF8A80) : AppColors.primaryRed;
        badgeBg = isDark ? AppColors.darkPastelRed : AppColors.pastelRed;
        icon = LucideIcons.bookOpen;
        headline = currentLesson.subject;
        final mins = _minutes(currentLesson.endTime)! - nowMinutes;
        detail = '${loc.room} ${currentLesson.room} • ${loc.translate('untilLessonEnd')} $mins ${loc.translate('minutesShort')}';
        onTap = () {
          Navigator.of(context).push(
            MaterialPageRoute(builder: (context) => const ScheduleScreen()),
          );
        };
      } else if (nextLesson != null) {
        badgeText = loc.badgeBreak;
        badgeColor = isDark ? const Color(0xFFFFB74D) : const Color(0xFFE65100);
        badgeBg = isDark ? AppColors.darkPastelAmber : AppColors.pastelAmber;
        icon = LucideIcons.utensils;
        final mins = minutesUntilNext!;
        headline = '${loc.translate('bigRecess')} ($mins ${loc.translate('minutesShort')})';
        detail = '${loc.translate('nextLesson')}: ${nextLesson.subject} (${loc.room} ${nextLesson.room}) • ${loc.translate('canteenMenuNav')}';
        onTap = () {
          Navigator.of(context).push(
            MaterialPageRoute(builder: (context) => const CanteenMenuScreen()),
          );
        };
      } else {
        final activeDeadlines = deadlines.where((d) => d.status == DeadlineStatus.PENDING).length;
        badgeText = loc.badgeFinished;
        badgeColor = isDark ? const Color(0xFF9FA8DA) : const Color(0xFF3F51B5);
        badgeBg = isDark ? AppColors.darkPastelIndigo : AppColors.pastelIndigo;
        icon = LucideIcons.moon;
        headline = loc.schoolDayOver;
        detail = activeDeadlines > 0
            ? '$activeDeadlines ${loc.translate('activeDeadlinesCount')} • ${loc.translate('checkDeadlines')}'
            : loc.goodJobToday;
        if (hasStudentFeatures) {
          onTap = () {
            Navigator.of(context).push(
              MaterialPageRoute(builder: (context) => const DeadlineScreen()),
            );
          };
        }
      }
    }

    return Material(
        color: isDark ? AppColors.darkSurfaceContainerHigh : Colors.white,
        borderRadius: BorderRadius.circular(AppSpacing.radiusXL),
        child: InkWell(
          onTap: onTap != null
              ? () {
                  HapticFeedback.lightImpact();
                  onTap!();
                }
              : null,
          borderRadius: BorderRadius.circular(AppSpacing.radiusXL),
          child: Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppSpacing.radiusXL),
              border: Border.all(
                color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder,
                width: 1.0,
              ),
            ),
            child: Row(
              children: [
                Container(
                  width: 46,
                  height: 46,
                  decoration: BoxDecoration(
                    color: badgeBg,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Icon(
                    icon,
                    color: badgeColor,
                    size: 24,
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Flexible(child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: badgeBg,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              badgeText,
                              style: AppTypography.microBadge.copyWith(
                                color: badgeColor,
                                fontSize: 10,
                              ),
                            ),
                          )),
                          if (onTap != null)
                            Icon(
                              LucideIcons.chevronRight,
                              size: 15,
                              color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                            ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        headline,
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.4,
                          color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (detail.isNotEmpty) const SizedBox(height: 2),
                      if (detail.isNotEmpty) Text(
                        detail,
                        style: TextStyle(
                          fontFamily: 'Inter',
                          fontSize: 12.5,
                          fontWeight: FontWeight.w400,
                          color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
    );
  }

  Widget _buildStoriesSection({double edge = 0}) {
    final displayStories = ref.watch(allStoriesProvider);

    return SizedBox(
      height: 114,
      child: ListView.builder(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: edge),
        itemCount: displayStories.length,
        itemBuilder: (context, index) {
          final story = displayStories[index];
          return _buildStoryItem(story, story.viewed);
        },
      ),
    );
  }

  Widget _buildStoryItem(Story story, bool isViewed) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final image = storyImage(story.imageUrl);
    return TapTarget(
      label: '${story.title}, ${AppLocalizations.of(context).translate(isViewed ? 'storyViewed' : 'storyNotViewed')}',
      onTap: () {
        HapticFeedback.lightImpact();
        final stories = ref.read(allStoriesProvider);
        if (stories.isEmpty) return;
        final displayStories = stories;

        final initialIndex = displayStories.indexWhere((s) => s.id == story.id);

        Navigator.of(context).push(
          MaterialPageRoute(
            builder: (context) => StoryViewerScreen(
              stories: displayStories,
              initialIndex: initialIndex >= 0 ? initialIndex : 0,
            ),
          ),
        );
      },
      child: Container(
        width: 74,
        margin: const EdgeInsets.only(right: 14),
        child: Column(
          children: [
            Container(
              key: ValueKey('story-ring-${story.id}'),
              width: 66,
              height: 66,
              padding: const EdgeInsets.all(2.5),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: isViewed ? null : AppColors.storyGradientRing,
                color: isViewed
                    ? (isDark ? AppColors.darkStoryViewed : AppColors.storyViewed)
                    : null,
              ),
              child: Container(
                padding: const EdgeInsets.all(2),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: isDark ? AppColors.darkBackgroundPrimary : AppColors.surface,
                ),
                child: ClipOval(
                  child: Container(
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: isViewed
                          ? (isDark ? AppColors.darkSurfaceVariant : Colors.grey.shade200)
                          : (isDark ? AppColors.darkPastelRed : AppColors.storyBackground),
                    ),
                    child: image != null
                        ? Image(
                            image: sizedImage(context, image, const Size(56, 56)),
                            width: 56,
                            height: 56,
                            fit: BoxFit.cover,
                            errorBuilder: (context, error, stackTrace) {
                              return Icon(
                                _getStoryIcon(story.title),
                                color: isViewed
                                    ? (isDark ? AppColors.darkIconGray : Colors.grey.shade400)
                                    : (isDark ? AppColors.darkPrimary : AppColors.primaryRed),
                                size: 26,
                              );
                            },
                          )
                        : Icon(
                            _getStoryIcon(story.title),
                            color: isViewed
                                ? (isDark ? AppColors.darkIconGray : Colors.grey.shade400)
                                : (isDark ? AppColors.darkPrimary : AppColors.primaryRed),
                            size: 26,
                          ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              story.title,
              style: TextStyle(
                fontFamily: 'Manrope',
                fontSize: 11,
                color: isViewed
                    ? (isDark ? AppColors.darkTextSecondary : const Color(0xFF7E848D))
                    : (isDark ? AppColors.darkTextPrimary : AppColors.textPrimary),
                fontWeight: isViewed ? FontWeight.w500 : FontWeight.w700,
              ),
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }

  IconData _getStoryIcon(String title) {
    switch (title.toLowerCase()) {
      case 'события':
        return LucideIcons.calendar;
      case 'приказы':
        return LucideIcons.fileText;
      case 'меню':
        return LucideIcons.utensils;
      case 'оценки':
        return LucideIcons.graduationCap;
      case 'разное':
        return LucideIcons.moreHorizontal;
      default:
        return LucideIcons.circle;
    }
  }



  Widget _buildDeadlinesCard() {
    final loc = AppLocalizations.of(context);
    final deadlines = ref.watch(allDeadlinesProvider);
    final activeDeadlines = deadlines.where((d) => d.status == DeadlineStatus.PENDING).toList();
    final completedDeadlines = deadlines.where((d) => d.status == DeadlineStatus.COMPLETED).toList();
    final state = ref.watch(deadlineProvider);
    final progress = deadlines.isEmpty ? 0.0 : completedDeadlines.length / deadlines.length;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      // При крупном шрифте карточка растёт
      constraints: const BoxConstraints(minHeight: 195),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkBackgroundSecondary : AppColors.backgroundSecondary,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        border: Border.all(
          color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder,
          width: 1,
        ),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        child: InkWell(
          onTap: () {
            HapticFeedback.lightImpact();
            Navigator.of(context).push(
              MaterialPageRoute(builder: (context) => const DeadlineScreen()),
            );
          },
          borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Icon(
                            LucideIcons.clock,
                            color: isDark ? AppColors.darkPrimary : AppColors.primary,
                            size: 20,
                          ),
                        ),
                        if (activeDeadlines.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              '${activeDeadlines.length}',
                              style: TextStyle(
                                fontFamily: 'Manrope',
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: isDark ? AppColors.darkPrimary : AppColors.primary,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Text(
                      loc.deadlines,
                      style: TextStyle(
                        fontFamily: 'Manrope',
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        letterSpacing: -0.3,
                        color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      state.isLoading ? loc.loading
                          : state.error != null ? loc.error
                          : deadlines.isEmpty ? loc.translate('noTasksToday')
                          : '${activeDeadlines.length} ${loc.translate('activeTasksCount')}',
                      style: TextStyle(
                        fontSize: 12,
                        color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (deadlines.isNotEmpty && state.error == null && !state.isLoading) Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Flexible(child: Text(
                          loc.translate('progress'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w500,
                            color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                          ),
                        )),
                        Text(
                          '${(progress * 100).round()}%',
                          style: TextStyle(
                            fontFamily: 'Manrope',
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: isDark ? AppColors.darkPrimary : AppColors.primary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: progress,
                        backgroundColor: isDark ? AppColors.darkSurfaceContainerHighest : const Color(0xFFF0F2F5),
                        valueColor: AlwaysStoppedAnimation<Color>(
                          isDark ? AppColors.darkPrimary : AppColors.primary,
                        ),
                        minHeight: 6,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }



  Widget _buildBoardingHomeWidget() {
    final loc = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        gradient: LinearGradient(
          colors: isDark
              ? [const Color(0xFF1B2330), const Color(0xFF161920)]
              : [const Color(0xFF1565C0), const Color(0xFF1E88E5)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(LucideIcons.building, color: Colors.white, size: 13),
                    const SizedBox(width: 4),
                    Flexible(child: Text(
                      loc.translate('boardingCampus'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontFamily: 'Manrope',
                        color: Colors.white,
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    )),
                  ],
                ),
              )),
              const SizedBox(width: 8),
              InkWell(
                onTap: () {
                  HapticFeedback.lightImpact();
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (context) => const BoardingScreen()),
                  );
                },
                child: Row(
                  children: [
                    Text(
                      loc.translate('allServices'),
                      style: const TextStyle(fontFamily: 'Manrope', color: Colors.white70, fontSize: 11),
                    ),
                    const Icon(LucideIcons.chevronRight, color: Colors.white70, size: 16),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            loc.translate('eveningCheckInTime'),
            style: const TextStyle(
              fontFamily: 'Manrope',
              fontSize: 17,
              fontWeight: FontWeight.w800,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            loc.translate('boardingDormPrompt'),
            style: const TextStyle(
              fontFamily: 'Manrope',
              fontSize: 11,
              color: Colors.white70,
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  onPressed:ref.watch(checkInPendingProvider)?null:()=>selfCheckIn(context,ref),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: const Color(0xFF1565C0),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    elevation: 0,
                    padding: const EdgeInsets.symmetric(vertical: 10),
                  ),
                  icon: const Icon(LucideIcons.checkCircle2, size: 16, color: Color(0xFF1565C0)),
                  label: Text(
                    loc.translate('imInCampus'),
                    style: const TextStyle(
                      fontFamily: 'Manrope',
                      fontWeight: FontWeight.w900,
                      fontSize: 12,
                      color: Color(0xFF1565C0),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              ElevatedButton(
                onPressed: () {
                  HapticFeedback.lightImpact();
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (context) => const BoardingScreen()),
                  );
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white.withOpacity(0.18),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  elevation: 0,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                ),
                child: Text(
                  loc.translate('takeLeave'),
                  style: const TextStyle(
                    fontFamily: 'Manrope',
                    fontWeight: FontWeight.w800,
                    fontSize: 12,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
