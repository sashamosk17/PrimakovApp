import 'package:flutter/material.dart';

import '../domain/indoor.dart';
import 'campus_palette.dart';

/// Цвета планов. Пол спокойный и различает назначение, цвет блока несут коридоры — как в навигации самих зданий.
/// Красный на карте значит «выбрано», синий — маршрут, поэтому полы от обоих далеки.
extension IndoorPalette on CampusPalette {
  Color floorOf(SpaceType type) => isDark ? _dark[type]! : _light[type]!;

  Color blockOf(BlockColor? color) => switch (color) {
        BlockColor.yellow => const Color(0xFFE3B341),
        BlockColor.red => const Color(0xFFD0675A),
        BlockColor.blue => const Color(0xFF5B8BC9),
        BlockColor.green => const Color(0xFF6BA56F),
        BlockColor.violet => const Color(0xFF9477C6),
        BlockColor.teal => const Color(0xFF4AA3A4),
        null => isDark ? const Color(0xFF6B7587) : const Color(0xFFB5B0A8),
      };

  double get blockTint => isDark ? .22 : .30;
  Color get slab => isDark ? const Color(0xFF0C1016) : const Color(0xFFB9B2A6);
  Color get wall => isDark ? const Color(0xFF8A94A5) : const Color(0xFF6E6A66);
  Color get outerWall => isDark ? const Color(0xFFB4BDCB) : const Color(0xFF45423F);
  Color get spaceText => isDark ? const Color(0xFFE6EAF1) : const Color(0xFF33302D);
  Color get spaceIcon => isDark ? const Color(0xFFAAB4C4) : const Color(0xFF6A6560);
  Color get route => isDark ? const Color(0xFF6FB3FF) : const Color(0xFF1767D8);
  Color get routeEdge => isDark ? const Color(0xFF0E1116) : const Color(0xFFFFFFFF);

  /// Вокруг открытого здания территория почти исчезает, но остаётся узнаваемой.
  Color get indoorVeil => isDark ? const Color(0xD9141A1E) : const Color(0xD9EFEEEA);
}

const Map<SpaceType, Color> _light = {
  SpaceType.classroom: Color(0xFFF7F1E6),
  SpaceType.lab: Color(0xFFE4ECF4),
  SpaceType.hall: Color(0xFFEFE7F4),
  SpaceType.library: Color(0xFFEAE4F3),
  SpaceType.canteen: Color(0xFFFBE8D2),
  SpaceType.sport: Color(0xFFDFEFE2),
  SpaceType.office: Color(0xFFEDEBE7),
  SpaceType.medical: Color(0xFFF8E1E1),
  SpaceType.wc: Color(0xFFDCE5E9),
  SpaceType.common: Color(0xFFF3EEDB),
  SpaceType.corridor: Color(0xFFFFFFFF),
  SpaceType.stairs: Color(0xFFD3DAE1),
  SpaceType.lift: Color(0xFFD3DAE1),
  SpaceType.entrance: Color(0xFFFBFAF6),
  SpaceType.service: Color(0xFFD9D7D2),
};

const Map<SpaceType, Color> _dark = {
  SpaceType.classroom: Color(0xFF3A3A3E),
  SpaceType.lab: Color(0xFF323D4A),
  SpaceType.hall: Color(0xFF3F384A),
  SpaceType.library: Color(0xFF3B364B),
  SpaceType.canteen: Color(0xFF483B2E),
  SpaceType.sport: Color(0xFF2F4237),
  SpaceType.office: Color(0xFF36383D),
  SpaceType.medical: Color(0xFF4A3437),
  SpaceType.wc: Color(0xFF2E3940),
  SpaceType.common: Color(0xFF403D34),
  SpaceType.corridor: Color(0xFF232830),
  SpaceType.stairs: Color(0xFF455060),
  SpaceType.lift: Color(0xFF455060),
  SpaceType.entrance: Color(0xFF2B3038),
  SpaceType.service: Color(0xFF1F2329),
};

extension SpaceTypeStyle on SpaceType {
  IconData get icon => switch (this) {
        SpaceType.classroom => Icons.school_rounded,
        SpaceType.lab => Icons.science_rounded,
        SpaceType.hall => Icons.theater_comedy_rounded,
        SpaceType.library => Icons.menu_book_rounded,
        SpaceType.canteen => Icons.restaurant_rounded,
        SpaceType.sport => Icons.sports_basketball_rounded,
        SpaceType.office => Icons.badge_rounded,
        SpaceType.medical => Icons.medical_services_rounded,
        SpaceType.wc => Icons.wc_rounded,
        SpaceType.common => Icons.weekend_rounded,
        SpaceType.corridor => Icons.meeting_room_rounded,
        SpaceType.stairs => Icons.stairs_rounded,
        SpaceType.lift => Icons.elevator_rounded,
        SpaceType.entrance => Icons.door_front_door_rounded,
        SpaceType.service => Icons.lock_rounded,
      };

  /// Ключ строки в AppLocalizations.
  String get labelKey => 'space_$name';
}
