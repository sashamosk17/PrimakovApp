import 'package:flutter/widgets.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../domain/campus_map.dart';

extension CampusCategoryStyle on CampusCategory {
  IconData get icon => switch (this) {
        CampusCategory.study => LucideIcons.graduationCap,
        CampusCategory.common => LucideIcons.users,
        CampusCategory.food => LucideIcons.utensils,
        CampusCategory.sport => LucideIcons.trophy,
        CampusCategory.living => LucideIcons.home,
        CampusCategory.campus => LucideIcons.building2,
      };

  /// Ключ строки в AppLocalizations.
  String get labelKey => switch (this) {
        CampusCategory.study => 'campusCategoryStudy',
        CampusCategory.common => 'campusCategoryCommon',
        CampusCategory.food => 'campusCategoryFood',
        CampusCategory.sport => 'campusCategorySport',
        CampusCategory.living => 'campusCategoryLiving',
        CampusCategory.campus => 'campusCategoryCampus',
      };
}
