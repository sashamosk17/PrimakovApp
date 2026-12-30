import 'package:flutter/material.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../config/app_spacing.dart';
import '../deadline_screen.dart';

/// Воскресенье без уроков: короткая фраза и переход к дедлайнам.
class RestDayCard extends StatelessWidget {
  const RestDayCard({super.key, required this.showDeadlines});

  /// У сотрудника дедлайнов нет.
  final bool showDeadlines;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primary = isDark ? AppColors.darkPrimary : AppColors.primary;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkBackgroundSecondary : AppColors.backgroundSecondary,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        border: Border.all(color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder),
      ),
      child: Column(
        children: [
          Text(
            loc.translate('restDayTitle'),
            textAlign: TextAlign.center,
            style: TextStyle(
              fontFamily: 'Manrope',
              fontSize: 20,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.4,
              color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            loc.translate('restDayText'),
            textAlign: TextAlign.center,
            style: TextStyle(
              fontFamily: 'Inter',
              fontSize: 15,
              height: 1.4,
              color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
            ),
          ),
          if (showDeadlines) ...[
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const DeadlineScreen()),
              ),
              style: OutlinedButton.styleFrom(
                foregroundColor: primary,
                side: BorderSide(color: primary),
                minimumSize: const Size(48, 48),
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              child: Text(loc.translate('timetableDeadlines'), textAlign: TextAlign.center),
            ),
          ],
        ],
      ),
    );
  }
}
