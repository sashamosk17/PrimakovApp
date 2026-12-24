import 'dart:math' as math;
import 'dart:ui';

/// Ортографическая проекция: метры территории (и высота) → плоская сцена, ось Y сцены вниз.
/// Масштаб и сдвиг экрана сюда не входят — ими занимается камера.
class CampusProjection {
  const CampusProjection({required this.yaw, this.pitch = 0.86, this.heightScale = 1.25});

  /// Кампус вытянут с севера на юг. На телефоне север сверху, на широком экране — слева.
  static const double landscapeYaw = -1.74;
  static const double portraitYaw = 0;

  final double yaw;

  /// Угол взгляда над горизонтом, радианы.
  final double pitch;

  /// Высоты слегка преувеличены, как у макета: иначе трёхэтажный кампус выглядит плоским.
  final double heightScale;

  /// Поворот вокруг центра территории; dy результата — близость к зрителю.
  Offset rotate(Offset p) {
    final c = math.cos(yaw), s = math.sin(yaw);
    return Offset(p.dx * c - p.dy * s, p.dx * s + p.dy * c);
  }

  Offset projectRotated(Offset r, [double height = 0]) =>
      Offset(r.dx, r.dy * math.sin(pitch) - height * heightScale * math.cos(pitch));

  Offset project(Offset p, [double height = 0]) => projectRotated(rotate(p), height);

  /// Точка земли под точкой сцены.
  Offset unprojectGround(Offset scene) {
    final r = Offset(scene.dx, scene.dy / math.sin(pitch));
    final c = math.cos(yaw), s = math.sin(yaw);
    return Offset(r.dx * c + r.dy * s, -r.dx * s + r.dy * c);
  }

  @override
  bool operator ==(Object other) =>
      other is CampusProjection && other.yaw == yaw && other.pitch == pitch && other.heightScale == heightScale;

  @override
  int get hashCode => Object.hash(yaw, pitch, heightScale);
}
