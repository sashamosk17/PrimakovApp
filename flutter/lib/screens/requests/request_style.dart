import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../config/app_colors.dart';
import '../../config/app_spacing.dart';
import '../../models/api_models.dart';

typedef RequestTone = ({IconData icon, Color color, Color background});

/// Общий вид типа заявки в форме и в списке.
RequestTone typeTone(BuildContext context, RequestType type) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (type) {
    RequestType.IT => (
        icon: LucideIcons.laptop,
        color: AppColors.pastelBlueIcon,
        background: dark ? AppColors.darkPastelBlue : AppColors.pastelBlue,
      ),
    RequestType.MAINTENANCE => (
        icon: LucideIcons.wrench,
        color: AppColors.pastelAmberIcon,
        background: dark ? AppColors.darkPastelAmber : AppColors.pastelAmber,
      ),
    RequestType.CLEANING => (
        icon: LucideIcons.sparkles,
        color: dark ? AppColors.houseEast : AppColors.pastelGreenIcon,
        background: dark ? AppColors.darkPastelGreen : AppColors.pastelGreen,
      ),
    RequestType.OTHER => (
        icon: LucideIcons.moreHorizontal,
        color: requestSecondary(context),
        background: dark ? AppColors.darkSurfaceContainerHigh : AppColors.surfaceContainerLow,
      ),
  };
}

RequestTone statusTone(BuildContext context, RequestStatus status) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return switch (status) {
    RequestStatus.PENDING => (
        icon: LucideIcons.clock,
        color: AppColors.pastelAmberIcon,
        background: dark ? AppColors.darkPastelAmber : AppColors.pastelAmber,
      ),
    RequestStatus.IN_PROGRESS => (
        icon: LucideIcons.loader,
        color: AppColors.pastelBlueIcon,
        background: dark ? AppColors.darkPastelBlue : AppColors.pastelBlue,
      ),
    RequestStatus.COMPLETED => (
        icon: LucideIcons.check,
        color: dark ? AppColors.houseEast : AppColors.pastelGreenIcon,
        background: dark ? AppColors.darkPastelGreen : AppColors.pastelGreen,
      ),
    RequestStatus.CANCELLED => (
        icon: LucideIcons.x,
        color: requestSecondary(context),
        background: dark ? AppColors.darkSurfaceContainerHigh : AppColors.surfaceContainerLow,
      ),
  };
}

Color requestSecondary(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? AppColors.darkTextSecondary : AppColors.textSecondary;

/// Поля по бокам: на планшете и ПК содержимое держится колонкой.
double requestSidePadding(BuildContext context) {
  final side = (MediaQuery.sizeOf(context).width - 640) / 2;
  return side > AppSpacing.md ? side : AppSpacing.md;
}
