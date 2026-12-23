import 'package:flutter/material.dart';

/// Нажимаемый элемент своего вида (чип, карточка, день календаря): не меньше 48 dp,
/// с именем и состоянием для экранного диктора, доступен с клавиатуры и показывает фокус.
class TapTarget extends StatefulWidget {
  const TapTarget({
    super.key,
    required this.onTap,
    required this.child,
    this.label,
    this.selected,
    this.checked,
    this.fill = false,
    this.radius = 12,
  });

  final VoidCallback? onTap;
  final Widget child;

  /// Имя, если его нельзя взять из текста [child] или текст неполный.
  final String? label;
  final bool? selected;
  final bool? checked;

  /// true — [child] растягивается до размера цели, false — остаётся своего размера в её центре.
  final bool fill;
  final double radius;

  @override
  State<TapTarget> createState() => _TapTargetState();
}

class _TapTargetState extends State<TapTarget> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final showFocus = _focused && FocusManager.instance.highlightMode == FocusHighlightMode.traditional;
    final content = DecoratedBox(
      position: DecorationPosition.foreground,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(widget.radius),
        border: showFocus ? Border.all(color: Theme.of(context).colorScheme.onSurface, width: 2) : null,
      ),
      child: widget.child,
    );

    return Semantics(
      container: true,
      button: true,
      enabled: widget.onTap != null,
      selected: widget.selected,
      checked: widget.checked,
      label: widget.label,
      onTap: widget.label == null ? null : widget.onTap,
      excludeSemantics: widget.label != null,
      child: InkWell(
        onTap: widget.onTap,
        onFocusChange: (value) => setState(() => _focused = value),
        borderRadius: BorderRadius.circular(widget.radius),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          child: widget.fill ? content : Center(widthFactor: 1, heightFactor: 1, child: content),
        ),
      ),
    );
  }
}
