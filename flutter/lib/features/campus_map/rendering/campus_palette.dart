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
    required this.onAccent,
    required this.veil,
    this.labelEdge,
  });

  factory CampusPalette.of(Brightness brightness) => brightness == Brightness.dark ? dark : light;

  static const CampusPalette light = CampusPalette._(
    isDark: false,
    surfaces: {
      SurfaceKind.wild: Color(0xFFCAD5B4),
      SurfaceKind.grove: Color(0xFFAFC396),
      SurfaceKind.soil: Color(0xFFD8CAB0),
      SurfaceKind.dirt: Color(0xFFDFD3BA),
      SurfaceKind.track: Color(0xFFD3CDC0),
      SurfaceKind.lane: Color(0xFFC0C2C3),
      SurfaceKind.kerb: Color(0xFFE8E8E4),
      SurfaceKind.road: Color(0xFF8C9194),
      SurfaceKind.asphalt: Color(0xFFA6A9AB),
      SurfaceKind.patch: Color(0xFF8D9193),
      SurfaceKind.concrete: Color(0xFFCACBCB),
      SurfaceKind.sidewalk: Color(0xFFCDCCC8),
      SurfaceKind.site: Color(0xFFDDD7CB),
      SurfaceKind.lawn: Color(0xFF9FBD80),
      SurfaceKind.bed: Color(0xFF87A56B),
      SurfaceKind.plaza: Color(0xFFDBC0A8),
      SurfaceKind.run: Color(0xFFC08370),
      SurfaceKind.rubber: Color(0xFFBCBDBE),
      SurfaceKind.play: Color(0xFFE4CB88),
      SurfaceKind.sand: Color(0xFFECDFBE),
      SurfaceKind.blue: Color(0xFF7DA2C7),
      SurfaceKind.court: Color(0xFFBA7463),
    },
    kerbLine: Color(0xFFF1F0EC),
    marking: Color(0xFFFBFBF8),
    fence: Color(0xFF6F716E),
    trackLine: Color(0xFFE6BDB0),
    field: Color(0xFF6E9F60),
    fieldStripe: Color(0xFF7BAB6C),
    fieldLine: Color(0xFFEEF2E8),
    hardCourt: Color(0xFF7F868B),
    shadow: Color(0x572C3644),
    roof: Color(0xFFF1EFEB),
    roofShade: Color(0xFFDDDBD6),
    roofEdge: Color(0xFFFFFFFF),
    roofDetail: Color(0xFFB4B3AE),
    equipment: Color(0xFFD3D5D6),
    facades: {
      FacadeMaterial.brick: Color(0xFFB56A52),
      FacadeMaterial.clinker: Color(0xFF8F4F41),
      FacadeMaterial.arched: Color(0xFF8F4F41),
      FacadeMaterial.round: Color(0xFFA05C4A),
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
    glass: Color(0xFF4C6270),
    glassLight: Color(0xFFA9C2CE),
    windowLit: Color(0xFF86A5B5),
    wallLight: Color(0xFFFFEBD6),
    wallShade: Color(0xFF453A44),
    crowns: {
      TreeKind.broadleaf: [Color(0xFF6F9159), Color(0xFF7D9C5E), Color(0xFF65865A), Color(0xFF8C9F60)],
      TreeKind.conifer: [Color(0xFF4D7258), Color(0xFF577B5B), Color(0xFF476B55)],
      TreeKind.shrub: [Color(0xFF86A367), Color(0xFF94AB6C), Color(0xFF7A9862), Color(0xFFA0A96E)],
      TreeKind.birch: [Color(0xFF99AE66), Color(0xFFA5B36B), Color(0xFF8FA764)],
    },
    crownLight: Color(0xFFEFEBB2),
    crownShade: Color(0xFF2E4838),
    accent: AppColors.primaryAccent,
    labelSurface: Color(0xFFFFFFFF),
    labelText: AppColors.onSurface,
    onAccent: Color(0xFFFFFFFF),
    veil: Color(0x80E9E8E4),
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
    onAccent: Color(0xFF0E1116),
    veil: Color(0x9E192022),
    labelEdge: Color(0xFF6B7587),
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
  final Color accent, onAccent, labelSurface, labelText;

  /// Приглушает всё, кроме выбранного объекта.
  final Color veil;

  /// Контур подписи: вечером её подложка почти совпадает с землёй.
  final Color? labelEdge;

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
