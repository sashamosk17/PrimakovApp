import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../models/api_models.dart';
import '../../../providers/ui_provider.dart';
import 'profile_section.dart';

Future<void> showNotificationSettings(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      constraints: const BoxConstraints(maxWidth: 640),
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkBackgroundPrimary
          : AppColors.backgroundPrimary,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (_) => const NotificationSettingsSheet(),
    );

/// Что сейчас включено: подпись строки «Уведомления» в профиле.
String notificationSummary(AppLocalizations loc, NotificationSettings settings) {
  final topics = [
    if (settings.deadlineNotifications) loc.deadlines,
    if (settings.scheduleNotifications) loc.translate('notifySchedule'),
    if (settings.announcementNotifications) loc.translate('notifyNews'),
  ];
  if (!settings.pushEnabled || topics.isEmpty) return loc.translate('notifyOff');
  return [topics.first, for (final topic in topics.skip(1)) topic.toLowerCase()].join(', ');
}

class NotificationSettingsSheet extends ConsumerStatefulWidget {
  const NotificationSettingsSheet({super.key});

  @override
  ConsumerState<NotificationSettingsSheet> createState() => _NotificationSettingsSheetState();
}

class _NotificationSettingsSheetState extends ConsumerState<NotificationSettingsSheet> {
  bool _isSaving = false;
  bool _hasFailed = false;

  Future<void> _save(NotificationSettings settings) async {
    setState(() {
      _isSaving = true;
      _hasFailed = false;
    });
    final isSaved = await ref.read(uiProvider.notifier).updateNotificationSettings(settings);
    if (!mounted) return;
    setState(() {
      _isSaving = false;
      _hasFailed = !isSaved;
    });
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final scheme = Theme.of(context).colorScheme;
    final settings = ref.watch(notificationSettingsProvider);

    ValueChanged<bool>? change(NotificationSettings Function(bool) next, {bool isTopic = true}) =>
        _isSaving || (isTopic && !settings.pushEnabled) ? null : (value) => _save(next(value));

    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(20, 0, 20, 24 + MediaQuery.paddingOf(context).bottom),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text(
              loc.translate('notifications'),
              style: TextStyle(fontFamily: 'Manrope', fontSize: 20, fontWeight: FontWeight.w700, color: scheme.onSurface),
            ),
          ),
          const SizedBox(height: 16),
          ProfileSection(
            children: [
              ProfileSwitchRow(
                icon: LucideIcons.bell,
                title: loc.translate('notifyPush'),
                subtitle: loc.translate('notifyPushHint'),
                value: settings.pushEnabled,
                onChanged: change((v) => settings.copyWith(pushEnabled: v), isTopic: false),
              ),
            ],
          ),
          if (_hasFailed)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Semantics(
                liveRegion: true,
                child: Text(loc.translate('settingNotSaved'), style: TextStyle(fontSize: 13, color: scheme.error)),
              ),
            ),
          const SizedBox(height: 16),
          Text(
            loc.translate('notifyTopics'),
            style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 8),
          ProfileSection(
            children: [
              ProfileSwitchRow(
                icon: LucideIcons.clock,
                title: loc.deadlines,
                subtitle: loc.translate('notifyDeadlinesHint'),
                value: settings.deadlineNotifications,
                onChanged: change((v) => settings.copyWith(deadlineNotifications: v)),
              ),
              ProfileSwitchRow(
                icon: LucideIcons.calendarDays,
                title: loc.translate('notifySchedule'),
                subtitle: loc.translate('notifyScheduleHint'),
                value: settings.scheduleNotifications,
                onChanged: change((v) => settings.copyWith(scheduleNotifications: v)),
              ),
              ProfileSwitchRow(
                icon: LucideIcons.megaphone,
                title: loc.translate('notifyNews'),
                subtitle: loc.translate('notifyNewsHint'),
                value: settings.announcementNotifications,
                onChanged: change((v) => settings.copyWith(announcementNotifications: v)),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
