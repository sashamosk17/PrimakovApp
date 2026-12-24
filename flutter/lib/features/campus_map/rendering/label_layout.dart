import 'dart:ui';

import 'campus_scene.dart';

/// С какого масштаба (dp на метр) корпус распадается на подписанные блоки.
const double blocksZoom = 3;

class PlacedLabel {
  const PlacedLabel(this.id, this.rect);
  final String id;

  /// Прямоугольник относительно начала сцены в экранных точках: сдвиг камеры на раскладку не влияет.
  final Rect rect;
}

const double labelStem = 7;

/// Жадная раскладка по важности: подпись, которой нет места, не показывается.
/// Зависит только от масштаба, поэтому при перетаскивании подписи не мигают.
List<PlacedLabel> layoutLabels({
  required List<SceneLabel> labels,
  required double zoom,
  required Size Function(String id) sizeOf,
  String? selectedId,
}) {
  final near = zoom >= blocksZoom;
  final visible = [
    for (final l in labels)
      if (l.id == selectedId || (l.isBlock ? near : !(near && l.hasBlocks))) l,
  ]..sort((a, b) {
      if (a.id == selectedId) return -1;
      if (b.id == selectedId) return 1;
      return a.priority.compareTo(b.priority);
    });

  final placed = <PlacedLabel>[];
  for (final label in visible) {
    final size = sizeOf(label.id);
    final anchor = label.anchor * zoom;
    final rect = Rect.fromLTWH(anchor.dx - size.width / 2, anchor.dy - size.height - labelStem, size.width, size.height);
    if (placed.any((p) => p.rect.inflate(3).overlaps(rect))) continue;
    placed.add(PlacedLabel(label.id, rect));
  }
  return placed;
}
