/// User Profile Detail Screen
/// Displays full profile, birthdate, contacts, and personal schedule for any student or teacher

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../config/app_colors.dart';
import '../../widgets/user_avatar.dart';
import '../../config/app_localizations.dart';
import '../../config/school_time.dart';
import '../../models/api_models.dart';
import '../../providers/auth_provider.dart';
import '../../providers/user_provider.dart';
import '../../widgets/tap_target.dart';

class UserProfileDetailScreen extends ConsumerStatefulWidget {
  final User initialUser;

  /// День, на котором открыть расписание; без него — сегодня.
  final DateTime? date;

  const UserProfileDetailScreen({
    Key? key,
    required this.initialUser,
    this.date,
  }) : super(key: key);

  @override
  ConsumerState<UserProfileDetailScreen> createState() => _UserProfileDetailScreenState();
}

class _UserProfileDetailScreenState extends ConsumerState<UserProfileDetailScreen> {
  /// null — сегодня.
  late DateTime? _day = widget.date;

  DateTime get _shownDay => DateUtils.dateOnly(_day ?? schoolNow());
  String get _dateKey => _shownDay.toIso8601String().split('T').first;
  bool get _isToday => _dateKey == schoolDate();

  void _shiftDay(int days) {
    HapticFeedback.selectionClick();
    setState(() => _day = DateUtils.addDaysToDate(_shownDay, days));
  }

  Widget _buildDayHeader(bool isDark, {required bool canBrowse}) {
    final loc = AppLocalizations.of(context);
    final color = isDark ? AppColors.darkTextPrimary : const Color(0xFF0F172A);
    final language = Localizations.localeOf(context).languageCode;
    final date = DateFormat(language == 'ru' ? 'EEEE, d MMMM' : 'EEEE, MMMM d', language).format(_shownDay);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          loc.translate(_isToday ? 'todaySchedule' : 'schedule'),
          style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: color),
        ),
        Row(
          children: [
            Expanded(
              child: Semantics(
                liveRegion: true,
                child: Text(toBeginningOfSentenceCase(date), style: TextStyle(fontSize: 13, color: color)),
              ),
            ),
            if (!_isToday)
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                onPressed: () => setState(() => _day = null),
                child: Text(loc.translate('roomToday')),
              ),
            if (canBrowse) IconButton(
              tooltip: loc.translate('roomDayPrevious'),
              onPressed: () => _shiftDay(-1),
              icon: Icon(LucideIcons.chevronLeft, size: 18, color: color),
            ),
            if (canBrowse) IconButton(
              tooltip: loc.translate('roomDayNext'),
              onPressed: () => _shiftDay(1),
              icon: Icon(LucideIcons.chevronRight, size: 18, color: color),
            ),
          ],
        ),
      ],
    );
  }

  Future<void> _launchUrl(String urlString) async {
    final uri = Uri.parse(urlString);
    try {
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      } else {
        _showSnackBar('Не удалось открыть ссылку: $urlString');
      }
    } catch (_) {
      _showSnackBar('Не удалось совершить действие');
    }
  }

  void _copyToClipboard(String text, String label) {
    Clipboard.setData(ClipboardData(text: text));
    HapticFeedback.lightImpact();
    _showSnackBar('$label скопирован в буфер');
  }

  void _showSnackBar(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(text),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    );
  }

  String _formatDate(String dateStr) {
    try {
      final parts = dateStr.split('-');
      if (parts.length >= 3) {
        final year = parts[0];
        final month = int.tryParse(parts[1]) ?? 1;
        final day = int.tryParse(parts[2]) ?? 1;

        const months = [
          'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
          'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
        ];
        return '$day ${months[month - 1]} $year г.';
      }
      return dateStr;
    } catch (_) {
      return dateStr;
    }
  }

  String _calculateAgeString(String dateStr) {
    try {
      final parts = dateStr.split('-');
      if (parts.length >= 3) {
        final year = int.parse(parts[0]);
        final month = int.parse(parts[1]);
        final day = int.parse(parts[2]);

        final now = DateTime.now();
        var age = now.year - year;
        if (now.month < month || (now.month == month && now.day < day)) {
          age--;
        }

        String suffix;
        if (age % 10 == 1 && age != 11) {
          suffix = 'год';
        } else if (age % 10 >= 2 && age % 10 <= 4 && (age < 10 || age > 20)) {
          suffix = 'года';
        } else {
          suffix = 'лет';
        }
        return '$age $suffix';
      }
    } catch (_) {}
    return '';
  }

  bool _isBirthdayToday(String dateStr) {
    try {
      final parts = dateStr.split('-');
      if (parts.length >= 3) {
        final month = int.parse(parts[1]);
        final day = int.parse(parts[2]);
        final now = DateTime.now();
        return now.month == month && now.day == day;
      }
    } catch (_) {}
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final userId = widget.initialUser.id;

    final profileAsync = ref.watch(userProfileProvider(userId));
    // Из урока известны только id и имя: остальное приходит с профилем
    final user = profileAsync.valueOrNull?.user ?? widget.initialUser;
    final email = _nonEmpty(user.email) ?? widget.initialUser.email;
    final isToday = _isToday;
    final viewer = ref.watch(currentUserProvider);
    // Чужое расписание сервер ученику не отдаёт, а у сотрудника уроков нет: листать нечего
    final canBrowse = user.role == UserRole.TEACHER || (user.role == UserRole.STUDENT && (viewer?.id == userId || (viewer != null && viewer.role != UserRole.STUDENT)));
    final AsyncValue<List<Lesson>> lessonsAsync = isToday
        ? profileAsync.whenData((profile) => profile.todayLessons)
        : ref.watch(userDayLessonsProvider((userId: userId, date: _dateKey)));

    final rawBirthDate = user.birthDate ?? widget.initialUser.birthDate;
    final rawPhone = user.phone ?? widget.initialUser.phone;
    final rawTelegram = user.telegram ?? widget.initialUser.telegram;

    // Сервер скрывает личные контакты чужих пользователей (VIS-01) — показываем только то, что пришло.
    final effectiveBirthDate = _nonEmpty(rawBirthDate);
    final effectivePhone = _nonEmpty(rawPhone);
    final effectiveTelegram = _nonEmpty(rawTelegram);

    final isBday = effectiveBirthDate != null && _isBirthdayToday(effectiveBirthDate);
    final ageStr = effectiveBirthDate != null ? _calculateAgeString(effectiveBirthDate) : '';

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkBackgroundPrimary : const Color(0xFFF8F9FA),
      appBar: AppBar(
        title: Text(user.role == UserRole.TEACHER ? AppLocalizations.of(context).translate('teacherProfile') : 'Профиль гимназиста'),
        backgroundColor: isDark ? AppColors.darkBackgroundSecondary : Colors.white,
        elevation: 0,
        centerTitle: true,
      ),
      body: SingleChildScrollView(
        child: Column(
          children: [
            // Header Hero Banner
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
              decoration: BoxDecoration(
                color: isDark ? AppColors.darkBackgroundSecondary : Colors.white,
                borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withAlpha(isDark ? 40 : 12),
                    blurRadius: 16,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Column(
                children: [
                  // Avatar
                  Container(
                    width: 96,
                    height: 96,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: user.role == UserRole.TEACHER
                            ? const Color(0xFF7C3AED)
                            : (isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed),
                        width: 3,
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: (user.role == UserRole.TEACHER
                                  ? const Color(0xFF7C3AED)
                                  : AppColors.primaryRed)
                              .withAlpha(50),
                          blurRadius: 12,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: ClipOval(
                      child: UserAvatar(
                        user: user,
                        fallback: _buildAvatarFallback(),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),

                  // Name
                  Text(
                    '${user.lastName} ${user.firstName}',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.bold,
                      fontFamily: 'Manrope',
                      color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 6),

                  // Role & Group badge
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: user.role == UserRole.TEACHER
                              ? const Color(0xFFF3E8FF)
                              : const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          switch (user.role) {
                            UserRole.TEACHER => 'Преподаватель',
                            UserRole.STAFF => 'Сотрудник',
                            _ => 'Учащийся',
                          },
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: user.role == UserRole.TEACHER
                                ? const Color(0xFF6B21A8)
                                : const Color(0xFF1D4ED8),
                          ),
                        ),
                      ),
                      if (user.groupName != null) ...[
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: isDark ? const Color(0xFF2C2C2E) : const Color(0xFFF1F5F9),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            user.groupName!,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              color: isDark ? Colors.white : const Color(0xFF334155),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),

                  // Birthday Celebration Banner
                  if (isBday) ...[
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFFFEF3C7), Color(0xFFFDE68A)],
                        ),
                        borderRadius: BorderRadius.circular(16),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.amber.withAlpha(40),
                            blurRadius: 8,
                            offset: const Offset(0, 2),
                          ),
                        ],
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text('🎂', style: TextStyle(fontSize: 20)),
                          SizedBox(width: 8),
                          Text(
                            'Сегодня отмечает день рождения!',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF78350F),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),

            const SizedBox(height: 20),

            // Quick Contact Buttons
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Row(
                children: [
                  Expanded(
                    child: _buildContactActionButton(
                      icon: LucideIcons.phone,
                      label: 'Звонок',
                      color: const Color(0xFF10B981),
                      onTap: effectivePhone != null
                          ? () => _launchUrl('tel:$effectivePhone')
                          : null,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: _buildContactActionButton(
                      icon: LucideIcons.mail,
                      label: 'Почта',
                      color: const Color(0xFF3B82F6),
                      onTap: email.isNotEmpty
                          ? () => _launchUrl('mailto:$email')
                          : null,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: _buildContactActionButton(
                      icon: LucideIcons.send,
                      label: 'Telegram',
                      color: const Color(0xFF0EA5E9),
                      onTap: effectiveTelegram != null
                          ? () => _launchUrl('https://t.me/${effectiveTelegram.replaceAll('@', '')}')
                          : null,
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Details Section (Birthdate, Email, Phone, Telegram)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.darkBackgroundSecondary : Colors.white,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(
                    color: isDark ? AppColors.darkBorderSecondary : const Color(0xFFE2E8F0),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Контактная информация',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        color: isDark ? AppColors.darkTextPrimary : const Color(0xFF0F172A),
                      ),
                    ),
                    const SizedBox(height: 14),

                    // Birth Date
                    if (effectiveBirthDate != null) ...[
                      _buildInfoRow(
                        icon: LucideIcons.cake,
                        title: 'Дата рождения',
                        value: '${_formatDate(effectiveBirthDate)} ($ageStr)',
                        isDark: isDark,
                      ),
                      const Divider(height: 20),
                    ],

                    // Email
                    _buildInfoRow(
                      icon: LucideIcons.atSign,
                      title: 'Корпоративная почта',
                      value: email.isEmpty ? 'Не указана' : email,
                      isDark: isDark,
                      onTap: email.isEmpty ? null : () => _copyToClipboard(email, 'Email'),
                    ),
                    const Divider(height: 20),

                    // Phone
                    _buildInfoRow(
                      icon: LucideIcons.smartphone,
                      title: 'Телефон',
                      value: effectivePhone ?? 'Не указан',
                      isDark: isDark,
                      onTap: effectivePhone != null
                          ? () => _copyToClipboard(effectivePhone, 'Телефон')
                          : null,
                    ),
                    const Divider(height: 20),

                    // Telegram
                    _buildInfoRow(
                      icon: LucideIcons.messageSquare,
                      title: 'Telegram',
                      value: effectiveTelegram ?? 'Не указан',
                      isDark: isDark,
                      onTap: effectiveTelegram != null
                          ? () => _copyToClipboard(effectiveTelegram, 'Telegram')
                          : null,
                    ),
                    // Для сегодняшнего дня повтор есть у расписания: запрос один и тот же
                    if (!isToday && profileAsync.hasError) ...[
                      const SizedBox(height: 12),
                      _buildLessonsError(isDark, () => ref.invalidate(userProfileProvider(userId))),
                    ],
                  ],
                ),
              ),
            ),

            const SizedBox(height: 24),

            // Today's Timetable Section
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.darkBackgroundSecondary : Colors.white,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(
                    color: isDark ? AppColors.darkBorderSecondary : const Color(0xFFE2E8F0),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _buildDayHeader(isDark, canBrowse: canBrowse),
                    const SizedBox(height: 14),

                    lessonsAsync.when(
                      skipLoadingOnRefresh: false,
                      loading: () => const Padding(
                        padding: EdgeInsets.symmetric(vertical: 24),
                        child: Center(child: CircularProgressIndicator()),
                      ),
                      error: (_, __) => _buildLessonsError(
                        isDark,
                        () => isToday
                            ? ref.invalidate(userProfileProvider(userId))
                            : ref.invalidate(userDayLessonsProvider((userId: userId, date: _dateKey))),
                      ),
                      data: (lessons) => lessons.isEmpty ? _buildEmptyLessons(isDark, isToday: isToday) : _buildLessonList(lessons, isDark),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 40),
          ],
        ),
      ),
    );
  }

  static String? _nonEmpty(String? value) =>
      (value == null || value.isEmpty) ? null : value;

  Widget _buildAvatarFallback() {
    final initials = '${widget.initialUser.firstName.isNotEmpty ? widget.initialUser.firstName[0] : ''}'
        '${widget.initialUser.lastName.isNotEmpty ? widget.initialUser.lastName[0] : ''}';
    return Container(
      color: widget.initialUser.role == UserRole.TEACHER
          ? const Color(0xFF7C3AED)
          : AppColors.primaryRed,
      child: Center(
        child: Text(
          initials,
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.bold,
            fontSize: 28,
          ),
        ),
      ),
    );
  }

  Widget _buildContactActionButton({
    required IconData icon,
    required String label,
    required Color color,
    required VoidCallback? onTap,
  }) {
    final enabled = onTap != null;
    return TapTarget(
      fill: true,
      radius: 16,
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration: BoxDecoration(
          color: enabled ? color.withAlpha(20) : const Color(0xFFE2E8F0),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: enabled ? color.withAlpha(60) : Colors.transparent,
          ),
        ),
        child: Column(
          children: [
            Icon(icon, color: enabled ? color : const Color(0xFF94A3B8), size: 22),
            const SizedBox(height: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.bold,
                color: enabled ? color : AppColors.textSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInfoRow({
    required IconData icon,
    required String title,
    required String value,
    required bool isDark,
    VoidCallback? onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            Icon(icon, size: 20, color: isDark ? AppColors.darkTextSecondary : const Color(0xFF64748B)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 11,
                      color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    value,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: isDark ? AppColors.darkTextPrimary : const Color(0xFF1E293B),
                    ),
                  ),
                ],
              ),
            ),
            if (onTap != null)
              Icon(
                LucideIcons.copy,
                size: 16,
                color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyLessons(bool isDark, {required bool isToday}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 18),
      child: Center(
        child: Column(
          children: [
            Icon(LucideIcons.calendarX, size: 36, color: isDark ? Colors.white30 : const Color(0xFFCBD5E1)),
            const SizedBox(height: 8),
            Text(
              isToday ? 'На сегодня уроков нет' : AppLocalizations.of(context).translate('lessonsNoneOnDay'),
              style: TextStyle(
                fontSize: 13,
                color: isDark ? Colors.white60 : const Color(0xFF64748B),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLessonList(List<Lesson> lessons, bool isDark) {
    return Column(
      children: lessons.asMap().entries.map((entry) {
        final idx = entry.key;
        final lesson = entry.value;
        return Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF2C2C2E) : const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: isDark ? Colors.white10 : const Color(0xFFE2E8F0),
              ),
            ),
            child: Row(
              children: [
                Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: isDark ? const Color(0xFF3A3A3C) : const Color(0xFFE2E8F0),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Center(
                    child: Text(
                      '${idx + 1}',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: isDark ? Colors.white : const Color(0xFF334155),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        lesson.subject,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.bold,
                          color: isDark ? Colors.white : const Color(0xFF0F172A),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Каб. ${lesson.room} • этаж ${lesson.floor}',
                        style: TextStyle(
                          fontSize: 11,
                          color: isDark ? Colors.white60 : const Color(0xFF64748B),
                        ),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      '${lesson.startTime}–${lesson.endTime}',
                      style: TextStyle(
                        fontSize: 11,
                        fontFamily: 'monospace',
                        fontWeight: FontWeight.bold,
                        color: isDark ? Colors.white70 : const Color(0xFF475569),
                      ),
                    ),
                    if (lesson.hasHomework)
                      Container(
                        margin: const EdgeInsets.only(top: 4),
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEF3C7),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: const Text(
                          'ДЗ',
                          style: TextStyle(
                            fontSize: 9,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFFB45309),
                          ),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildLessonsError(bool isDark, VoidCallback onRetry) {
    final loc = AppLocalizations.of(context);
    return Column(
      children: [
        Text(
          loc.loadFailed,
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 14, color: isDark ? Colors.white70 : const Color(0xFF64748B)),
        ),
        TextButton(onPressed: onRetry, child: Text(loc.retry)),
      ],
    );
  }
}

