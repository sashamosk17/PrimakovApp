import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../camera/campus_camera.dart';
import '../domain/routing.dart';
import 'campus_palette.dart';
import 'campus_projection.dart';
import 'indoor_palette.dart';

/// Маршрут поверх карты. Рисуется в точках экрана: толщина линии и знаки не зависят от масштаба.
class RouteArtist {
  RouteArtist(this.steps, this.current, this.projection, this.palette, {this.goal, required this.textStyle});

  /// Все этапы пути и номер открытого; null — путь виден целиком.
  final List<RouteStep> steps;
  final int? current;
  final CampusProjection projection;
  final CampusPalette palette;

  /// Номер кабинета, куда идут: его подпись на плане закрыта меткой.
  final String? goal;
  final TextStyle textStyle;

  static const double _width = 6, _corner = 12, _arrowStep = 46;

  List<Offset> pointsOf(RouteStep s) => [for (final p in s.points) projection.project(Offset(p.x, p.y))];

  /// [progress] — построение линии: 0..1.
  void paint(Canvas canvas, CampusCamera camera, double progress) {
    final current = this.current;
    if (current == null) return _whole(canvas, camera);
    final step = steps[current];
    for (final (i, other) in steps.indexed) {
      // Остальные этапы на этом же этаже видны, но не спорят с текущим
      if (i == current || other.floor != step.floor) continue;
      _line(canvas, _path(other, camera), palette.route.withValues(alpha: .35), isEdged: false);
    }
    final full = _path(step, camera);
    final metrics = full.computeMetrics().toList();
    final length = metrics.fold(0.0, (sum, m) => sum + m.length);
    final path = progress >= 1 ? full : _head(full, length * progress);
    _line(canvas, path, palette.route);
    _arrows(canvas, path);
    final points = pointsOf(step).map(camera.toScreen).toList();
    current == 0 ? _start(canvas, points.first) : _dot(canvas, points.first);
    if (progress >= 1) _end(canvas, step, points.last);
  }

  /// Поверх зданий: часть внутри них бледнее, потому что идёт под крышей.
  void _whole(Canvas canvas, CampusCamera camera) {
    for (final s in steps.where((s) => s.floor != null)) {
      _line(canvas, _path(s, camera), palette.route.withValues(alpha: .4), isEdged: false);
    }
    for (final s in steps.where((s) => s.floor == null)) {
      final path = _path(s, camera);
      _line(canvas, path, palette.route);
      _arrows(canvas, path);
    }
    for (final s in steps.skip(1)) {
      _dot(canvas, camera.toScreen(pointsOf(s).first));
    }
    _start(canvas, camera.toScreen(pointsOf(steps.first).first));
    _flag(canvas, camera.toScreen(pointsOf(steps.last).last));
  }

  Path _path(RouteStep step, CampusCamera camera) {
    final p = pointsOf(step).map(camera.toScreen).toList();
    final path = Path()..moveTo(p.first.dx, p.first.dy);
    for (var i = 1; i + 1 < p.length; i++) {
      final before = p[i - 1] - p[i], after = p[i + 1] - p[i];
      final cut = math.min(_corner, math.min(before.distance, after.distance) / 2);
      if (cut < .5) {
        path.lineTo(p[i].dx, p[i].dy);
        continue;
      }
      final a = p[i] + before / before.distance * cut, b = p[i] + after / after.distance * cut;
      path
        ..lineTo(a.dx, a.dy)
        ..quadraticBezierTo(p[i].dx, p[i].dy, b.dx, b.dy);
    }
    return path..lineTo(p.last.dx, p.last.dy);
  }

  static Path _head(Path path, double length) {
    final result = Path();
    var left = length;
    for (final m in path.computeMetrics()) {
      if (left <= 0) break;
      result.addPath(m.extractPath(0, math.min(left, m.length)), Offset.zero);
      left -= m.length;
    }
    return result;
  }

  void _line(Canvas canvas, Path path, Color color, {bool isEdged = true}) {
    Paint stroke(Color color, double width) => Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    if (isEdged) canvas.drawPath(path, stroke(palette.routeEdge, _width + 4));
    canvas.drawPath(path, stroke(color, _width));
  }

  /// Направление движения.
  void _arrows(Canvas canvas, Path path) {
    final paint = Paint()
      ..color = palette.routeEdge
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.8
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    for (final m in path.computeMetrics()) {
      for (var at = _arrowStep / 2; at < m.length - 14; at += _arrowStep) {
        final t = m.getTangentForOffset(at)!;
        final d = t.vector, n = Offset(-d.dy, d.dx);
        final tip = t.position + d * 2;
        canvas.drawPath(Path()..addPolygon([tip - d * 3.4 + n * 2.3, tip, tip - d * 3.4 - n * 2.3], false), paint);
      }
    }
  }

  void _dot(Canvas canvas, Offset p) => canvas
    ..drawCircle(p, 7, Paint()..color = palette.routeEdge)
    ..drawCircle(p, 4.5, Paint()..color = palette.route);

  void _start(Canvas canvas, Offset p) => canvas
    ..drawCircle(p, 11, Paint()..color = palette.route)
    ..drawCircle(p, 7.5, Paint()..color = palette.routeEdge)
    ..drawCircle(p, 3.5, Paint()..color = palette.route);

  void _end(Canvas canvas, RouteStep step, Offset p) {
    if (step.end == StepEnd.arrive) return _flag(canvas, p);
    if (step.end == StepEnd.stop) return _dot(canvas, p);
    final from = step.floor?.level, to = step.nextFloor?.level;
    final icon = switch (step.end) { StepEnd.stairs => Icons.stairs_rounded, StepEnd.lift => Icons.elevator_rounded, _ => Icons.door_front_door_rounded };
    final arrow = from == null || to == null ? null : (to > from ? Icons.arrow_upward_rounded : Icons.arrow_downward_rounded);
    final glyphs = [_glyph(icon, 18), if (arrow != null) _glyph(arrow, 14)];
    final width = glyphs.fold(16.0, (sum, g) => sum + g.width);
    final body = RRect.fromRectAndRadius(Rect.fromCenter(center: p, width: width, height: 30), const Radius.circular(15));
    canvas
      ..drawRRect(body.inflate(2), Paint()..color = palette.routeEdge)
      ..drawRRect(body, Paint()..color = palette.route);
    var x = body.left + 8;
    for (final g in glyphs) {
      g.paint(canvas, Offset(x, p.dy - g.height / 2));
      x += g.width;
      g.dispose();
    }
  }

  void _flag(Canvas canvas, Offset p) {
    final glyph = _glyph(Icons.flag_rounded, 17);
    final text = goal == null
        ? null
        : (TextPainter(
            text: TextSpan(text: goal, style: textStyle.copyWith(color: palette.routeEdge, fontWeight: FontWeight.w700)),
            textDirection: TextDirection.ltr,
          )..layout());
    final width = glyph.width + (text == null ? 11 : text.width + 20);
    final body = Rect.fromLTWH(p.dx - width / 2, p.dy - 38, width, 28);
    final drop = Path.combine(
      PathOperation.union,
      Path()..addRRect(RRect.fromRectAndRadius(body, const Radius.circular(14))),
      Path()..addPolygon([Offset(p.dx - 7, body.bottom - 2), Offset(p.dx + 7, body.bottom - 2), p], true),
    );
    canvas
      ..drawPath(drop, Paint()..color = palette.routeEdge..style = PaintingStyle.stroke..strokeWidth = 4..strokeJoin = StrokeJoin.round)
      ..drawPath(drop, Paint()..color = palette.route);
    final left = text == null ? body.center.dx - glyph.width / 2 : body.left + 7;
    glyph.paint(canvas, Offset(left, body.center.dy - glyph.height / 2));
    if (text != null) text.paint(canvas, Offset(left + glyph.width + 3, body.center.dy - text.height / 2));
    glyph.dispose();
    text?.dispose();
  }

  TextPainter _glyph(IconData icon, double size) => TextPainter(
        text: TextSpan(text: String.fromCharCode(icon.codePoint), style: TextStyle(fontFamily: icon.fontFamily, fontSize: size, height: 1, color: palette.routeEdge)),
        textDirection: TextDirection.ltr,
      )..layout();
}
