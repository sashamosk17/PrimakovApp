
import 'package:flutter/material.dart';

import '../camera/campus_camera.dart';
import 'scene_cache.dart';

/// Территория и подсветка выбранного объекта.
class CampusScenePainter extends CustomPainter {
  CampusScenePainter({
    required this.camera,
    required this.cache,
    required this.highlight,
    this.highlightedId,
  }) : super(repaint: Listenable.merge([camera, highlight, cache]));

  final CampusCamera camera;
  final SceneCache cache;
  final Animation<double> highlight;
  final String? highlightedId;

  @override
  void paint(Canvas canvas, Size size) {
    final offset = camera.translation, zoom = camera.zoom;
    canvas
      ..clipRect(Offset.zero & size)
      ..save()
      ..translate(offset.dx, offset.dy)
      ..scale(zoom);
    if (size.isEmpty) return canvas.restore();
    final view = camera.toScene(Offset.zero) & (size / zoom);
    canvas.drawRect(view, Paint()..color = cache.palette.terrain);
    cache.paint(canvas, view);

    final id = highlightedId, t = highlight.value;
    if (id != null && t > 0) {
      final palette = cache.palette;
      final (picture, outline) = cache.object(id);
      canvas
        ..drawPaint(Paint()..color = palette.veil.withValues(alpha: palette.veil.a * t))
        ..drawPath(
          outline,
          Paint()
            ..color = palette.accent.withValues(alpha: .55 * t)
            ..maskFilter = MaskFilter.blur(BlurStyle.normal, 9 / zoom),
        )
        ..drawPicture(picture)
        ..drawPath(
          outline,
          Paint()
            ..color = palette.accent.withValues(alpha: t)
            ..style = PaintingStyle.stroke
            ..strokeJoin = StrokeJoin.round
            ..strokeWidth = 2.5 / zoom,
        );
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(CampusScenePainter old) => old.cache != cache || old.highlightedId != highlightedId || old.camera != camera;
}
