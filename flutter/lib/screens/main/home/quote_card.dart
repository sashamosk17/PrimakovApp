import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:primakov_app/config/app_colors.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/config/app_spacing.dart';
import 'package:primakov_app/config/app_typography.dart';
import 'package:primakov_app/providers/quote_provider.dart';

/// «Мысль дня» на главной. Без цитаты карточки нет: список пуст или не загрузился,
/// а сообщение об ошибке ради неё только отвлекало бы.
class QuoteCard extends ConsumerWidget {
  const QuoteCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // valueOrNull: при обновлении и его сбое остаётся прежняя цитата
    final stored = ref.watch(quoteProvider).valueOrNull;
    if (stored == null) return const SizedBox.shrink();
    final loc = AppLocalizations.of(context);
    final quote = stored.localized(loc.locale.languageCode);

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.darkPrimary : AppColors.primary;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: isDark
            ? AppColors.darkSurfaceContainerLow
            : AppColors.primary.withOpacity(0.04),
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        border: Border.all(
          color: isDark
              ? AppColors.darkSubtleBorder
              : AppColors.primary.withOpacity(0.12),
        ),
        boxShadow: isDark ? AppColors.darkCardShadow : AppColors.cardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(LucideIcons.quote, color: accent, size: 24),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  loc.quoteThought,
                  style: AppTypography.microBadge.copyWith(color: accent),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            quote.text,
            style: TextStyle(
              fontFamily: 'Manrope',
              fontSize: 15,
              color: isDark ? AppColors.darkTextPrimary : AppColors.onSurface,
              fontStyle: FontStyle.italic,
              fontWeight: FontWeight.w600,
              height: 1.5,
            ),
          ),
          if (quote.author case final author?) ...[
            const SizedBox(height: 12),
            Text(
              '— $author',
              style: TextStyle(
                fontFamily: 'Manrope',
                fontSize: 12,
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.textSecondary,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.5,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
