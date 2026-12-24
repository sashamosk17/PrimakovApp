import 'dart:math' as math;
import 'dart:ui';

import '../domain/campus_map.dart';
import '../domain/geometry.dart';
import 'campus_palette.dart';
import 'campus_scene.dart';
import 'soft_patch.dart';

Path polygonPath(Iterable<Offset> points) => Path()..addPolygon(points.toList(), true);
Path linePath(Iterable<Offset> points) => Path()..addPolygon(points.toList(), false);
Paint strokePaint(Color color, double width, {StrokeCap cap = StrokeCap.round}) => Paint()
  ..color = color
  ..style = PaintingStyle.stroke
  ..strokeWidth = width
  ..strokeCap = cap
  ..strokeJoin = StrokeJoin.round;

/// Всё плоское: покрытия, разметка, парковки, ограда, стадион.
class GroundArtist {
  GroundArtist(this.scene, this.palette);

  final CampusScene scene;
  final CampusPalette palette;

  /// Размытые пятна: они повторяются в каждом тайле, поэтому размываются один раз.
  final List<SoftPatch> _patches = [];

  Offset _project(Offset p) => scene.projection.project(p);

  void paint(Canvas canvas) {
    canvas.drawRect(scene.bounds.inflate(3000), Paint()..color = palette.terrain);
    _surfaces(canvas);
    _markings(canvas);
    _parking(canvas);
    for (final o in scene.map.objects) {
      if (o.stadium != null) stadium(canvas, o.stadium!);
    }
    if (palette.isDark) _lamps(canvas);
    for (final fence in scene.map.fences) {
      canvas.drawPath(polygonPath(fence.map(_project)), strokePaint(palette.fence.withValues(alpha: .7), .35));
    }
  }

  /// Соседние покрытия одного вида рисуются вместе: сначала бортики, потом заливка — без швов на стыках.
  void _surfaces(Canvas canvas) {
    final surfaces = scene.map.surfaces;
    for (var i = 0; i < surfaces.length;) {
      final kind = surfaces[i].kind;
      final group = <(Surface, Path)>[];
      for (; i < surfaces.length && surfaces[i].kind == kind; i++) {
        group.add((surfaces[i], polygonPath(surfaces[i].outline.map(_project))));
      }
      final edge = switch (kind) {
        SurfaceKind.asphalt || SurfaceKind.concrete || SurfaceKind.site || SurfaceKind.bed => strokePaint(palette.kerbLine, 1),
        SurfaceKind.lawn || SurfaceKind.rubber || SurfaceKind.run => strokePaint(palette.kerbLine.withValues(alpha: .65), .6),
        _ => null,
      };
      if (edge != null) {
        for (final (_, path) in group) {
          canvas.drawPath(path, edge);
        }
      }
      for (final (surface, path) in group) {
        canvas.drawPath(path, Paint()..color = palette.surfaces[kind]!);
        if (kind == SurfaceKind.wild || kind == SurfaceKind.grove) _mottle(canvas, surface, path);
      }
    }
  }

  /// Край макета растворяется в луговом фоне: дороги и деревня не обрываются по линейке.
  void fadeEdges(Canvas canvas) {
    const depth = 70.0;
    final b = scene.map.bounds;
    final corners = [b.topLeft, b.topRight, b.bottomRight, b.bottomLeft];
    for (var i = 0; i < 4; i++) {
      final a = corners[i], c = corners[(i + 1) % 4];
      final along = (c - a) / (c - a).distance, inward = Offset(-along.dy, along.dx);
      final edge = _project(a), other = _project(c), inner = _project(a + inward * depth);
      final d = (other - edge) / (other - edge).distance, n = Offset(-d.dy, d.dx);
      final reach = n * dot(inner - edge, n);
      final far = d * 4000.0;
      canvas.drawPath(
        polygonPath([edge - far + reach, other + far + reach, other + far - reach * 40, edge - far - reach * 40]),
        Paint()..shader = Gradient.linear(edge + reach, edge, [palette.terrain.withValues(alpha: 0), palette.terrain]),
      );
    }
  }

  /// Луг неоднороден: редкие пятна чуть другого тона вместо ровной заливки.
  void _mottle(Canvas canvas, Surface surface, Path clip) {
    final area = boundsOf(surface.points);
    final light = Path(), dark = Path();
    final count = (area.width * area.height / 900).round().clamp(8, 160);
    for (var i = 0; i < count; i++) {
      final center = area.topLeft + Offset(area.width * hash01(i, 3), area.height * hash01(i, 71));
      final r = 5 + 12 * hash01(i, 19);
      (i.isEven ? light : dark).addPolygon([
        for (final p in smooth([
          for (var k = 0; k < 7; k++) center + Offset.fromDirection(k * math.pi * 2 / 7, r * (.55 + .7 * hash01(i + k, k * 13 + 5))),
        ], closed: true, steps: 3))
          _project(p),
      ], true);
    }
    final color = palette.surfaces[surface.kind]!;
    Paint soft(Color c) => Paint()
      ..color = c
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5);
    canvas.save();
    // Луг совпадает с фоном, поэтому его край не обрезаем: иначе видна прямая граница пятен
    if (surface.kind != SurfaceKind.wild) canvas.clipPath(clip);
    _soft(canvas, light.getBounds().expandToInclude(dark.getBounds()).inflate(15), (canvas) => canvas
      ..drawPath(light, soft(Color.lerp(color, palette.surfaces[SurfaceKind.dirt], .30)!))
      ..drawPath(dark, soft(Color.lerp(color, palette.crownShade, .07)!)));
    canvas.restore();
  }

  void _markings(Canvas canvas) {
    for (final mark in scene.map.markings) {
      switch (mark.kind) {
        case MarkingKind.line:
          canvas.drawPath(linePath(mark.points.map(_project)), strokePaint(palette.marking, mark.width));
        case MarkingKind.joint:
          canvas.drawPath(linePath(mark.points.map(_project)), strokePaint(palette.surfaces[SurfaceKind.patch]!, mark.width));
        case MarkingKind.dash:
          final line = smooth(mark.points);
          final parts = math.max(1, (polylineLength(line) / 3).round());
          final dashes = Path();
          for (final (i, (p, d)) in alongPolyline(line, parts).indexed) {
            if (i.isOdd || i == parts) continue;
            dashes.addPath(linePath([_project(p), _project(p + d * 2.4)]), Offset.zero);
          }
          canvas.drawPath(dashes, strokePaint(palette.marking, mark.width, cap: StrokeCap.butt));
        case MarkingKind.zebra:
          final parts = math.max(2, (polylineLength(mark.points) / 1.0).round());
          final stripes = Path();
          for (final (i, (p, d)) in alongPolyline(mark.points, parts).indexed) {
            if (i == parts) continue;
            final n = Offset(-d.dy, d.dx) * (mark.width / 2), a = p + d * .25, b = p + d * .75;
            stripes.addPolygon([_project(a - n), _project(b - n), _project(b + n), _project(a + n)], true);
          }
          canvas.drawPath(stripes, Paint()..color = palette.marking.withValues(alpha: .9));
      }
    }
  }

  void _parking(Canvas canvas) {
    final marked = Path(), assumed = Path();
    for (final lot in scene.map.parking) {
      final path = lot.isMarked ? marked : assumed;
      for (final row in lot.rows) {
        for (final (a, b) in row.stallLines) {
          path.addPath(linePath([_project(a), _project(b)]), Offset.zero);
        }
        path.addPath(linePath(row.line.map(_project)), Offset.zero);
      }
    }
    canvas
      ..drawPath(marked, strokePaint(palette.marking, .16, cap: StrokeCap.butt))
      // Разметку, которой не видно на снимках, показываем едва заметно
      ..drawPath(assumed, strokePaint(palette.marking.withValues(alpha: .35), .14, cap: StrokeCap.butt));
  }

  void stadium(Canvas canvas, StadiumGeometry s) {
    Offset at(double along, double across) => _project(s.at(along, across));
    Path rect(double l, double t, double r, double b) => polygonPath([at(l, t), at(r, t), at(r, b), at(l, b)]);
    Path ring(double margin) => polygonPath(stadiumOutline(s, margin: margin).map(_project));

    canvas
      ..drawPath(ring(.5), Paint()..color = palette.kerbLine)
      ..drawPath(ring(0), Paint()..color = palette.surfaces[SurfaceKind.court]!);
    final lanes = Path();
    for (var i = 1; i < 6; i++) {
      lanes.addPath(ring(-s.lanes * i / 6), Offset.zero);
    }
    canvas
      ..drawPath(lanes, strokePaint(palette.trackLine, .14))
      ..drawPath(ring(-s.lanes), Paint()..color = palette.hardCourt)
      ..drawPath(polygonPath(s.pad.map(_project)), Paint()..color = palette.surfaces[SurfaceKind.sand]!);

    final x = s.fieldOffset, w = s.field.width / 2, h = s.field.height / 2;
    canvas.drawPath(rect(x - w, -h, x + w, h), Paint()..color = palette.field);
    const stripes = 14;
    final light = Path();
    for (var i = 0; i < stripes; i += 2) {
      light.addPath(rect(x - w + 2 * w * i / stripes, -h, x - w + 2 * w * (i + 1) / stripes, h), Offset.zero);
    }
    canvas.drawPath(light, Paint()..color = palette.fieldStripe);

    const m = 1.6;
    Path circle(double r) => polygonPath([for (var i = 0; i < 32; i++) at(x + r * math.cos(i * math.pi / 16), r * math.sin(i * math.pi / 16))]);
    final lines = Path()
      ..addPath(rect(x - w + m, -h + m, x + w - m, h - m), Offset.zero)
      ..addPath(linePath([at(x, -h + m), at(x, h - m)]), Offset.zero)
      ..addPath(circle(6), Offset.zero);
    for (final side in const [-1.0, 1.0]) {
      final goal = x + side * (w - m);
      lines.addPath(rect(goal, -h * .5, goal - side * 9, h * .5), Offset.zero);
    }
    canvas.drawPath(lines, strokePaint(palette.fieldLine.withValues(alpha: .85), .22));

    // Баскетбольная площадка на северном торце
    final c = [for (final p in s.court) _project(p)];
    Offset on(double u, double v) => Offset.lerp(Offset.lerp(c[0], c[1], u), Offset.lerp(c[3], c[2], u), v)!;
    final court = Path()
      ..addPolygon([on(.04, .06), on(.96, .06), on(.96, .94), on(.04, .94)], true)
      ..addPolygon([on(.5, .06), on(.5, .94)], false)
      ..addPolygon([on(.04, .34), on(.22, .34), on(.22, .66), on(.04, .66)], false)
      ..addPolygon([on(.96, .34), on(.78, .34), on(.78, .66), on(.96, .66)], false);
    canvas.drawPath(court, strokePaint(palette.fieldLine.withValues(alpha: .7), .18));
  }

  /// Фонари вдоль пешеходных дорожек: мягкие тёплые пятна, один проход размытия.
  void _lamps(Canvas canvas) {
    final pools = Path();
    for (final way in scene.map.surfaces) {
      if (way.width == null || (way.kind != SurfaceKind.plaza && way.kind != SurfaceKind.run)) continue;
      final line = smooth(way.points);
      for (final (p, _) in alongPolyline(line, math.max(1, (polylineLength(line) / 17).round()))) {
        pools.addOval(Rect.fromCenter(center: _project(p), width: 9, height: 7));
      }
    }
    if (pools.getBounds().isEmpty) return;
    _soft(canvas, pools.getBounds().inflate(10), (canvas) => canvas.drawPath(
          pools,
          Paint()
            ..color = palette.windowLit.withValues(alpha: .22)
            ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3.2),
        ));
  }

  void _soft(Canvas canvas, Rect area, void Function(Canvas) draw) {
    final patch = SoftPatch.bake(area, draw);
    _patches.add(patch);
    patch.paint(canvas);
  }

  void dispose() {
    for (final patch in _patches) {
      patch.dispose();
    }
    _patches.clear();
  }
}
