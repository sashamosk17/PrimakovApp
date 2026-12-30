import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../features/campus_map/ui/campus_map_screen.dart';
import '../../features/campus_map/ui/room_schedule_screen.dart';
import '../../models/api_models.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/centered_sliver.dart';
import '../teacher_ratings_screen.dart';
import 'user_profile_detail_screen.dart';

/// Урок: когда, где, кто ведёт и что задано. Кабинет — просто текст, переходы собраны в кнопках под ним.
class LessonDetailScreen extends ConsumerWidget {
  final Lesson lesson;

  /// День, на который открыт урок: с ним же откроются расписания кабинета и преподавателя.
  final DateTime? date;

  const LessonDetailScreen({
    Key? key,
    required this.lesson,
    this.date,
  }) : super(key: key);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loc = AppLocalizations.of(context);
    final colors = _Colors.of(context);
    final role = ref.watch(currentUserProvider)?.role;
    final hasTeacher = lesson.teacherId.isNotEmpty;
    final roomId = lesson.roomId;

    return Scaffold(
      appBar: AppBar(
        backgroundColor: colors.header,
        foregroundColor: colors.onHeader,
        elevation: 0,
        leading: IconButton(
          tooltip: MaterialLocalizations.of(context).backButtonTooltip,
          icon: Icon(LucideIcons.arrowLeft, color: colors.onHeader),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          loc.translate('lessonDetails'),
          style: TextStyle(color: colors.onHeader, fontSize: 18, fontWeight: FontWeight.bold),
        ),
      ),
      body: ListView(
        padding: EdgeInsets.zero,
        children: [
          _Header(lesson: lesson, date: date),
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: contentMaxWidth),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _Row(
                      icon: LucideIcons.mapPin,
                      title: loc.translate('lessonRoom').replaceAll('{x}', lesson.room),
                      subtitle: loc.translate('campusFloor').replaceAll('{n}', '${lesson.floor}'),
                    ),
                    const SizedBox(height: 12),
                    _Row(
                      icon: LucideIcons.user,
                      title: lesson.teacherName ?? loc.translate(hasTeacher ? 'teacher' : 'lessonNoTeacher'),
                      subtitle: hasTeacher ? loc.translate('lessonTeacherHint') : null,
                      onTap: hasTeacher ? () => _open(context, UserProfileDetailScreen(initialUser: _teacher, date: date)) : null,
                    ),
                    // Сотруднику сервер задания не отдаёт: «не задано» было бы неправдой
                    if (role != UserRole.STAFF) ...[
                      const SizedBox(height: 12),
                      _Homework(lesson: lesson),
                    ],
                    const SizedBox(height: 16),
                    if (roomId != null) ...[
                      _Action(
                        icon: LucideIcons.navigation,
                        label: loc.translate('lessonRoute'),
                        isMain: true,
                        onTap: () => _open(context, CampusMapScreen(roomId: roomId, date: date, startsRoute: true)),
                      ),
                      const SizedBox(height: 8),
                      _Action(
                        icon: LucideIcons.calendar,
                        label: loc.translate('lessonRoomSchedule'),
                        onTap: () => _open(context, RoomScheduleScreen(roomId: roomId, number: lesson.room, date: date)),
                      ),
                    ] else
                      Text(
                        loc.translate('lessonRoomNotOnMap'),
                        style: TextStyle(fontSize: 14, color: colors.secondary),
                      ),
                    if (hasTeacher && (role?.canRateTeachers ?? false)) ...[
                      const SizedBox(height: 8),
                      _Action(
                        icon: LucideIcons.star,
                        label: loc.translate('rateTeacher'),
                        onTap: () => _open(context, TeacherRatingsScreen(teacherId: lesson.teacherId)),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _open(BuildContext context, Widget screen) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

  /// До загрузки профиля известно только имя; сервер отдаёт его как «Фамилия Имя Отчество».
  User get _teacher {
    final names = (lesson.teacherName ?? '').trim().split(' ');
    return User(
      id: lesson.teacherId,
      email: '',
      lastName: names.first,
      firstName: names.skip(1).firstOrNull ?? '',
      middleName: names.length > 2 ? names.skip(2).join(' ') : null,
      role: UserRole.TEACHER,
      isActive: true,
    );
  }
}

class _Colors {
  _Colors.of(BuildContext context) : isDark = Theme.of(context).brightness == Brightness.dark;

  final bool isDark;

  Color get header => isDark ? AppColors.darkOnPrimaryFixed : AppColors.primaryRed;
  Color get onHeader => isDark ? AppColors.darkTextPrimary : Colors.white;
  Color get card => isDark ? AppColors.darkBackgroundSecondary : Colors.white;
  Color get border => isDark ? AppColors.darkBorderPrimary : const Color(0xFFE8E8EA);
  Color get primary => isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
  Color get secondary => isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
  Color get accent => isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed;
}

class _Header extends StatelessWidget {
  const _Header({required this.lesson, required this.date});

  final Lesson lesson;
  final DateTime? date;

  @override
  Widget build(BuildContext context) {
    final colors = _Colors.of(context);
    final language = Localizations.localeOf(context).languageCode;
    final day = switch (date) {
      final d? => toBeginningOfSentenceCase(DateFormat(language == 'ru' ? 'EEEE, d MMMM' : 'EEEE, MMMM d', language).format(d)),
      null => null,
    };
    return Container(
      padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
      decoration: BoxDecoration(
        color: colors.header,
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(24)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(lesson.subject, style: TextStyle(fontSize: 26, height: 1.2, fontWeight: FontWeight.bold, color: colors.onHeader)),
          const SizedBox(height: 8),
          Text(
            ['${lesson.startTime}–${lesson.endTime}', day].nonNulls.join(' · '),
            style: TextStyle(fontSize: 16, color: colors.onHeader),
          ),
        ],
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child, this.onTap});

  final Widget child;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = _Colors.of(context);
    return Material(
      color: colors.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: colors.border)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(onTap: onTap, child: Padding(padding: const EdgeInsets.all(16), child: child)),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.icon, required this.title, this.subtitle, this.onTap});

  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = _Colors.of(context);
    return MergeSemantics(
      child: Semantics(
        button: onTap != null,
        child: _Card(
          onTap: onTap,
          child: Row(
            children: [
              Icon(icon, size: 22, color: colors.accent),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: colors.primary)),
                    if (subtitle case final text?) Text(text, style: TextStyle(fontSize: 13, height: 1.4, color: colors.secondary)),
                  ],
                ),
              ),
              if (onTap != null) Icon(LucideIcons.chevronRight, size: 18, color: colors.secondary),
            ],
          ),
        ),
      ),
    );
  }
}

class _Homework extends StatelessWidget {
  const _Homework({required this.lesson});

  final Lesson lesson;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final colors = _Colors.of(context);
    final description = lesson.homeworkDescription?.trim() ?? '';
    if (!lesson.hasHomework) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        child: Text(loc.translate('noHomework'), style: TextStyle(fontSize: 14, color: colors.secondary)),
      );
    }
    return _Card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(LucideIcons.bookOpen, size: 18, color: colors.accent),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  loc.translate('homework'),
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: colors.secondary),
                ),
              ),
            ],
          ),
          if (description.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(description, style: TextStyle(fontSize: 16, height: 1.45, color: colors.primary)),
          ],
        ],
      ),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action({required this.icon, required this.label, required this.onTap, this.isMain = false});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool isMain;

  @override
  Widget build(BuildContext context) {
    final colors = _Colors.of(context);
    final size = const Size(48, 48);
    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
    return isMain
        ? FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: size,
              shape: shape,
              backgroundColor: AppColors.primaryRed,
              foregroundColor: Colors.white,
            ),
            onPressed: onTap,
            icon: Icon(icon, size: 18),
            label: Text(label),
          )
        : OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              minimumSize: size,
              shape: shape,
              foregroundColor: colors.primary,
              side: BorderSide(color: colors.border),
            ),
            onPressed: onTap,
            icon: Icon(icon, size: 18, color: colors.accent),
            label: Text(label),
          );
  }
}
