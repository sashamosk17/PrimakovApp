import 'dart:math' as math;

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

class CampusObjectCard extends StatefulWidget {
  const CampusObjectCard({super.key, required this.map, required this.object, required this.onSelect, required this.onClose, this.canSwipe = false});

  final CampusMap map;
  final CampusObject object;
  final ValueChanged<String> onSelect;
  final VoidCallback onClose;

  /// Карточка снизу экрана: её можно смахнуть вниз.
  final bool canSwipe;

  @override
  State<CampusObjectCard> createState() => _CampusObjectCardState();
}

class _CampusObjectCardState extends State<CampusObjectCard> {
  double _pulled = 0;
  bool _isPulling = false;

  void _onPull(DragUpdateDetails details) => setState(() {
        _isPulling = true;
        _pulled = math.max(0, _pulled + details.delta.dy);
      });

  void _onRelease(DragEndDetails details) {
    final isClosing = _pulled > 72 || (_pulled > 8 && details.velocity.pixelsPerSecond.dy > 500);
    setState(() {
      _isPulling = false;
      if (!isClosing) _pulled = 0;
    });
    if (isClosing) widget.onClose();
  }

  @override
  Widget build(BuildContext context) {
    // Больше двойного размера карточка на маленький экран не помещается
    final card = MediaQuery.withClampedTextScaling(maxScaleFactor: 2, child: Builder(builder: _content));
    if (!widget.canSwipe) return card;
    return TweenAnimationBuilder<double>(
      tween: Tween(end: _pulled),
      duration: _isPulling || MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 180),
      curve: Curves.easeOut,
      builder: (_, y, child) => Transform.translate(offset: Offset(0, y), child: child),
      child: card,
    );
  }

  Widget _content(BuildContext context) {
    final CampusObjectCard(:map, :object, :onSelect, :onClose, :canSwipe) = widget;
    final loc = AppLocalizations.of(context);
    final language = loc.locale.languageCode;
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final color = CampusPalette.of(theme.brightness).category(object.category);
    final secondary = isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final chip = isDark ? AppColors.darkSurfaceContainerHighest : AppColors.surfaceContainerLow;
    final blocks = map.childrenOf(object.id);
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

    return Material(
      type: MaterialType.transparency,
      child: DecoratedBox(
        decoration: campusSurface(context),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          // За шапку карточку тянут, содержимое под ней прокручивается отдельно
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            excludeFromSemantics: true,
            onVerticalDragUpdate: canSwipe ? _onPull : null,
            onVerticalDragEnd: canSwipe ? _onRelease : null,
            child: Padding(
              padding: EdgeInsets.fromLTRB(16, canSwipe ? 6 : 12, 8, 0),
              child: Column(children: [
                if (canSwipe)
                  Container(
                    width: 36,
                    height: 4,
                    margin: const EdgeInsets.only(bottom: 4),
                    decoration: BoxDecoration(color: secondary.withValues(alpha: .35), borderRadius: BorderRadius.circular(2)),
                  ),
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
              ]),
            ),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 0, 8, 16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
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
        ]),
      ),
    );
  }
}
