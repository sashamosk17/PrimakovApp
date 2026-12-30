import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';

const _padding = EdgeInsets.symmetric(horizontal: 16);

TextStyle _titleStyle(ColorScheme scheme) =>
    TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: scheme.onSurface);
TextStyle _subtitleStyle(ColorScheme scheme) => TextStyle(fontSize: 13, color: scheme.onSurfaceVariant);

/// Значок только украшает строку: на узком экране с крупным шрифтом место нужнее тексту.
Widget? _leading(BuildContext context, IconData icon) {
  final isCramped = MediaQuery.textScalerOf(context).scale(15) > 22 && MediaQuery.sizeOf(context).width < 480;
  return isCramped ? null : Icon(icon, size: 20, color: Theme.of(context).colorScheme.onSurfaceVariant);
}

/// Карточка профиля: необязательный заголовок и строки, разделённые линиями.
class ProfileSection extends StatelessWidget {
  const ProfileSection({super.key, this.title, this.action, this.hint, required this.children});

  final String? title;

  /// Кнопка справа от заголовка; при крупном шрифте уходит под него.
  final Widget? action;
  final String? hint;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final line = isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder;

    return Material(
      color: isDark ? AppColors.darkBackgroundSecondary : AppColors.backgroundSecondary,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: BorderSide(color: line)),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (title != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 8, 4),
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Semantics(
                        header: true,
                        child: Text(
                          title!,
                          style: TextStyle(
                            fontFamily: 'Manrope',
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: theme.colorScheme.onSurface,
                          ),
                        ),
                      ),
                    ),
                    if (action != null) action!,
                  ],
                ),
              ),
            if (hint != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: Text(hint!, style: _subtitleStyle(theme.colorScheme)),
              ),
            for (final (index, child) in children.indexed) ...[
              if (index > 0) Divider(height: 1, indent: 16, endIndent: 16, color: line),
              child,
            ],
          ],
        ),
      ),
    );
  }
}

/// Строка-переход: открывает экран или шторку.
class ProfileNavRow extends StatelessWidget {
  const ProfileNavRow({super.key, required this.icon, required this.title, this.subtitle, required this.onTap});

  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      contentPadding: _padding,
      minVerticalPadding: 10,
      horizontalTitleGap: 12,
      leading: _leading(context, icon),
      title: Text(title, style: _titleStyle(scheme)),
      subtitle: subtitle == null ? null : Text(subtitle!, style: _subtitleStyle(scheme)),
      trailing: Icon(LucideIcons.chevronRight, size: 18, color: scheme.onSurfaceVariant),
      onTap: onTap,
    );
  }
}

/// Строка с переключателем; [onChanged] null — недоступен.
class ProfileSwitchRow extends StatelessWidget {
  const ProfileSwitchRow({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    required this.value,
    required this.onChanged,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return SwitchListTile(
      contentPadding: _padding,
      horizontalTitleGap: 12,
      secondary: _leading(context, icon),
      title: Text(title, style: _titleStyle(scheme)),
      subtitle: subtitle == null ? null : Text(subtitle!, style: _subtitleStyle(scheme)),
      value: value,
      onChanged: onChanged,
    );
  }
}

/// Подпись и значение под ней.
class ProfileDataRow extends StatelessWidget {
  const ProfileDataRow({super.key, required this.icon, required this.label, required this.value, this.trailing});

  final IconData icon;
  final String label;

  /// null — не заполнено.
  final String? value;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      contentPadding: _padding,
      minVerticalPadding: 8,
      horizontalTitleGap: 12,
      leading: _leading(context, icon),
      title: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: scheme.onSurfaceVariant)),
      subtitle: Text(
        value ?? _missing(context),
        style: value == null ? _subtitleStyle(scheme).copyWith(fontSize: 15) : _titleStyle(scheme),
      ),
      trailing: trailing,
    );
  }

  static String _missing(BuildContext context) =>
      Localizations.localeOf(context).languageCode == 'en' ? 'Not specified' : 'Не указано';
}
