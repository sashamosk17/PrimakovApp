import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../../../config/school_time.dart';
import '../../../models/api_models.dart';
import 'profile_section.dart';

/// Личные данные: только то, что прислал сервер.
class PersonalDataCard extends StatelessWidget {
  const PersonalDataCard({super.key, required this.user, required this.onEdit, required this.onCopyEmail});

  final User? user;
  final VoidCallback onEdit;
  final ValueChanged<String> onCopyEmail;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final email = _filled(user?.email);
    return ProfileSection(
      title: loc.translate('personalData'),
      action: TextButton.icon(
        onPressed: user == null ? null : onEdit,
        icon: const Icon(LucideIcons.pencil, size: 16),
        label: Text(loc.translate('personalDataEdit')),
      ),
      children: [
        ProfileDataRow(
          icon: LucideIcons.cake,
          label: loc.birthDate,
          value: birthDateWithAge(_filled(user?.birthDate), loc.locale.languageCode),
        ),
        ProfileDataRow(icon: LucideIcons.phone, label: loc.phone, value: _filled(user?.phone)),
        ProfileDataRow(icon: LucideIcons.send, label: loc.telegram, value: _filled(user?.telegram)),
        ProfileDataRow(
          icon: LucideIcons.mail,
          label: loc.corporateEmail,
          value: email,
          trailing: email == null
              ? null
              : IconButton(
                  tooltip: loc.translate('copyEmail'),
                  icon: const Icon(LucideIcons.copy, size: 18),
                  onPressed: () => onCopyEmail(email),
                ),
        ),
      ],
    );
  }

  static String? _filled(String? value) => value == null || value.trim().isEmpty ? null : value.trim();
}

/// «10 октября 2010 · 16 лет». Неразобранная дата показывается как есть.
String? birthDateWithAge(String? value, String language) {
  if (value == null) return null;
  final date = DateTime.tryParse(value.split('T').first);
  if (date == null) return value;
  final today = schoolNow();
  final hadBirthday = today.month > date.month || (today.month == date.month && today.day >= date.day);
  final age = today.year - date.year - (hadBirthday ? 0 : 1);
  final shown = DateFormat('d MMMM y', language).format(date);
  return '$shown · ${language == 'en' ? '$age y.o.' : '$age ${_years(age)}'}';
}

String _years(int age) {
  final tens = age % 100;
  if (tens >= 11 && tens <= 14) return 'лет';
  return switch (age % 10) { 1 => 'год', 2 || 3 || 4 => 'года', _ => 'лет' };
}
