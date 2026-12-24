import 'package:flutter/material.dart';

import '../../../config/app_colors.dart';
import '../domain/campus_map.dart';

/// Цвета макета: приглушённые природные и строительные оттенки. Насыщенный цвет оставлен выбору объекта.
@immutable
class CampusPalette {
  const CampusPalette._({
    required this.isDark,
    required this.surfaces,
    required this.kerbLine,
    required this.marking,
    required this.fence,
    required this.trackLine,
    required this.field,
    required this.fieldStripe,
    required this.fieldLine,
    required this.hardCourt,
    required this.shadow,
    required this.roof,
    required this.roofShade,
    required this.roofEdge,
    required this.roofDetail,
    required this.equipment,
    required this.facades,
    required this.frames,
    required this.stone,
    required this.glass,
    required this.glassLight,
    required this.windowLit,
    required this.wallLight,
    required this.wallShade,
    required this.crowns,
    required this.crownLight,
    required this.crownShade,
    required this.accent,
    required this.labelSurface,
    required this.labelText,
  });

  factory CampusPalette.of(Brightness brightness) => brightness == Brightness.dark ? dark : light;

  static const CampusPalette light = CampusPalette._(
    isDark: false,
    surfaces: {
      SurfaceKind.wild: Color(0xFFCFD3BF),
      SurfaceKind.grove: Color(0xFFBAC4A8),
      SurfaceKind.soil: Color(0xFFD3CBBB),
      SurfaceKind.dirt: Color(0xFFDAD3C4),
      SurfaceKind.track: Color(0xFFD0CDC5),
      SurfaceKind.lane: Color(0xFFC1BFBA),
      SurfaceKind.kerb: Color(0xFFDFDCD5),
      SurfaceKind.road: Color(0xFFA3A5A7),
      SurfaceKind.asphalt: Color(0xFFAFB0B0),
      SurfaceKind.patch: Color(0xFF9FA1A2),
      SurfaceKind.concrete: Color(0xFFC9C6C0),
      SurfaceKind.sidewalk: Color(0xFFD8D4CC),
      SurfaceKind.site: Color(0xFFE6E2DA),
      SurfaceKind.lawn: Color(0xFFAEBC95),
      SurfaceKind.bed: Color(0xFF9BA783),
      SurfaceKind.plaza: Color(0xFFD0BDAF),
      SurfaceKind.run: Color(0xFFB88B7E),
      SurfaceKind.rubber: Color(0xFFBAB6AF),
      SurfaceKind.play: Color(0xFFD8C8A2),
      SurfaceKind.sand: Color(0xFFE0D7C1),
      SurfaceKind.blue: Color(0xFF8DA3B8),
      SurfaceKind.court: Color(0xFFB38376),
    },
    kerbLine: Color(0xFFECE9E3),
    marking: Color(0xFFF3F2EE),
    fence: Color(0xFF6F716E),
    trackLine: Color(0xFFDDB9AE),
    field: Color(0xFF829C72),
    fieldStripe: Color(0xFF8CA57B),
    fieldLine: Color(0xFFEEF2E8),
    hardCourt: Color(0xFF85898C),
    shadow: Color(0x4D343A44),
    roof: Color(0xFFEBE7E0),
    roofShade: Color(0xFFD9D4CB),
    roofEdge: Color(0xFFF8F6F2),
    roofDetail: Color(0xFFB9B4AB),
    equipment: Color(0xFFD5D2CC),
    facades: {
      FacadeMaterial.brick: Color(0xFFAE6F5B),
      FacadeMaterial.clinker: Color(0xFF8E5548),
      FacadeMaterial.arched: Color(0xFF8E5548),
      FacadeMaterial.round: Color(0xFF9C6051),
      FacadeMaterial.colonnade: Color(0xFFD9D5CD),
      FacadeMaterial.glass: Color(0xFF8EA1AA),
      FacadeMaterial.seats: Color(0xFFC9C6C0),
      FacadeMaterial.frame: Color(0xFFC9C6C0),
      FacadeMaterial.pavilion: Color(0xFF8B8C8B),
      FacadeMaterial.house: Color(0xFFCBC3B6),
    },
    frames: {
      FrameAccent.yellow: Color(0xFFD9AE57),
      FrameAccent.red: Color(0xFFC05A4C),
      FrameAccent.blue: Color(0xFF7D97B8),
      FrameAccent.green: Color(0xFF85A072),
    },
    stone: Color(0xFFB5B0A8),
    glass: Color(0xFF56676F),
    glassLight: Color(0xFFAFC0C6),
    windowLit: Color(0xFF8FA5AF),
    wallLight: Color(0xFFFFEBD6),
    wallShade: Color(0xFF453A44),
    crowns: {
      TreeKind.broadleaf: [Color(0xFF7F936A), Color(0xFF8A9A6C), Color(0xFF75896A), Color(0xFF93996B)],
      TreeKind.conifer: [Color(0xFF5F7864), Color(0xFF687F66), Color(0xFF597160)],
      TreeKind.shrub: [Color(0xFF8F9D77), Color(0xFF9BA37B), Color(0xFF85946F), Color(0xFFA3A07C)],
      TreeKind.birch: [Color(0xFFA0A878), Color(0xFFAAAC7C), Color(0xFF98A376)],
    },
    crownLight: Color(0xFFE9E3B8),
    crownShade: Color(0xFF39483F),
    accent: AppColors.primaryAccent,
    labelSurface: Color(0xFFFFFFFF),
    labelText: AppColors.onSurface,
  );

  /// Вечер: территория уходит в сине-серый, тепло дают окна, атриум и фонари у дорожек.
  static const CampusPalette dark = CampusPalette._(
    isDark: true,
    surfaces: {
      SurfaceKind.wild: Color(0xFF192022),
      SurfaceKind.grove: Color(0xFF161D1E),
      SurfaceKind.soil: Color(0xFF262827),
      SurfaceKind.dirt: Color(0xFF2A2C2B),
      SurfaceKind.track: Color(0xFF2E3132),
      SurfaceKind.lane: Color(0xFF282C30),
      SurfaceKind.kerb: Color(0xFF3E444B),
      SurfaceKind.road: Color(0xFF2A2F37),
      SurfaceKind.asphalt: Color(0xFF2D323A),
      SurfaceKind.patch: Color(0xFF262B32),
      SurfaceKind.concrete: Color(0xFF353A41),
      SurfaceKind.sidewalk: Color(0xFF393E46),
      SurfaceKind.site: Color(0xFF363B43),
      SurfaceKind.lawn: Color(0xFF26322E),
      SurfaceKind.bed: Color(0xFF232E2B),
      SurfaceKind.plaza: Color(0xFF443F43),
      SurfaceKind.run: Color(0xFF573F40),
      SurfaceKind.rubber: Color(0xFF2B3037),
      SurfaceKind.play: Color(0xFF50493F),
      SurfaceKind.sand: Color(0xFF4A4842),
      SurfaceKind.blue: Color(0xFF34445A),
      SurfaceKind.court: Color(0xFF553C3C),
    },
    kerbLine: Color(0xFF474D55),
    marking: Color(0xFF7A828C),
    fence: Color(0xFF59606A),
    trackLine: Color(0xFF7E5F5D),
    field: Color(0xFF2C4337),
    fieldStripe: Color(0xFF314A3C),
    fieldLine: Color(0xFF8A9C92),
    hardCourt: Color(0xFF30363E),
    shadow: Color(0x7A06090D),
    roof: Color(0xFF5B636F),
    roofShade: Color(0xFF4A525E),
    roofEdge: Color(0xFF7C8591),
    roofDetail: Color(0xFF383F49),
    equipment: Color(0xFF555D69),
    facades: {
      FacadeMaterial.brick: Color(0xFF6E4A43),
      FacadeMaterial.clinker: Color(0xFF5E403C),
      FacadeMaterial.arched: Color(0xFF5E403C),
      FacadeMaterial.round: Color(0xFF674641),
      FacadeMaterial.colonnade: Color(0xFF6A6D74),
      FacadeMaterial.glass: Color(0xFF8C7A5E),
      FacadeMaterial.seats: Color(0xFF50565F),
      FacadeMaterial.frame: Color(0xFF50565F),
      FacadeMaterial.pavilion: Color(0xFF434950),
      FacadeMaterial.house: Color(0xFF3B4047),
    },
    frames: {
      FrameAccent.yellow: Color(0xFF9A8152),
      FrameAccent.red: Color(0xFF8C4F49),
      FrameAccent.blue: Color(0xFF5F7492),
      FrameAccent.green: Color(0xFF60755A),
    },
    stone: Color(0xFF50545B),
    glass: Color(0xFF27303B),
    glassLight: Color(0xFF6C7F8E),
    windowLit: Color(0xFFF2C98C),
    wallLight: Color(0xFFB09284),
    wallShade: Color(0xFF10141B),
    crowns: {
      TreeKind.broadleaf: [Color(0xFF33443B), Color(0xFF38493D), Color(0xFF2F4039)],
      TreeKind.conifer: [Color(0xFF283A36), Color(0xFF2C3F39), Color(0xFF253632)],
      TreeKind.shrub: [Color(0xFF394840), Color(0xFF3E4B40), Color(0xFF35443E)],
      TreeKind.birch: [Color(0xFF424F42), Color(0xFF465243), Color(0xFF3D4B41)],
    },
    crownLight: Color(0xFF8FA39A),
    crownShade: Color(0xFF11191A),
    accent: AppColors.darkPrimary,
    labelSurface: Color(0xFF1F2430),
    labelText: AppColors.darkOnSurface,
  );

  final bool isDark;
  final Map<SurfaceKind, Color> surfaces;
  final Color kerbLine, marking, fence;
  final Color trackLine, field, fieldStripe, fieldLine, hardCourt;
  final Color shadow, roof, roofShade, roofEdge, roofDetail, equipment;
  final Map<FacadeMaterial, Color> facades;
  final Map<FrameAccent, Color> frames;
  final Color stone, glass, glassLight, windowLit, wallLight, wallShade;
  final Map<TreeKind, List<Color>> crowns;
  final Color crownLight, crownShade;
  final Color accent, labelSurface, labelText;

  Color get terrain => surfaces[SurfaceKind.wild]!;

  Color category(CampusCategory category) => switch (category) {
        CampusCategory.study => isDark ? const Color(0xFFFF8A80) : const Color(0xFFB3261E),
        CampusCategory.common => isDark ? const Color(0xFFB9A5F0) : const Color(0xFF6A4FB3),
        CampusCategory.food => isDark ? const Color(0xFFFFB868) : const Color(0xFFAD5A00),
        CampusCategory.sport => isDark ? const Color(0xFF7FD69A) : const Color(0xFF23753C),
        CampusCategory.living => isDark ? const Color(0xFF8CBCFF) : const Color(0xFF1F62AE),
        CampusCategory.campus => isDark ? const Color(0xFF7FD3DA) : const Color(0xFF0F6E78),
      };
}
