import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';

import '../domain/geometry.dart';
import '../domain/indoor.dart';
import 'campus_palette.dart';
import 'campus_projection.dart';
import 'indoor_palette.dart';
import 'soft_patch.dart';

/// Этаж, готовый к показу: одна запись рисунка на тему и поворот. Рисуется в метрах на плоскости земли,
/// поэтому толщина стен и наклон те же, что у карты, а масштаб камеры запись не меняет.
class FloorScene {
  FloorScene(this.plan, this.building, this.projection, this.palette);

  final FloorPlan plan;
  final IndoorBuilding building;
  final CampusProjection projection;
  final CampusPalette palette;

  static const double _outerWall = .5, _innerWall = .24;

  late final ui.Picture picture = _record();
  bool _isRecorded = false;

  late final Rect bounds = boundsOf([for (final ring in plan.outline) ...ring.map(projection.project)]);

  /// Помещения в координатах сцены.
  late final Map<String, List<Offset>> polygons = {for (final s in plan.spaces) s.key: s.polygon.map(projection.project).toList()};
  Offset centerOf(FloorSpace s) => projection.project(s.center);
  Rect boundsOfSpace(String key) => boundsOf(polygons[key]!);

  /// Метры территории → сцена.
  Float64List get ground {
    final x = projection.project(const Offset(1, 0)), y = projection.project(const Offset(0, 1));
    return Float64List(16)
      ..[0] = x.dx
      ..[1] = x.dy
      ..[4] = y.dx
      ..[5] = y.dy
      ..[10] = 1
      ..[15] = 1;
  }

  /// План перерисовывается каждый кадр, а размытие большого контура вблизи занимало бы сотни мегабайт.
  SoftPatch? _shadow;

  ui.Picture _record() {
    _isRecorded = true;
    final recorder = ui.PictureRecorder();
    draw(Canvas(recorder));
    return recorder.endRecording();
  }

  @visibleForTesting
  void draw(Canvas canvas) {
    final outline = _rings([...plan.outline, ...plan.holes]);
    final shadow = _shadow ??= SoftPatch.bake(
      outline.getBounds().inflate(7),
      (canvas) => canvas.drawPath(outline, Paint()..color = palette.shadow..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2.2)),
      density: 2,
    );
    // Толща перекрытия: сдвиг вниз по экрану, а не по карте
    canvas
      ..save()
      ..translate(0, 1.1)
      ..transform(ground);
    shadow.paint(canvas);
    canvas
      ..drawPath(outline, Paint()..color = palette.slab)
      ..restore()
      ..save()
      ..transform(ground)
      ..drawPath(outline, Paint()..color = palette.floorOf(SpaceType.corridor));
    for (final s in plan.spaces) {
      _space(canvas, s);
    }
    _walls(canvas);
    canvas.restore();
  }

  static Path _rings(List<List<Offset>> rings) {
    final path = Path()..fillType = PathFillType.evenOdd;
    for (final ring in rings) {
      path.addPolygon(ring, true);
    }
    return path;
  }

  static Path pathOf(FloorSpace s) => _rings([s.polygon, ...s.holes]);

  void _space(Canvas canvas, FloorSpace s) {
    final path = pathOf(s);
    var color = palette.floorOf(s.type);
    final block = building.blockOf(s.block);
    if (s.type == SpaceType.corridor && block != null) color = Color.lerp(color, palette.blockOf(block.color), palette.blockTint)!;
    canvas.drawPath(path, Paint()..color = color);
    if (s.type == SpaceType.stairs) _treads(canvas, s, path);
    if (s.isClosed || s.type == SpaceType.service) _hatch(canvas, s, path);
  }

  /// Ступени поперёк длинной стороны.
  void _treads(Canvas canvas, FloorSpace s, Path path) {
    final a = s.polygon[0], b = s.polygon[1], c = s.polygon[2];
    final isAlong = (b - a).distance >= (c - b).distance;
    final along = isAlong ? b - a : c - b, across = isAlong ? c - b : a - b;
    final start = isAlong ? a : b;
    final count = (along.distance / .55).floor();
    final line = Paint()
      ..color = palette.wall.withValues(alpha: .38)
      ..strokeWidth = .1;
    canvas
      ..save()
      ..clipPath(path);
    for (var i = 1; i < count; i++) {
      final p = start + along * (i / count);
      canvas.drawLine(p, p + across, line);
    }
    canvas.restore();
  }

  void _hatch(Canvas canvas, FloorSpace s, Path path) {
    final r = s.bounds;
    final line = Paint()
      ..color = palette.wall.withValues(alpha: .3)
      ..strokeWidth = .16;
    canvas
      ..save()
      ..clipPath(path);
    for (var x = r.left - r.height; x < r.right; x += 1.1) {
      canvas.drawLine(Offset(x, r.bottom), Offset(x + r.height, r.top), line);
    }
    canvas.restore();
  }

  void _walls(Canvas canvas) {
    final doors = [for (final s in plan.spaces) ...s.doors];
    Path solid(Iterable<List<Offset>> rings) {
      final path = Path();
      for (final ring in rings) {
        for (var i = 0; i < ring.length; i++) {
          for (final (a, b) in wallWithoutDoors(ring[i], ring[(i + 1) % ring.length], doors)) {
            path
              ..moveTo(a.dx, a.dy)
              ..lineTo(b.dx, b.dy);
          }
        }
      }
      return path;
    }

    Paint line(Color color, double width) => Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..strokeCap = StrokeCap.square;
    canvas
      ..drawPath(solid([for (final s in plan.spaces) ...[s.polygon, ...s.holes]]), line(palette.wall, _innerWall))
      ..drawPath(solid([...plan.outline, ...plan.holes]), line(palette.outerWall, _outerWall));
  }

  void dispose() {
    if (_isRecorded) picture.dispose();
    _shadow?.dispose();
  }
}

/// Куски стены между проёмами. Проём может быть записан у соседнего помещения, поэтому сверяется место, а не хозяин.
List<(Offset, Offset)> wallWithoutDoors(Offset a, Offset b, List<(Offset, Offset)> doors) {
  final length = (b - a).distance;
  if (length < 1e-6) return const [];
  final direction = (b - a) / length;
  final gaps = <(double, double)>[];
  for (final (p, q) in doors) {
    if (cross(direction, p - a).abs() > .12 || cross(direction, q - a).abs() > .12) continue;
    final s = dot(direction, p - a), t = dot(direction, q - a);
    final from = math.max(0.0, math.min(s, t)), to = math.min(length, math.max(s, t));
    if (to - from > 1e-3) gaps.add((from, to));
  }
  gaps.sort((x, y) => x.$1.compareTo(y.$1));
  final result = <(Offset, Offset)>[];
  var at = 0.0;
  for (final (from, to) in gaps) {
    if (from - at > 1e-3) result.add((a + direction * at, a + direction * from));
    at = math.max(at, to);
  }
  if (length - at > 1e-3) result.add((a + direction * at, b));
  return result;
}
