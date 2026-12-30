import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../../../models/api_models.dart';
import '../../../providers/user_provider.dart';
import 'profile_section.dart';

/// Что видят о пользователе другие: переключатели телефона и Telegram (BE-307).
class PublicProfileCard extends ConsumerStatefulWidget {
  const PublicProfileCard({super.key, required this.user, required this.onPreview, required this.onError});

  final User? user;
  final VoidCallback onPreview;
  final VoidCallback onError;

  @override
  ConsumerState<PublicProfileCard> createState() => _PublicProfileCardState();
}

class _PublicProfileCardState extends ConsumerState<PublicProfileCard> {
  bool _isSaving = false;

  Future<void> _save({bool? showPhone, bool? showTelegram}) async {
    setState(() => _isSaving = true);
    try {
      await ref.read(profileProvider.notifier).updateProfile(showPhone: showPhone, showTelegram: showTelegram);
    } catch (_) {
      // Показано прежнее значение: профиль обновляется только ответом сервера
      if (mounted) widget.onError();
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final user = widget.user;

    Widget contactSwitch(IconData icon, String title, String? contact, bool isShown, ValueChanged<bool> save) {
      final isEmpty = contact == null || contact.trim().isEmpty;
      return ProfileSwitchRow(
        icon: icon,
        title: loc.translate(title),
        subtitle: loc.translate(isEmpty ? 'contactEmpty' : (isShown ? 'contactShown' : 'contactHidden')),
        value: isShown,
        // Открывать нечего, а закрыть заранее можно и пустой контакт
        onChanged: _isSaving || user == null || (isEmpty && !isShown) ? null : save,
      );
    }

    return ProfileSection(
      title: loc.publicProfile,
      hint: loc.translate('contactVisibilityHint'),
      children: [
        contactSwitch(LucideIcons.phone, 'showPhone', user?.phone, user?.showPhone ?? false,
            (value) => _save(showPhone: value)),
        contactSwitch(LucideIcons.send, 'showTelegram', user?.telegram, user?.showTelegram ?? false,
            (value) => _save(showTelegram: value)),
        ProfileNavRow(icon: LucideIcons.eye, title: loc.translate('publicProfilePreview'), onTap: widget.onPreview),
      ],
    );
  }
}
