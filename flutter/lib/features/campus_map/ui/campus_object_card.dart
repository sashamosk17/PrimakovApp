import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../../../widgets/tap_target.dart';
import '../domain/campus_map.dart';
import '../rendering/campus_palette.dart';
import 'campus_category_style.dart';
import 'campus_sheet.dart';
import 'indoor_cards.dart';

class CampusObjectCard extends StatelessWidget {
  const CampusObjectCard({super.key, required this.map, required this.object, required this.onSelect, required this.onClose, this.onEnter, this.onRoute, this.canSwipe = false});

  final CampusMap map;
  final CampusObject object;
  final ValueChanged<String> onSelect;
  final VoidCallback onClose;

  /// Задан, если у корпуса есть план этажей.
  final VoidCallback? onEnter;

  /// Задан, если к корпусу можно проложить путь.
  final VoidCallback? onRoute;

  /// Карточка снизу экрана: её можно смахнуть вниз.
  final bool canSwipe;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final language = loc.locale.languageCode;
    final theme = Theme.of(context);
    final color = CampusPalette.of(theme.brightness).category(object.category);
    final secondary = campusSecondary(context), chip = campusChip(context);
    final blocks = map.childrenOf(object.id);
    final neighbours = map.neighboursOf(object);
    final parent = object.parentId == null ? null : map.objectById(object.parentId!);

    Widget pill(String text, CampusCategory category) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(color: chip, borderRadius: BorderRadius.circular(12)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(category.icon, size: 14, color: CampusPalette.of(theme.brightness).category(category)),
            const SizedBox(width: 6),
            Flexible(child: Text(text, style: theme.textTheme.bodySmall?.copyWith(fontSize: 13, color: theme.colorScheme.onSurface))),
            const SizedBox(width: 2),
            Icon(LucideIcons.chevronRight, size: 14, color: secondary),
          ]),
        );

    return CampusSheet(
      canSwipe: canSwipe,
      onClose: onClose,
      leading: CampusBadge(color: color, child: Icon(object.category.icon, color: color, size: 22)),
      title: object.name.of(language),
      subtitle: loc.translate(object.category.labelKey),
      actions: onEnter == null
          ? null
          : Row(children: [
              Expanded(child: EnterBuildingButton(onPressed: onEnter!)),
              if (onRoute != null) ...[
                const SizedBox(width: 8),
                Expanded(child: CampusAction(label: loc.translate('roomRoute'), icon: LucideIcons.navigation, onPressed: onRoute!)),
              ],
            ]),
      children: [
        if (object.about != null)
          Padding(
            padding: const EdgeInsets.only(top: 10, right: 8),
            child: Text(object.about!.of(language), style: TextStyle(fontSize: 14, height: 1.4, color: theme.colorScheme.onSurface)),
          ),
        if (object.features.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 12, right: 8),
            // Текст, а не плашки: нажать на наполнение нельзя
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(loc.translate('campusMapInside'), style: TextStyle(fontSize: 13, color: secondary)),
              const SizedBox(height: 2),
              Text(
                [for (final f in object.features) f.of(language)].join(' · '),
                style: TextStyle(fontSize: 14, height: 1.4, color: theme.colorScheme.onSurface),
              ),
            ]),
          ),
        if (blocks.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 6, right: 8),
            child: Wrap(spacing: 8, children: [
              for (final b in blocks) TapTarget(onTap: () => onSelect(b.id), child: pill(b.short.of(language), b.category)),
            ]),
          ),
        if (neighbours.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 12, right: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(loc.translate('campusComplex'), style: TextStyle(fontSize: 13, color: secondary)),
              Wrap(spacing: 8, children: [
                for (final n in neighbours) TapTarget(onTap: () => onSelect(n.id), child: pill(n.short.of(language), n.category)),
              ]),
              Text(loc.translate('campusComplexPassages'), style: TextStyle(fontSize: 12.5, height: 1.35, color: secondary)),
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
      ],
    );
  }
}
