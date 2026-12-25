import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../config/app_spacing.dart';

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

Color campusSecondary(BuildContext context) => Theme.of(context).brightness == Brightness.dark ? AppColors.darkTextSecondary : AppColors.textSecondary;

/// Нейтральная подложка внутри карточек.
Color campusChip(BuildContext context) => Theme.of(context).brightness == Brightness.dark ? AppColors.darkSurfaceContainerHighest : AppColors.surfaceContainerLow;

/// Карточка карты: шапка со значком и заголовком, действия под ней всегда на виду, остальное прокручивается.
class CampusSheet extends StatefulWidget {
  const CampusSheet({super.key, required this.leading, required this.title, this.subtitle, this.warning, this.actions, this.children = const [], required this.onClose, this.closeLabel, this.canSwipe = false});

  final Widget leading;
  final String title;
  final String? subtitle;

  /// Предупреждение в шапке: видно без прокрутки.
  final String? warning;
  final Widget? actions;
  final List<Widget> children;
  final VoidCallback onClose;
  final String? closeLabel;

  /// Карточка снизу экрана: её можно смахнуть вниз.
  final bool canSwipe;

  @override
  State<CampusSheet> createState() => _CampusSheetState();
}

class _CampusSheetState extends State<CampusSheet> {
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
    final CampusSheet(:leading, :title, :subtitle, :warning, :actions, :children, :onClose, :canSwipe) = widget;
    final onSurface = Theme.of(context).colorScheme.onSurface, secondary = campusSecondary(context);
    // Крупным шрифтом шапка и действия занимают всю карточку, поэтому действия прокручиваются вместе с остальным
    final areActionsFixed = MediaQuery.textScalerOf(context).scale(1) <= 1.3;
    final actionBlock = actions == null ? null : Padding(padding: EdgeInsets.fromLTRB(areActionsFixed ? 16 : 0, 10, areActionsFixed ? 16 : 8, 4), child: actions);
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
                  leading,
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Semantics(
                        header: true,
                        child: Text(title, style: TextStyle(fontFamily: 'Manrope', fontSize: 17, height: 1.25, fontWeight: FontWeight.w700, color: onSurface)),
                      ),
                      if (subtitle != null) ...[
                        const SizedBox(height: 2),
                        Text(subtitle, style: TextStyle(fontSize: 13, height: 1.3, color: secondary)),
                      ],
                      if (warning != null) DemoNotice(warning),
                    ]),
                  ),
                  IconButton(
                    tooltip: widget.closeLabel ?? AppLocalizations.of(context).translate('close'),
                    onPressed: onClose,
                    icon: Icon(LucideIcons.x, size: 20, color: secondary),
                  ),
                ]),
              ]),
            ),
          ),
          if (actionBlock != null && areActionsFixed) actionBlock,
          Flexible(
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(16, 0, 8, children.isEmpty ? 10 : 16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                if (actionBlock != null && !areActionsFixed) actionBlock,
                ...children,
              ]),
            ),
          ),
        ]),
      ),
    );
  }
}

/// Квадрат слева в шапке: значок или номер.
class CampusBadge extends StatelessWidget {
  const CampusBadge({super.key, required this.color, required this.child});

  final Color color;
  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
        constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
        padding: const EdgeInsets.symmetric(horizontal: 8),
        decoration: BoxDecoration(color: color.withValues(alpha: .14), borderRadius: BorderRadius.circular(14)),
        child: Center(widthFactor: 1, heightFactor: 1, child: child),
      );
}

/// Вымышленные данные названы вымышленными везде, где их видно.
class DemoNotice extends StatelessWidget {
  const DemoNotice(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final color = isDark ? const Color(0xFFFFC77D) : const Color(0xFF8A4B00);
    return Container(
      margin: const EdgeInsets.only(top: 8, right: 8),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(color: isDark ? const Color(0xFF3A2E1C) : const Color(0xFFFFF1DC), borderRadius: BorderRadius.circular(10)),
      child: Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.only(top: 1), child: Icon(LucideIcons.info, size: 14, color: color)),
        const SizedBox(width: 6),
        Flexible(child: Text(text, style: TextStyle(fontSize: 12.5, height: 1.3, color: color))),
      ]),
    );
  }
}
