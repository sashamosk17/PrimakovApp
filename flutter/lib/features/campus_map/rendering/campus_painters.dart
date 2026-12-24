
import 'package:flutter/material.dart';

import '../camera/campus_camera.dart';
import 'indoor_palette.dart';
import 'scene_cache.dart';

/// Территория и подсветка выбранного объекта.
class CampusScenePainter extends CustomPainter {
  CampusScenePainter({
    required this.camera,
    required this.cache,
    required this.highlight,
    required this.indoor,
    this.highlightedId,
  }) : super(repaint: Listenable.merge([camera, highlight, indoor, cache]));

  final CampusCamera camera;
  final SceneCache cache;
  final Animation<double> highlight;

  /// Здание открыто внутри: его крыша исчезает, всё вокруг приглушается сильнее.
  final Animation<double> indoor;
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

    final id = highlightedId, t = highlight.value, inside = indoor.value;
    if (t > 0 || inside > 0) {
      final palette = cache.palette;
      final veil = palette.veil.withValues(alpha: palette.veil.a * t);
      canvas.drawPaint(Paint()..color = Color.lerp(veil, palette.indoorVeil, inside)!);
      if (id != null && t > 0 && inside < 1) _object(canvas, id, t, 1 - inside, zoom);
    }
    canvas.restore();
  }

  void _object(Canvas canvas, String id, double t, double roof, double zoom) {
    final (picture, outline) = cache.object(id);
    if (roof < 1) canvas.saveLayer(outline.getBounds().inflate(12), Paint()..color = Color.fromRGBO(0, 0, 0, roof));
    canvas
      ..drawPath(
        outline,
        Paint()
          ..color = cache.palette.accent.withValues(alpha: .55 * t)
          ..maskFilter = MaskFilter.blur(BlurStyle.normal, 9 / zoom),
      )
      ..drawPicture(picture)
      ..drawPath(
        outline,
        Paint()
          ..color = cache.palette.accent.withValues(alpha: t)
          ..style = PaintingStyle.stroke
          ..strokeJoin = StrokeJoin.round
          ..strokeWidth = 2.5 / zoom,
      );
    if (roof < 1) canvas.restore();
  }

  @override
  bool shouldRepaint(CampusScenePainter old) => old.cache != cache || old.highlightedId != highlightedId || old.camera != camera;
}
