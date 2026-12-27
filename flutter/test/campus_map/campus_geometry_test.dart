import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/campus_map.dart';
import 'package:primakov_app/features/campus_map/domain/geometry.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';

import 'campus_map_data_test.dart' show loadCampus;

/// Середины контуров из OpenStreetMap (широта, долгота): независимая проверка положения и масштаба.
const _landmarks = {
  'teachers': (55.754226, 37.316693),
  'vzlet-1': (55.758238, 37.317911),
  'vzlet-2': (55.757810, 37.317740),
  'boarding-3': (55.758130, 37.317151),
  'boarding-4': (55.758433, 37.316570),
};

void main() {
  test('место подписи у фигуры с вырезом — вне выреза и там, где просторнее', () {
    List<Offset> box(double l, double t, double r, double b) => [Offset(l, t), Offset(r, t), Offset(r, b), Offset(l, b)];
    final hole = box(10, 5, 60, 95);
    final p = roomiestPoint(box(0, 0, 100, 100), [hole]);
    expect(containsPoint(hole, p), isFalse);
    expect(p.dx, closeTo(80, 4));
  });

  late CampusMap map;
  setUpAll(() => map = loadCampus());

  test('объекты стоят на своих географических координатах с точностью до 4 м', () {
    const metersPerLatitude = 111340.0;
    final metersPerLongitude = 111320 * math.cos(55.7558 * math.pi / 180);
    _landmarks.forEach((id, geo) {
      final expected = Offset((geo.$2 - 37.3172) * metersPerLongitude, (55.7558 - geo.$1) * metersPerLatitude);
      final actual = centroid(map.objectById(id)!.parts.first.points);
      expect((actual - expected).distance, lessThan(4), reason: '$id: $actual вместо $expected');
    });
  });

  test('парковки: три площадки, карманы вдоль улицы, правдоподобный шаг мест', () {
    expect(map.parking.map((p) => p.id), containsAll(['north', 'southwest', 'south', 'parallel', 'street-a']));
    expect(map.parking.firstWhere((p) => p.id == 'north').rows, hasLength(5));
    expect(map.parking.firstWhere((p) => p.id == 'southwest').rows, hasLength(2));
    for (final lot in map.parking) {
      expect(lot.capacity.$1, lessThanOrEqualTo(lot.capacity.$2));
      for (final row in lot.rows) {
        expect(row.stallLines, hasLength(row.count + 1));
        final pitch = polylineLength(row.line) / row.count;
        expect(pitch, inInclusiveRange(2.3, 7), reason: lot.id);
      }
    }
  });

  test('место без видимой разметки не выдаётся за достоверное', () {
    for (final lot in map.parking.where((p) => !p.isMarked)) {
      expect(lot.confidence, SurveyConfidence.low, reason: lot.id);
    }
    expect(map.parking.firstWhere((p) => p.id == 'south').rows, isEmpty);
  });

  test('парковочные места и дороги не заходят на здания', () {
    final buildings = [for (final o in map.objects) for (final p in o.parts) (o.id, p.points)];
    for (final (id, polygon) in buildings) {
      for (final lot in map.parking) {
        for (final row in lot.rows) {
          for (final (a, b) in row.stallLines) {
            expect(containsPoint(polygon, a) || containsPoint(polygon, b), isFalse, reason: '${lot.id} на $id');
          }
        }
      }
      for (final road in map.surfaces.where((s) => s.kind == SurfaceKind.road || s.kind == SurfaceKind.asphalt)) {
        final outline = road.outline;
        for (final v in polygon) {
          expect(containsPoint(outline, v), isFalse, reason: '$id стоит на дороге');
        }
      }
    }
  });

  test('деревья не стоят на зданиях, проезжей части и парковках', () {
    final blocked = [
      for (final o in map.objects) for (final p in o.parts) p.points,
      for (final c in map.context) c.points,
      for (final s in map.surfaces)
        if (s.kind == SurfaceKind.road || s.kind == SurfaceKind.asphalt || s.kind == SurfaceKind.lane) s.outline,
    ];
    for (final tree in map.trees) {
      expect(blocked.any((b) => containsPoint(b, tree.position)), isFalse, reason: '${tree.position}');
    }
  });

  test('посадки неоднородны: несколько видов и разные размеры', () {
    expect(map.trees.map((t) => t.kind).toSet(), TreeKind.values.toSet());
    final radii = map.trees.map((t) => t.radius).toList()..sort();
    expect(radii[radii.length * 9 ~/ 10] / radii[radii.length ~/ 10], greaterThan(2));
  });

  test('футбольное поле лежит внутри дорожки, баскетбольная площадка — тоже', () {
    final s = map.objectById('stadium')!.stadium!;
    expect(s.field.width, closeTo(61.4, 1));
    final track = stadiumOutline(s, margin: -s.lanes + 2);
    for (final p in [...s.fieldCorners, ...s.court]) {
      expect(containsPoint(track, p), isTrue, reason: '$p');
    }
  });

  group('переход и дорожка по схеме территории (FL-63)', () {
    double gap(List<Offset> polygon, Offset p) => [
          for (final (q, _) in alongPolyline([...polygon, polygon.first], 400)) (q - p).distance,
        ].reduce(math.min);
    double between(List<Offset> a, List<Offset> b) => math.min([for (final p in a) gap(b, p)].reduce(math.min), [for (final p in b) gap(a, p)].reduce(math.min));

    test('крытый переход соединяет корпуса 1–7 и 8–11 классов без разрыва', () {
      final passage = map.objectById('passage')!.parts;
      for (final id in ['school-1-7', 'arts', 'stage']) {
        final nearest = [for (final a in passage) for (final b in map.objectById(id)!.parts) between(a.points, b.points)].reduce(math.min);
        expect(nearest, lessThan(.6), reason: id);
      }
    });

    final ways = <List<Offset>>[];
    setUpAll(() => ways.addAll([for (final s in map.surfaces) if (s.kind == SurfaceKind.run && s.width != null) smooth(s.points)]));

    test('дорожка непрерывна: каждый участок примыкает к другому', () {
      expect(ways.length, greaterThan(1));
      for (final way in ways) {
        for (final end in [way.first, way.last]) {
          final others = [for (final w in ways) if (!identical(w, way)) for (final p in w) (p - end).distance];
          expect(others.reduce(math.min), lessThan(3), reason: 'обрыв в $end');
        }
      }
    });

    test('дорожка огибает учебные корпуса и заходит во двор', () {
      final points = [for (final w in ways) ...w];
      for (final (name, at) in const [
        ('перед корпусом 1–7', Offset(-88, -92)), ('перед вестибюлем', Offset(-90, -26)), ('за корпусом 1–7', Offset(56, -106)),
        ('за спортивным ядром', Offset(20, 113)), ('у пансиона', Offset(-5, -288)), ('во дворе', Offset(-20, -104)),
      ]) {
        expect(points.map((p) => (p - at).distance).reduce(math.min), lessThan(5), reason: name);
      }
    });

    test('дорожка не заходит на здания и не выходит за ограду', () {
      for (final way in ways) {
        for (final p in way) {
          for (final o in map.objects) {
            for (final part in o.parts) {
              expect(containsPoint(part.points, p), isFalse, reason: '$p на ${o.id}');
            }
          }
          expect(containsPoint(map.fences.first, p), isTrue, reason: '$p за оградой');
        }
      }
    });
  });
}
