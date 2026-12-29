/// Services Screen - Bento Grid 2.0 & Campus Directory

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../utils/directory_search_debouncer.dart';
import '../../config/app_spacing.dart';
import '../canteen_menu_screen.dart';
import '../../features/campus_map/ui/campus_map_screen.dart';
import '../requests/requests_screen.dart';
import '../announcements_screen.dart';
import '../teacher_ratings_screen.dart';
import '../statistics/teaching_statistics_screen.dart';
import '../survey/survey_results_screen.dart';
import '../survey/surveys_screen.dart';
import 'schedule_screen.dart';
import 'people_directory_screen.dart';
import 'user_profile_detail_screen.dart';
import 'grades_screen.dart';
import 'house_cup_screen.dart';
import 'boarding_screen.dart';
import '../../providers/auth_provider.dart';
import '../../providers/user_provider.dart';
import '../../models/api_models.dart';
import '../../widgets/user_avatar.dart';

class ServicesScreen extends ConsumerStatefulWidget {
  const ServicesScreen({Key? key}) : super(key: key);

  @override
  ConsumerState<ServicesScreen> createState() => _ServicesScreenState();
}

class _ServicesScreenState extends ConsumerState<ServicesScreen> {
  String _query = '';
  late final _search = DirectorySearchDebouncer(
    (query) => setState(() => _query = query),
  );

  final TextEditingController _searchController = TextEditingController();
  bool get _isSearching => _query.isNotEmpty;

  @override
  void dispose() {
    _search.dispose();
    _searchController.dispose();
    super.dispose();
  }

  void _open(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute(builder: (context) => screen));
  }

  /// Разделы и плитки, доступные роли.
  List<({String title, List<Widget> tiles})> _groups(UserRole? role, bool isDark) {
    final l10n = AppLocalizations.of(context);
    return [
      (
        title: l10n.translate('servicesStudy'),
        tiles: [
          if (role?.hasPersonalGrades ?? true)
            _InteractiveBentoTile(
              icon: LucideIcons.graduationCap,
              title: l10n.translate('tileGrades'),
              subtitle: l10n.translate('tileGradesInfo'),
              pastelBg: isDark ? AppColors.darkPastelAmber : const Color(0xFFFFF3E0),
              iconColor: const Color(0xFFE65100),
              onTap: () => _open(const GradesScreen()),
            ),
          _InteractiveBentoTile(
            icon: LucideIcons.calendar,
            title: l10n.translate('schedule'),
            subtitle: l10n.translate('tileScheduleInfo'),
            pastelBg: isDark ? AppColors.darkPastelIndigo : AppColors.pastelIndigo,
            iconColor: const Color(0xFF3F51B5),
            onTap: () => _open(const ScheduleScreen()),
          ),
          if (role?.hasTeachingStatistics ?? false)
            _InteractiveBentoTile(
              icon: LucideIcons.barChart2,
              title: l10n.translate('tileTeaching'),
              subtitle: l10n.translate('tileTeachingInfo'),
              pastelBg: isDark ? AppColors.darkPastelBlue : AppColors.pastelBlue,
              iconColor: AppColors.pastelBlueIcon,
              onTap: () => _open(const TeachingStatisticsScreen()),
            ),
          if (role?.hasSurveyResults ?? false)
            _InteractiveBentoTile(
              icon: LucideIcons.clipboardList,
              title: l10n.translate('tileSurveyResults'),
              subtitle: l10n.translate('tileSurveysInfo'),
              pastelBg: isDark ? AppColors.darkPastelGreen : AppColors.pastelGreen,
              iconColor: AppColors.pastelGreenIcon,
              onTap: () => _open(const SurveyResultsScreen()),
            ),
          if (role?.canTakeSurveys ?? false)
            _InteractiveBentoTile(
              icon: LucideIcons.clipboardList,
              title: l10n.translate('tileSurveys'),
              subtitle: l10n.translate('tileSurveysInfo'),
              pastelBg: isDark ? AppColors.darkPastelGreen : AppColors.pastelGreen,
              iconColor: AppColors.pastelGreenIcon,
              onTap: () => _open(const SurveysScreen()),
            ),
          if (role?.canOpenRatings ?? true)
            _InteractiveBentoTile(
              icon: LucideIcons.star,
              title: l10n.translate('tileRatings'),
              subtitle: l10n.translate('tileRatingsInfo'),
              pastelBg: isDark ? AppColors.darkPastelBlue : AppColors.pastelBlue,
              iconColor: const Color(0xFF0288D1),
              onTap: () => _open(const TeacherRatingsScreen()),
            ),
        ],
      ),
      (
        title: l10n.translate('servicesLife'),
        tiles: [
          _InteractiveBentoTile(
            icon: LucideIcons.utensils,
            title: l10n.translate('tileFood'),
            subtitle: l10n.translate('tileFoodInfo'),
            pastelBg: isDark ? AppColors.darkPastelAmber : AppColors.pastelAmber,
            iconColor: const Color(0xFFE65100),
            onTap: () => _open(const CanteenMenuScreen()),
          ),
          _InteractiveBentoTile(
            icon: LucideIcons.map,
            title: l10n.translate('tileMap'),
            subtitle: l10n.translate('tileMapInfo'),
            pastelBg: isDark ? AppColors.darkPastelGreen : AppColors.pastelGreen,
            iconColor: const Color(0xFF2E7D32),
            onTap: () => _open(const CampusMapScreen()),
          ),
          if (role?.canUseBoarding ?? true)
            _InteractiveBentoTile(
              icon: LucideIcons.building,
              title: l10n.translate('tileBoarding'),
              subtitle: l10n.translate('tileBoardingInfo'),
              pastelBg: isDark ? AppColors.darkPastelIndigo : AppColors.pastelIndigo,
              iconColor: const Color(0xFF3F51B5),
              onTap: () => _open(const BoardingScreen()),
            ),
          _InteractiveBentoTile(
            icon: LucideIcons.shield,
            title: l10n.translate('tileHouse'),
            subtitle: l10n.translate('tileHouseInfo'),
            pastelBg: isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
            iconColor: AppColors.primary,
            onTap: () => _open(const HouseCupScreen()),
          ),
        ],
      ),
      (
        title: l10n.translate('servicesContact'),
        tiles: [
          _InteractiveBentoTile(
            icon: LucideIcons.lifeBuoy,
            title: l10n.translate('tileRequests'),
            subtitle: l10n.translate('tileRequestsInfo'),
            pastelBg: isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
            iconColor: isDark ? AppColors.darkPrimary : AppColors.pastelRedIcon,
            onTap: () => _open(const RequestsScreen()),
          ),
          _InteractiveBentoTile(
            icon: LucideIcons.megaphone,
            title: l10n.translate('tileAnnouncements'),
            subtitle: l10n.translate('tileAnnouncementsInfo'),
            pastelBg: isDark ? AppColors.darkPastelPink : AppColors.pastelPink,
            iconColor: const Color(0xFFC2185B),
            onTap: () => _open(const AnnouncementsScreen()),
          ),
        ],
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final scaffoldBg =
        isDark ? AppColors.darkBackgroundPrimary : AppColors.backgroundPrimary;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final primaryColor = isDark ? AppColors.darkPrimary : AppColors.primary;
    final role = ref.watch(currentUserProvider)?.role;

    return Scaffold(
      backgroundColor: scaffoldBg,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Text(
                AppLocalizations.of(context).translate('campusServices'),
                style: TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 26,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.5,
                  color: textPrimary,
                ),
              ),
              const SizedBox(height: 14),

              // Search Section - Campus People Directory
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                      child: Text(
                    AppLocalizations.of(context).translate('campusSearch'),
                    style: TextStyle(
                      fontFamily: 'Manrope',
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.3,
                      color: textPrimary,
                    ),
                  )),
                  TextButton.icon(
                    onPressed: () {
                      HapticFeedback.lightImpact();
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (context) => const PeopleDirectoryScreen(),
                        ),
                      );
                    },
                    icon: Icon(LucideIcons.contact2,
                        size: 16, color: primaryColor),
                    label: Text(
                      AppLocalizations.of(context)
                          .translate('peopleDirectoryLabel'),
                      style: TextStyle(
                        fontFamily: 'Manrope',
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: primaryColor,
                      ),
                    ),
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 4),
                      minimumSize: const Size(48, 48),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),

              // Под полосой поиска ровный фон, поэтому размывать нечего
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  decoration: BoxDecoration(
                    color: isDark
                        ? const Color(0xCC161B22)
                        : const Color(0xE6FFFFFF),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: isDark
                          ? AppColors.darkSubtleBorder
                          : AppColors.subtleBorder,
                      width: 1,
                    ),
                  ),
                  child: TextField(
                    controller: _searchController,
                    onChanged: _search.call,
                    style: TextStyle(
                      fontFamily: 'Inter',
                      fontSize: 14,
                      color: textPrimary,
                    ),
                    decoration: InputDecoration(
                      hintText: AppLocalizations.of(context)
                          .translate('campusHint'),
                      hintStyle: TextStyle(
                        fontFamily: 'Inter',
                        color: textSecondary,
                        fontSize: 13,
                      ),
                      prefixIcon: Icon(LucideIcons.search,
                          color: textSecondary, size: 18),
                      suffixIcon: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (_isSearching)
                            IconButton(
                              tooltip: MaterialLocalizations.of(context).clearButtonTooltip,
                              icon: Icon(LucideIcons.x,
                                  color: textSecondary, size: 16),
                              onPressed: () {
                                _searchController.clear();
                                _search('');
                              },
                            ),
                          IconButton(
                            tooltip: AppLocalizations.of(context)
                                .translate('campusFilter'),
                            icon: Icon(LucideIcons.slidersHorizontal,
                                color: primaryColor, size: 18),
                            onPressed: () {
                              HapticFeedback.lightImpact();
                              Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (context) =>
                                      const PeopleDirectoryScreen(),
                                ),
                              );
                            },
                          ),
                        ],
                      ),
                      filled: false,
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      contentPadding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 14),
                    ),
                  ),
                ),
              ),

              const SizedBox(height: 18),
              if (_isSearching) ...[
                Text(
                  AppLocalizations.of(context).translate('campusResults'),
                  style: TextStyle(
                    fontFamily: 'Manrope',
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: textSecondary,
                  ),
                ),
                const SizedBox(height: 8),
                Expanded(
                  child: ref
                      .watch(directorySearchProvider(
                          DirectorySearchParams(query: _query)))
                      .when(
                        loading: () =>
                            const Center(child: CircularProgressIndicator()),
                        error: (err, stack) => Center(
                          child: Text(
                            AppLocalizations.of(context)
                                .translate('campusError'),
                            style: TextStyle(color: textSecondary),
                          ),
                        ),
                        data: (users) {
                          if (users.isEmpty) {
                            return Center(
                              child: Text(
                                AppLocalizations.of(context)
                                    .translate('campusEmpty')
                                    .replaceAll('{query}', _query),
                                style: TextStyle(color: textSecondary),
                              ),
                            );
                          }

                          return ListView.builder(
                            padding: const EdgeInsets.only(bottom: 90),
                            itemCount: users.length,
                            itemBuilder: (context, index) {
                              final user = users[index];
                              return _UserResultCard(
                                user: user,
                                onTap: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (context) =>
                                          UserProfileDetailScreen(
                                        initialUser: user,
                                      ),
                                    ),
                                  );
                                },
                              );
                            },
                          );
                        },
                      ),
                ),
              ] else ...[
                Expanded(
                  child: CustomScrollView(
                    slivers: [
                      for (final (index, group) in _groups(role, isDark).indexed) ...[
                        SliverPadding(
                          padding: EdgeInsets.only(top: index == 0 ? 0 : 20, bottom: 12),
                          sliver: SliverToBoxAdapter(
                            child: Semantics(
                              header: true,
                              child: Text(
                                group.title,
                                style: TextStyle(
                                  fontFamily: 'Manrope',
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: -0.3,
                                  color: textPrimary,
                                ),
                              ),
                            ),
                          ),
                        ),
                        SliverGrid.list(
                          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                            // В разделе не больше четырёх плиток: на планшете они встают в один ряд.
                            // Крупному шрифту нужно больше места, иначе «Успеваемость» рвётся
                            crossAxisCount:
                                MediaQuery.sizeOf(context).width < MediaQuery.textScalerOf(context).scale(720) ? 2 : 4,
                            mainAxisSpacing: 12,
                            crossAxisSpacing: 12,
                            mainAxisExtent: 104 + MediaQuery.textScalerOf(context).scale(72),
                          ),
                          children: group.tiles,
                        ),
                      ],
                      const SliverPadding(padding: EdgeInsets.only(bottom: 90)),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _InteractiveBentoTile extends StatefulWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Color pastelBg;
  final Color iconColor;
  final VoidCallback onTap;

  const _InteractiveBentoTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.pastelBg,
    required this.iconColor,
    required this.onTap,
  });

  @override
  State<_InteractiveBentoTile> createState() => _InteractiveBentoTileState();
}

class _InteractiveBentoTileState extends State<_InteractiveBentoTile> {
  bool _isPressed = false;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cardBg = isDark
        ? AppColors.darkBackgroundSecondary
        : AppColors.backgroundSecondary;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;

    return AnimatedScale(
      scale: _isPressed ? 0.97 : 1.0,
      duration: const Duration(milliseconds: 120),
      curve: Curves.easeOutCubic,
      child: Material(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        child: InkWell(
          onTapDown: (_) => setState(() => _isPressed = true),
          onTapUp: (_) => setState(() => _isPressed = false),
          onTapCancel: () => setState(() => _isPressed = false),
          onTap: () {
            HapticFeedback.lightImpact();
            widget.onTap();
          },
          borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
          child: Container(
            // На 320 dp иначе «Успеваемость» рвётся посередине слова
            padding: EdgeInsets.all(MediaQuery.sizeOf(context).width < 360 ? 11 : 16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
              border: Border.all(
                color: isDark
                    ? AppColors.darkSubtleBorder
                    : AppColors.subtleBorder,
                width: 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: widget.pastelBg,
                        borderRadius: BorderRadius.circular(
                            AppSpacing.radiusTile), // 18px!
                      ),
                      child: Icon(
                        widget.icon,
                        color: widget.iconColor,
                        size: 24,
                      ),
                    ),
                    Icon(
                      LucideIcons.chevronRight,
                      size: 15,
                      color: isDark
                          ? AppColors.darkTextSecondary.withOpacity(0.5)
                          : AppColors.textSecondary.withOpacity(0.5),
                    ),
                  ],
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontFamily: 'Manrope',
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        letterSpacing: -0.3,
                        color: textPrimary,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      widget.subtitle,
                      style: TextStyle(
                        fontFamily: 'Inter',
                        fontSize: 12,
                        color: textSecondary,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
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
}

class _UserResultCard extends StatelessWidget {
  final User user;
  final VoidCallback onTap;

  const _UserResultCard({
    required this.user,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cardColor = isDark
        ? AppColors.darkBackgroundSecondary
        : AppColors.backgroundSecondary;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;

    final isTeacher = user.role == UserRole.TEACHER;
    final avatarBg = isTeacher
        ? (isDark ? AppColors.darkPastelIndigo : AppColors.pastelIndigo)
        : (isDark ? AppColors.darkPastelRed : AppColors.pastelRed);
    final avatarColor = isTeacher
        ? const Color(0xFF3F51B5)
        : (isDark ? AppColors.darkPrimary : AppColors.primaryRed);

    final fName = user.firstName.isNotEmpty ? user.firstName[0] : '';
    final lName = user.lastName.isNotEmpty ? user.lastName[0] : '';
    final initials = '$lName$fName'.isNotEmpty ? '$lName$fName' : '?';

    String roleLabel = AppLocalizations.of(context).translate('campusStudent');
    if (isTeacher) {
      roleLabel = AppLocalizations.of(context).translate('campusTeacher');
    } else if (user.role == UserRole.ADMIN) {
      roleLabel = AppLocalizations.of(context).translate('campusAdmin');
    } else if (user.role == UserRole.STAFF) {
      roleLabel = AppLocalizations.of(context).translate('campusStaff');
    }
    if (user.groupName != null && user.groupName!.isNotEmpty) {
      roleLabel = '$roleLabel • ${user.groupName}';
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder,
          width: 0.8,
        ),
      ),
      child: ListTile(
        onTap: () {
          HapticFeedback.lightImpact();
          onTap();
        },
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        leading: Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(
            color: avatarBg,
            borderRadius: BorderRadius.circular(12),
          ),
          clipBehavior: Clip.antiAlias,
          child: UserAvatar(
            user: user,
            fallback: Center(
              child: Text(
                initials,
                style: TextStyle(
                  fontFamily: 'Manrope',
                  color: avatarColor,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                ),
              ),
            ),
          ),
        ),
        title: Row(
          children: [
            Expanded(
              child: Text(
                '${user.lastName} ${user.firstName}',
                style: TextStyle(
                  fontFamily: 'Manrope',
                  color: textPrimary,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            if (user.isBirthdayToday)
              const Padding(
                padding: EdgeInsets.only(left: 4),
                child: Text('🎂', style: TextStyle(fontSize: 14)),
              ),
          ],
        ),
        subtitle: Text(
          roleLabel,
          style: TextStyle(
            fontFamily: 'Inter',
            color: textSecondary,
            fontSize: 12,
          ),
        ),
        trailing: const Icon(LucideIcons.chevronRight, size: 16),
      ),
    );
  }
}
