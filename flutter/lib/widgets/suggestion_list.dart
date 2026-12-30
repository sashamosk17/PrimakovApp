import 'package:flutter/material.dart';
import '../config/app_spacing.dart';
import '../config/app_typography.dart';

/// Подсказки под полем ввода. [maxHeight] — для длинных списков: дальше они прокручиваются.
class SuggestionList<T> extends StatelessWidget {
  const SuggestionList({super.key, required this.options, required this.onSelected, this.maxHeight = double.infinity});

  final List<({String label, T value})> options;
  final ValueChanged<T> onSelected;
  final double maxHeight;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: colors.surfaceContainerLowest,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
        side: BorderSide(color: colors.surfaceContainerHighest),
      ),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: SingleChildScrollView(
          primary: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final option in options)
                InkWell(
                  onTap: () => onSelected(option.value),
                  child: Container(
                    constraints: const BoxConstraints(minHeight: AppSpacing.minTouchTarget),
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    alignment: Alignment.centerLeft,
                    child: Text(option.label, style: AppTypography.bodyLarge.copyWith(color: colors.onSurface)),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
