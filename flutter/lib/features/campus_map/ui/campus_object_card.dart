import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../config/app_spacing.dart';
import '../../../widgets/tap_target.dart';
import '../domain/campus_map.dart';
import '../rendering/campus_palette.dart';
import 'campus_category_style.dart';

/// Общая подложка плавающих элементов карты.
BoxDecoration campusSurface(BuildContext context, {double radius = AppSpacing.radiusCard}) {
  final isDark = Theme.of(context).brightness == Brightness.dark;
  return BoxDecoration(
    color: isDark ? AppColors.darkSurfaceContainerHigh : AppColors.surfaceContainerLowest,
    borderRadius: BorderRadius.circular(radius),
    border: Border.all(color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder),
    boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: isDark ? .45 : .14), blurRadius: 24, offset: const Offset(0, 8))],
  );
}

class CampusObjectCard extends StatelessWidget {
  const CampusObjectCard({super.key, required this.map, required this.object, required this.onSelect, required this.onClose});

  final CampusMap map;
  final CampusObject object;
  final ValueChanged<String> onSelect;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final language = loc.locale.languageCode;
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final color = CampusPalette.of(theme.brightness).category(object.category);
    final secondary = isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final chip = isDark ? AppColors.darkSurfaceContainerHighest : AppColors.surfaceContainerLow;
    final blocks = map.childrenOf(object.id);
    final parent = object.parentId == null ? null : map.objectById(object.parentId!);

    Widget pill(String text, {CampusCategory? category}) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(color: chip, borderRadius: BorderRadius.circular(12)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            if (category != null) ...[Icon(category.icon, size: 14, color: CampusPalette.of(theme.brightness).category(category)), const SizedBox(width: 6)],
            Flexible(child: Text(text, style: theme.textTheme.bodySmall?.copyWith(fontSize: 13, color: theme.colorScheme.onSurface))),
          ]),
        );

    return Material(
      type: MaterialType.transparency,
      child: DecoratedBox(
        decoration: campusSurface(context),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 12, 8, 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(color: color.withValues(alpha: .14), borderRadius: BorderRadius.circular(14)),
                child: Icon(object.category.icon, color: color, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Semantics(
                    header: true,
                    child: Text(
                      object.name.of(language),
                      style: TextStyle(fontFamily: 'Manrope', fontSize: 17, height: 1.25, fontWeight: FontWeight.w700, color: theme.colorScheme.onSurface),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(loc.translate(object.category.labelKey), style: TextStyle(fontSize: 13, color: secondary)),
                ]),
              ),
              IconButton(tooltip: loc.translate('close'), onPressed: onClose, icon: Icon(LucideIcons.x, size: 20, color: secondary)),
            ]),
            if (object.about != null)
              Padding(
                padding: const EdgeInsets.only(top: 10, right: 8),
                child: Text(object.about!.of(language), style: TextStyle(fontSize: 14, height: 1.4, color: theme.colorScheme.onSurface)),
              ),
            if (object.features.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 12, right: 8),
                child: Wrap(spacing: 8, runSpacing: 8, children: [for (final f in object.features) pill(f.of(language))]),
              ),
            if (blocks.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6, right: 8),
                child: Wrap(spacing: 8, children: [
                  for (final b in blocks)
                    TapTarget(onTap: () => onSelect(b.id), child: pill(b.short.of(language), category: b.category)),
                ]),
              ),
            if (parent != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: TextButton.icon(
                  style: TextButton.styleFrom(
                    foregroundColor: CampusPalette.of(theme.brightness).accent,
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    minimumSize: const Size(48, 48),
                  ),
                  onPressed: () => onSelect(parent.id),
                  icon: const Icon(LucideIcons.cornerLeftUp, size: 16),
                  label: Text(parent.name.of(language)),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}
