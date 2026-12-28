import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/geometry.dart';
import 'package:primakov_app/features/campus_map/domain/indoor.dart';
import 'package:primakov_app/features/campus_map/domain/indoor_search.dart';
import 'package:primakov_app/features/campus_map/domain/map_point.dart';
import 'package:primakov_app/features/campus_map/domain/routing.dart';
import 'package:primakov_app/features/campus_map/ui/campus_search.dart';

import 'demo_package.dart';

/// Планы, которые видит ученик на демо-стенде: корпуса A и B и спортивный блок.
void main() {
  const a = 'DEMO-1', sports = 'DEMO-2', b = 'DEMO-3';
  final demo = DemoPackage(), catalog = demo.catalog, map = DemoPackage.campus();

  RouteOptions options({bool avoidStairs = false}) => RouteOptions(
        avoidStairs: avoidStairs,
        closed: {for (final s in catalog.spaces) if (s.isClosed) s.id},
        dead: {for (final s in catalog.spaces) if (!s.type.isPassage) s.id},
      );
  RouteStop room(String building, String number) => catalog.spaces.singleWhere((s) => s.building == building && s.number == number).id;
  FoundRoute route(RouteStop from, RouteStop to, {bool avoidStairs = false}) => findRoute(demo.graph, [from, to], options(avoidStairs: avoidStairs)) as FoundRoute;
  List<FloorRef?> floors(FoundRoute r) => [for (final s in r.steps) s.floor];

  test('номера корпуса B — как на указателе', () {
    final numbers = {for (final s in catalog.spaces) if (s.building == b && s.number != null) int.parse(s.number!)};
    Iterable<int> range(int from, int to) => [for (var n = from; n <= to; n++) n];
    expect(numbers, {
      ...range(110, 115), ...range(120, 125), ...range(140, 145), ...range(150, 152), //
      ...range(210, 215), ...range(220, 225), 230, 231, ...range(240, 247), ...range(250, 253),
      ...range(310, 319), ...range(320, 326), ...range(350, 354),
    });
  });

  test('из корпуса A в корпус B идут по внутреннему переходу, не выходя на улицу', () {
    final r = route(room(a, '101'), room(b, '120'));
    expect(floors(r), [(building: a, level: 1), (building: b, level: 1)]);
    expect(r.steps.first.end, StepEnd.passage);
  });

  test('на плане переход начинается у двери корпуса A, без разрыва (FL-63)', () {
    final r = route(room(a, '124'), room(b, '120'));
    expect(r.steps[0].points.last.distanceTo(r.steps[1].points.first), lessThan(.5));
  });

  test('между этажами и корпусами: A, 3 этаж → B, 3 этаж', () {
    final r = route(room(a, '301'), room(b, '320'));
    expect(floors(r), containsAllInOrder([(building: a, level: 3), (building: a, level: 1), (building: b, level: 1), (building: b, level: 3)]));
    expect(r.steps.map((s) => s.floor), isNot(contains(null)));
  });

  test('в спортивный блок ведёт переход из корпуса B', () {
    final gym = catalog.spaces.singleWhere((s) => s.building == sports && s.name?.of('ru') == 'Большой спортивный зал');
    expect(floors(route(room(a, '201'), gym.id)), containsAllInOrder([(building: a, level: 2), (building: a, level: 1), (building: b, level: 1), (building: sports, level: 1)]));
  });

  test('кто уже на улице, того не ведут сквозь здания', () {
    final main = stopOfNode(catalog.mainEntrance!.id);
    expect(floors(route(main, stopOfNode('demo-1-main'))), [null]);
    expect(floors(route(main, room(a, '101'))), [null, (building: a, level: 1)]);
  });

  test('на втором этаже блоки соединены галереями: спускаться не нужно', () {
    expect(floors(route(room(b, '250'), room(b, '215'))), [(building: b, level: 2)]);
  });

  for (final avoidStairs in [false, true]) {
    test('от главного входа доступно любое помещение${avoidStairs ? ' без лестниц' : ''}', () {
      final from = stopOfNode(catalog.mainEntrance!.id);
      final lost = [
        for (final s in catalog.spaces)
          if (s.type != SpaceType.service && !(avoidStairs && s.type == SpaceType.stairs) && findRoute(demo.graph, [from, s.id], options(avoidStairs: avoidStairs)) is! FoundRoute) '${s.building}/${s.key}',
      ];
      expect(lost, isEmpty);
    });
  }

  test('до каждого корпуса можно дойти как до здания', () {
    for (final building in catalog.buildings) {
      expect(findRoute(demo.graph, [room(a, '101'), stopOfBuilding(building.code)], options()), isA<FoundRoute>(), reason: building.code);
    }
  });

  test('уличные пути не проходят сквозь здания', () {
    final graph = demo.graphJson();
    final nodes = {for (final n in (graph['nodes'] as List).cast<Map<String, dynamic>>()) n['id']: n};
    Offset at(Object? id) {
      final p = nodes[id]!['at'] as List;
      return Offset((p[0] as num).toDouble(), (p[1] as num).toDouble());
    }

    final hits = <String>[];
    for (final e in (graph['edges'] as List).cast<Map<String, dynamic>>().where((e) => e['kind'] == 'outdoor')) {
      for (var t = .05; t < .96; t += .05) {
        final p = Offset.lerp(at(e['a']), at(e['b']), t)!;
        for (final o in map.objects) {
          if (o.parts.any((part) => containsPoint(part.points, p))) hits.add('${e['a']}–${e['b']} × ${o.id}');
        }
      }
    }
    expect(hits, isEmpty);
  });

  test('кабинет находится так, как подписан на стене', () {
    for (final query in ['B120', 'в120', 'b 120']) {
      final first = searchSpaces(catalog, map, query).first.space;
      expect((first.building, first.number), (b, '120'), reason: query);
    }
  });

  group('часть корпуса как точка маршрута', () {
    MapPoint? point(String id) => pointOfObject(catalog, map, id);

    test('столовая, сцена и атриум ведут в само место, а не ко входу в корпус', () {
      for (final (id, name) in [('canteen', 'Столовая'), ('stage', 'Сцена'), ('atrium', 'Атриум'), ('lobby', 'Вестибюль')]) {
        final space = (point(id)! as SpacePoint).space;
        expect((space.building, space.level, space.name?.of('ru')), (b, 1, name));
      }
    });

    test('у блока без одноимённого помещения и у корпуса — здание, без плана — ничего', () {
      expect((point('science')! as BuildingPoint).value.code, b);
      expect((point('school-1-7')! as BuildingPoint).value.code, a);
      expect(point('stadium'), isNull);
    });
  });

  test('при выборе точки маршрута столовая корпуса B есть в списке', () {
    final found = searchPlaces(map, catalog, 'столовая', isPicking: true);
    expect(found.whereType<SpacePlace>().map((p) => p.space.building), contains(b));
  });
}
