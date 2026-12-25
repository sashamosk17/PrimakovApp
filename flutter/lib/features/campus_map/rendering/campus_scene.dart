import 'dart:math' as math;
import 'dart:ui';

import '../domain/campus_map.dart';
import '../domain/geometry.dart';
import 'campus_projection.dart';
import 'label_layout.dart';

/// Видимая зрителю стена: нижние углы на земле слева направо.
class SceneWall {
  const SceneWall({required this.left, required this.right, required this.rise, required this.length, required this.facing});

  final Offset left;
  final Offset right;

  /// Сдвиг от подножия к карнизу.
  final Offset rise;
  final double length;

  /// От -1 (стена смотрит влево) до 1 (вправо).
  final double facing;

  /// Точка стены: u вдоль, v снизу вверх, оба 0..1.
  Offset at(double u, double v) => Offset.lerp(left, right, u)! + rise * v;
  List<Offset> get outline => [left, right, right + rise, left + rise];
}

/// Всё, что стоит на земле и участвует в порядке отрисовки.
sealed class SceneSolid {
  const SceneSolid(this.footprint, this.bounds);

  /// Выпуклый контур в повёрнутых метрах: по нему решается, кто кого загораживает.
  final List<Offset> footprint;
  final Rect bounds;
}

/// Объём на крыше: низ и верх в координатах сцены.
class SceneItem {
  const SceneItem(this.kind, this.base, this.lid);

  final RoofItemKind kind;
  final List<Offset> base;
  final List<Offset> lid;
}

class ScenePart extends SceneSolid {
  const ScenePart({
    required this.objectId,
    required this.source,
    required this.roof,
    required this.walls,
    required this.items,
    required List<Offset> footprint,
    required Rect bounds,
  }) : super(footprint, bounds);

  /// null — соседняя постройка: её видно, но выбрать нельзя.
  final String? objectId;
  final BuildingPart source;
  final List<Offset> roof;
  final List<SceneWall> walls;

  /// От дальних к ближним.
  final List<SceneItem> items;

  bool contains(Offset p) =>
      bounds.contains(p) && (containsPoint(roof, p) || walls.any((w) => containsPoint(w.outline, p)));

  Path get silhouette {
    var path = Path()..addPolygon(roof, true);
    for (final w in walls) {
      path = Path.combine(PathOperation.union, path, Path()..addPolygon(w.outline, true));
    }
    return path;
  }
}

class SceneTree extends SceneSolid {
  const SceneTree({
    required this.base,
    required this.radius,
    required this.kind,
    required this.seed,
    required List<Offset> footprint,
    required Rect bounds,
  }) : super(footprint, bounds);

  final Offset base;
  final double radius;
  /// Разных крон у каждого вида.
  static const int shapes = 12;

  final TreeKind kind;

  /// Определяет форму кроны и оттенок.
  final int seed;
}

class SceneLabel {
  const SceneLabel({required this.id, required this.anchor, required this.area, required this.tips, required this.priority, required this.isBlock, required this.hasBlocks});

  final String id;

  /// Середина главной крыши.
  final Offset anchor;

  /// Объект целиком.
  final Rect area;

  /// Верхняя, нижняя, правая и левая точки контура.
  final Map<LabelSpot, Offset> tips;
  final int priority;

  Offset tipOf(LabelSpot spot) => tips[spot] ?? anchor;

  /// Блок внутри корпуса: подписывается только вблизи, тогда же пропадает подпись всего корпуса.
  final bool isBlock;
  final bool hasBlocks;
}

/// Кто рисуется раньше: true — [a], false — [b], null — всё равно.
/// Ищется прямая, которая разделяет выпуклые контуры; дальний от зрителя идёт первым.
bool? drawnBefore(List<Offset> a, List<Offset> b) {
  var best = -double.infinity;
  var depth = 0.0;
  void scan(List<Offset> from, List<Offset> to, double sign) {
    for (var i = 0; i < from.length; i++) {
      final edge = from[(i + 1) % from.length] - from[i];
      if (edge.distanceSquared < 1e-9) continue;
      final normal = Offset(edge.dy, -edge.dx) / edge.distance;
      var gap = double.infinity;
      for (final p in to) {
        gap = math.min(gap, dot(normal, p - from[i]));
      }
      if (gap > best + 1e-6) {
        best = gap;
        depth = normal.dy * sign;
      }
    }
  }

  scan(a, b, 1);
  scan(b, a, -1);
  return depth.abs() < 1e-3 ? null : depth > 0;
}

/// Спроецированная и отсортированная геометрия. Строится один раз на поворот и не зависит от темы и масштаба.
class CampusScene {
  CampusScene._(this.map, this.projection, this.solids, this.labels, this.bounds, this.home);

  factory CampusScene.build(CampusMap map, CampusProjection projection) {
    final solids = <SceneSolid>[
      for (final o in map.objects)
        for (final p in o.parts) _part(o.id, p, projection),
      for (final p in map.context) _part(null, p, projection),
      for (final (i, t) in map.trees.indexed) _tree(t, i, projection),
    ];
    return CampusScene._(
      map,
      projection,
      _sorted(solids),
      [for (final o in map.objects) _label(map, o, projection)],
      _projectRect(map.bounds, projection),
      _home(map, projection),
    );
  }

  final CampusMap map;
  final CampusProjection projection;

  /// Здания и деревья от дальних к ближним.
  final List<SceneSolid> solids;
  final List<SceneLabel> labels;
  final Rect bounds;

  /// Область общего вида: все объекты кампуса и размеченные парковки.
  final Rect home;

  /// Постройки от ближних к дальним.
  late final List<ScenePart> _nearestParts = solids.reversed.whereType<ScenePart>().toList();

  /// Ближайшая к зрителю постройка под точкой сцены.
  ScenePart? partAt(Offset p) {
    for (final part in _nearestParts) {
      if (part.contains(p)) return part;
    }
    return null;
  }

  /// Объект под точкой сцены с учётом высоты и загораживания.
  String? hitTest(Offset p) {
    if (partAt(p) case final part?) return part.objectId;
    final ground = projection.unprojectGround(p);
    for (final o in map.objects) {
      if (o.stadium != null && containsPoint(stadiumOutline(o.stadium!), ground)) return o.id;
    }
    return null;
  }

  List<ScenePart> partsOf(String id) {
    final ids = {id, ...map.childrenOf(id).map((o) => o.id)};
    return [for (final s in solids) if (s is ScenePart && ids.contains(s.objectId)) s];
  }

  Rect boundsOfObject(String id) {
    final stadium = map.objectById(id)?.stadium;
    return boundsOf([
      for (final p in partsOf(id)) ...[p.bounds.topLeft, p.bounds.bottomRight],
      if (stadium != null) ...stadiumOutline(stadium).map(projection.project),
    ]);
  }

  static ScenePart _part(String? id, BuildingPart part, CampusProjection projection) {
    final base = normalized([for (final p in part.points) projection.rotate(p)]);
    final roof = [for (final p in base) projection.projectRotated(p, part.height)];
    return ScenePart(
      objectId: id,
      source: part,
      roof: roof,
      walls: _walls(base, part.height, projection),
      items: _items(part, projection),
      footprint: normalized(convexHull(base)),
      bounds: boundsOf([...roof, for (final p in base) projection.projectRotated(p)]),
    );
  }

  static List<SceneItem> _items(BuildingPart part, CampusProjection projection) {
    final items = [...part.items]
      ..sort((a, b) => projection.rotate(centroid(a.points)).dy.compareTo(projection.rotate(centroid(b.points)).dy));
    return [
      for (final item in items)
        SceneItem(
          item.kind,
          [for (final p in item.points) projection.project(p, part.height)],
          [for (final p in item.points) projection.project(p, part.height + item.height)],
        ),
    ];
  }

  static List<SceneWall> _walls(List<Offset> base, double height, CampusProjection projection) {
    final rise = projection.projectRotated(Offset.zero, height);
    final walls = <SceneWall>[];
    for (var i = 0; i < base.length; i++) {
      final a = base[i], b = base[(i + 1) % base.length];
      final edge = b - a;
      final normal = Offset(edge.dy, -edge.dx) / edge.distance;
      if (normal.dy <= 1e-3) continue;
      final pa = projection.projectRotated(a), pb = projection.projectRotated(b);
      final flip = pa.dx > pb.dx;
      walls.add(SceneWall(left: flip ? pb : pa, right: flip ? pa : pb, rise: rise, length: edge.distance, facing: normal.dx));
    }
    return walls..sort((x, y) => (x.left.dy + x.right.dy).compareTo(y.left.dy + y.right.dy));
  }

  static SceneLabel _label(CampusMap map, CampusObject o, CampusProjection projection) {
    final parts = map.partsOf(o.id);
    final Offset anchor;
    if (o.stadium != null) {
      anchor = projection.project(o.stadium!.center);
    } else {
      final biggest = parts.reduce((a, b) => signedArea(a.points).abs() >= signedArea(b.points).abs() ? a : b);
      var center = polygonCenter(biggest.points);
      if (parts.length > 1) {
        final middle = boundsOf([for (final p in parts) ...p.points]).center;
        // Метка корпуса — на части, ближайшей к его середине
        final nearest = parts.reduce(
          (a, b) => (centroid(a.points) - middle).distance <= (centroid(b.points) - middle).distance ? a : b,
        );
        center = polygonCenter(nearest.points);
      }
      anchor = projection.project(center, biggest.height);
    }
    final outline = [
      for (final p in parts)
        for (final v in p.points) ...[projection.project(v), projection.project(v, p.height)],
      if (o.stadium != null) ...stadiumOutline(o.stadium!).map(projection.project),
    ];
    final area = boundsOf(outline), middle = area.center;
    // Крайняя точка, но не дальний угол: отход от середины стороны штрафуется
    Offset extreme(Offset direction) {
      double score(Offset p) => dot(p - middle, direction) - .5 * dot(p - middle, Offset(-direction.dy, direction.dx)).abs();
      return outline.reduce((a, b) => score(a) >= score(b) ? a : b);
    }

    return SceneLabel(
      id: o.id,
      anchor: anchor,
      area: area,
      tips: {
        LabelSpot.above: extreme(const Offset(0, -1)),
        LabelSpot.below: extreme(const Offset(0, 1)),
        LabelSpot.right: extreme(const Offset(1, 0)),
        LabelSpot.left: extreme(const Offset(-1, 0)),
      },
      priority: o.priority,
      isBlock: o.parentId != null,
      hasBlocks: map.childrenOf(o.id).isNotEmpty,
    );
  }

  static Rect _projectRect(Rect r, CampusProjection projection) =>
      boundsOf([r.topLeft, r.topRight, r.bottomLeft, r.bottomRight].map(projection.project));

  static Rect _home(CampusMap map, CampusProjection projection) => boundsOf([
        for (final o in map.objects) ...[
          for (final p in o.parts)
            for (final v in p.points) ...[projection.project(v), projection.project(v, p.height)],
          if (o.stadium != null) ...stadiumOutline(o.stadium!).map(projection.project),
        ],
        for (final lot in map.parking)
          for (final row in lot.rows) ...row.line.map(projection.project),
      ]);

  static SceneTree _tree(Tree tree, int index, CampusProjection projection) {
    final r = projection.rotate(tree.position), radius = tree.radius;
    final base = projection.projectRotated(r);
    return SceneTree(
      base: base,
      radius: radius,
      kind: tree.kind,
      seed: index % SceneTree.shapes,
      footprint: [r + const Offset(-.5, -.5), r + const Offset(.5, -.5), r + const Offset(.5, .5), r + const Offset(-.5, .5)],
      bounds: Rect.fromLTRB(base.dx - radius * 1.2, base.dy - radius * 3, base.dx + radius * 1.2, base.dy + radius * .5),
    );
  }

  /// Топологическая сортировка: ограничения только между теми, кто перекрывается на экране.
  static List<SceneSolid> _sorted(List<SceneSolid> solids) {
    final items = ([for (final solid in solids) (solid: solid, y: centroid(solid.footprint).dy)]..sort((a, b) => a.y.compareTo(b.y))).map((i) => i.solid).toList();
    final behind = List.generate(items.length, (_) => <int>[]);
    // Деревья между собой не сравниваются: дереву хватает зданий после него
    final buildings = [for (final (i, solid) in items.indexed) if (solid is! SceneTree) i];
    var next = 0;
    for (var i = 0; i < items.length; i++) {
      while (next < buildings.length && buildings[next] <= i) {
        next++;
      }
      final a = items[i], isTree = a is SceneTree;
      for (var k = isTree ? next : i + 1; k < (isTree ? buildings.length : items.length); k++) {
        final j = isTree ? buildings[k] : k, b = items[j];
        if (!a.bounds.overlaps(b.bounds)) continue;
        final before = drawnBefore(a.footprint, b.footprint);
        if (before == null) continue;
        before ? behind[j].add(i) : behind[i].add(j);
      }
    }
    final state = List.filled(items.length, false);
    final result = <SceneSolid>[];
    void visit(int i) {
      if (state[i]) return;
      state[i] = true;
      behind[i].forEach(visit);
      result.add(items[i]);
    }

    for (var i = 0; i < items.length; i++) {
      visit(i);
    }
    return result;
  }
}

/// Прямоугольник со скруглёнными торцами в метрах: дорожка стадиона.
List<Offset> stadiumOutline(StadiumGeometry s, {double margin = 0}) {
  final r = s.radius + margin;
  const steps = 18;
  return [
    for (var i = 0; i <= steps; i++) s.at(s.straight / 2 + r * math.sin(math.pi * i / steps), -r * math.cos(math.pi * i / steps)),
    for (var i = 0; i <= steps; i++) s.at(-s.straight / 2 - r * math.sin(math.pi * i / steps), r * math.cos(math.pi * i / steps)),
  ];
}
