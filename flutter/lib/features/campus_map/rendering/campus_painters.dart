
import 'dart:ui' show Picture;

import 'package:flutter/material.dart';

import '../camera/campus_camera.dart';
import 'indoor_palette.dart';
import 'scene_cache.dart';

/// Территория и подсветка выбранного объекта.
class CampusScenePainter extends CustomPainter {
  CampusScenePainter({
    required this.camera,
    required this.cache,
    required this.entrance,
    required this.highlight,
    required this.indoor,
    required this.opening,
    this.openedId,
    this.highlightedId,
  }) : super(repaint: Listenable.merge([camera, entrance, highlight, indoor, opening, cache]));

  final CampusCamera camera;
  final SceneCache cache;

  /// Появление карты. Вместо прозрачного слоя во весь экран поверх кладётся цвет фона: на вид то же, а второй буфер не нужен.
  final Animation<double> entrance;
  final Animation<double> highlight;

  /// Здание открыто внутри: всё вокруг приглушается сильнее.
  final Animation<double> indoor;

  /// Как далеко зашло раскрытие здания [openedId]; само оно рисуется поверх плана ([ShellPainter]).
  final Animation<double> opening;
  final String? openedId;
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
    // Под планом — чистая земля: иначе сквозь него просвечивали бы собственные фасады
    if (openedId case final opened? when opening.value > 0) {
      canvas.drawPath(cache.shell(opened).outline, Paint()..color = cache.palette.terrain.withValues(alpha: const Interval(0, .3).transform(opening.value)));
    }
    if (t > 0 || inside > 0) {
      final palette = cache.palette;
      final veil = palette.veil.withValues(alpha: palette.veil.a * t);
      canvas.drawPaint(Paint()..color = Color.lerp(veil, palette.indoorVeil, inside)!);
      final shown = 1 - const Interval(0, .3).transform(opening.value);
      if (id != null && t > 0 && shown > 0) _object(canvas, id, t, shown, zoom);
    }
    if (entrance.value < 1) canvas.drawPaint(Paint()..color = cache.palette.terrain.withValues(alpha: 1 - entrance.value));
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
  bool shouldRepaint(CampusScenePainter old) => old.cache != cache || old.highlightedId != highlightedId || old.openedId != openedId || old.camera != camera;
}

/// Здание, которое раскрывается над своим планом: сначала тает крыша, за ней фасады, остаётся лёгкий контур.
class ShellPainter extends CustomPainter {
  ShellPainter({required this.camera, required this.cache, required this.opening, required this.id}) : super(repaint: Listenable.merge([camera, opening]));

  final CampusCamera camera;
  final SceneCache cache;

  /// 0 — здание целое, 1 — открыт план.
  final Animation<double> opening;
  final String id;

  /// Насколько виден контур открытого здания.
  static const double _trace = .14;

  // На общей картине перед зданием стоят деревья: поверх неё оно проявляется, а не выскакивает
  static const Interval _appears = Interval(0, .08), _roof = Interval(.08, .5), _facades = Interval(.28, .85);

  @override
  void paint(Canvas canvas, Size size) {
    final t = opening.value;
    if (t == 0) return;
    final shell = cache.shell(id);
    canvas
      ..clipRect(Offset.zero & size)
      ..translate(camera.translation.dx, camera.translation.dy)
      ..scale(camera.zoom);
    // Целое здание поверх одних фасадов: пока оно тает, исчезает только крыша
    if (t > _appears.end) _layer(canvas, shell.bounds, shell.facades, 1 - _facades.transform(t));
    _layer(canvas, shell.bounds, shell.whole, _appears.transform(t) * (1 - _roof.transform(t)));
    canvas.drawPath(
      shell.outline,
      Paint()
        ..color = cache.palette.outerWall.withValues(alpha: _trace * _facades.transform(t))
        ..style = PaintingStyle.stroke
        ..strokeJoin = StrokeJoin.round
        ..strokeWidth = 1.5 / camera.zoom,
    );
  }

  static void _layer(Canvas canvas, Rect bounds, Picture picture, double opacity) {
    if (opacity <= 0) return;
    if (opacity < 1) canvas.saveLayer(bounds, Paint()..color = Color.fromRGBO(0, 0, 0, opacity));
    canvas.drawPicture(picture);
    if (opacity < 1) canvas.restore();
  }

  @override
  bool shouldRepaint(ShellPainter old) => old.cache != cache || old.id != id || old.camera != camera;
}
