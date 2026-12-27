
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/geometry.dart';
import 'package:primakov_app/features/campus_map/domain/routing.dart';

import 'demo_package.dart';

RouteNode node(String id, double x, double y, {int? level = 1, String building = 'A', String? space}) =>
    RouteNode(id: id, at: Place(x, y), floor: level == null ? null : (building: building, level: level), space: space);

RouteStop stop(String key, [String building = 'A']) => (building: building, key: key);

void main() {
  /// r1 — c1 — c2 — r2, комната hall посередине как короткий путь, лестница и лифт на второй этаж.
  RouteGraph small({bool closedStairs = false, bool withLift = true}) => RouteGraph([
        node('r1', 0, 0, space: 'r1'),
        node('c1', 0, 10),
        node('c2', 40, 10),
        node('hall', 20, 0, space: 'hall'),
        node('r2', 40, 0, space: 'r2'),
        node('s1', 40, 14, space: 's'),
        node('s2', 40, 14, level: 2, space: 's'),
        node('l1', 0, 20, space: 'l'),
        node('l2', 0, 20, level: 2, space: 'l'),
        node('r3', 40, 16, level: 2, space: 'r3'),
        node('alone', 90, 90, space: 'alone'),
      ], [
        const RouteLink('r1', 'c1', LinkKind.walk),
        const RouteLink('c1', 'c2', LinkKind.walk),
        const RouteLink('c2', 'r2', LinkKind.walk),
        const RouteLink('r1', 'hall', LinkKind.walk),
        const RouteLink('hall', 'r2', LinkKind.walk),
        const RouteLink('c2', 's1', LinkKind.walk),
        RouteLink('s1', 's2', LinkKind.stairs, isClosed: closedStairs),
        const RouteLink('s2', 'r3', LinkKind.walk),
        const RouteLink('c1', 'l1', LinkKind.walk),
        if (withLift) const RouteLink('l1', 'l2', LinkKind.lift),
        const RouteLink('l2', 'r3', LinkKind.walk),
        const RouteLink('r3', 'cut-by-server', LinkKind.walk),
      ]);

  FoundRoute found(RouteAnswer a) => a as FoundRoute;
  RouteProblem problem(RouteAnswer a) => (a as NoRoute).problem;

  test('кратчайший путь на одном этаже', () {
    final route = found(findRoute(small(), [stop('r1'), stop('r2')]));
    expect(route.steps.single.points, [const Place(0, 0), const Place(40, 0)]);
    expect(route.metres, 40);
    expect(route.seconds, closeTo(40 / 1.2, 1e-9));
    expect(route.steps.single.end, StepEnd.arrive);
  });

  test('чужой кабинет не используется как проход, даже если так короче', () {
    final route = found(findRoute(small(), [stop('r1'), stop('r2')], RouteOptions(dead: {stop('hall'), stop('r1'), stop('r2')})));
    expect(route.metres, 60);
  });

  test('внутренний переход лучше улицы, пока крюк не слишком велик; время показывается настоящее', () {
    RouteGraph yard(double detour) => RouteGraph([
          node('a', 0, 0, space: 'a'),
          node('in', 50, detour),
          node('b', 100, 0, building: 'B', space: 'b'),
          node('in-b', 50, detour, building: 'B'),
          node('out', 50, 0, level: null),
        ], const [
          RouteLink('a', 'in', LinkKind.walk),
          RouteLink('in', 'in-b', LinkKind.passage),
          RouteLink('in-b', 'b', LinkKind.walk),
          RouteLink('a', 'out', LinkKind.outdoor),
          RouteLink('out', 'b', LinkKind.outdoor),
        ]);
    List<StepEnd> ends(double detour) => [for (final s in found(findRoute(yard(detour), [stop('a'), stop('b', 'B')])).steps) s.end];
    expect(ends(80), [StepEnd.passage, StepEnd.arrive]);
    expect(ends(400), isNot(contains(StepEnd.passage)));
    expect(found(findRoute(yard(400), [stop('a'), stop('b', 'B')])).seconds, closeTo(100 / 1.2, 1e-9));
  });

  test('между этажами: лестница, а без лестниц — лифт', () {
    final byStairs = found(findRoute(small(), [stop('r1'), stop('r3')]));
    expect(byStairs.steps.map((s) => s.end), [StepEnd.stairs, StepEnd.arrive]);
    expect(byStairs.steps.first.nextFloor, (building: 'A', level: 2));
    final byLift = found(findRoute(small(), [stop('r1'), stop('r3')], const RouteOptions(avoidStairs: true)));
    expect(byLift.steps.first.end, StepEnd.lift);
  });

  test('причина отказа понятна', () {
    final g = small(withLift: false);
    expect(problem(findRoute(g, [stop('r1'), stop('r3')], const RouteOptions(avoidStairs: true))), RouteProblem.onlyStairs);
    expect(problem(findRoute(small(withLift: false, closedStairs: true), [stop('r1'), stop('r3')])), RouteProblem.closedWay);
    expect(problem(findRoute(g, [stop('r1'), stop('alone')])), RouteProblem.none);
    expect(problem(findRoute(g, [stop('r1'), stop('нет такого')])), RouteProblem.none);
    expect(problem(findRoute(g, [stop('r1'), stop('r1')])), RouteProblem.same);
    expect(problem(findRoute(g, [stop('r1'), stop('r2')], RouteOptions(closed: {stop('r2')}))), RouteProblem.closedPlace);
  });

  test('закрытая лестница обходится', () {
    expect(found(findRoute(small(closedStairs: true), [stop('r1'), stop('r3')])).steps.first.end, StepEnd.lift);
  });

  test('промежуточная точка: путь идёт через неё по порядку', () {
    final route = found(findRoute(small(), [stop('r1'), stop('l'), stop('r2')]));
    expect(route.steps.map((s) => s.end), [StepEnd.stop, StepEnd.arrive]);
    expect(route.steps.first.points.last, const Place(0, 20));
    expect(route.steps.last.points.first, const Place(0, 20));
  });

  test('через этаж по одной лестнице — один переход, а не два этапа', () {
    final g = RouteGraph([
      for (var i = 1; i <= 3; i++) node('s$i', 0, 0, level: i, space: 's'),
      node('a', 5, 0, space: 'a'),
      node('b', 5, 0, level: 3, space: 'b'),
    ], const [
      RouteLink('a', 's1', LinkKind.walk),
      RouteLink('s1', 's2', LinkKind.stairs),
      RouteLink('s2', 's3', LinkKind.stairs),
      RouteLink('s3', 'b', LinkKind.walk),
    ]);
    final route = found(findRoute(g, [stop('a'), stop('b')]));
    expect(route.steps.length, 2);
    expect(route.steps.first.nextFloor!.level, 3);
    expect(route.steps.first.seconds, closeTo(5 / 1.2 + 36, 1e-9));
  });

  group('входы, здания и переходы', () {
    /// Комната в A — дверь — улица — вход; переход из A в соседний B, если он есть в данных.
    RouteGraph campus({bool withPassage = false}) => RouteGraph([
          node('gate', -50, 0, level: null),
          node('door', 0, 0),
          node('back', 30, 0),
          node('a', 10, 0, space: 'a'),
          node('b-door', 32, 0, building: 'B'),
          node('b', 40, 0, building: 'B', space: 'b'),
          node('b-main', 40, 80, building: 'B'),
        ], [
          const RouteLink('gate', 'door', LinkKind.outdoor),
          const RouteLink('door', 'a', LinkKind.walk),
          const RouteLink('a', 'back', LinkKind.walk),
          const RouteLink('b-door', 'b', LinkKind.walk),
          const RouteLink('b', 'b-main', LinkKind.walk),
          const RouteLink('gate', 'b-main', LinkKind.outdoor),
          if (withPassage) const RouteLink('back', 'b-door', LinkKind.passage),
        ]);

    test('от входа на территорию до комнаты и обратно', () {
      final there = found(findRoute(campus(), [stopOfNode('gate'), stop('a')]));
      expect(there.steps.map((s) => (s.floor, s.end)), [(null, StepEnd.enter), ((building: 'A', level: 1), StepEnd.arrive)]);
      final back = found(findRoute(campus(), [stop('a'), stopOfNode('gate')]));
      expect(back.steps.map((s) => s.end), [StepEnd.exit, StepEnd.arrive]);
    });

    test('от здания до здания: пустых этапов у дверей нет', () {
      final route = found(findRoute(campus(), [stopOfBuilding('A'), stopOfBuilding('B')]));
      expect(route.steps.map((s) => (s.floor, s.end)), [(null, StepEnd.arrive)]);
      expect(route.steps.single.points.length, 3);
    });

    test('остановка у входа в здание, куда и шли: путь на ней кончается', () {
      final route = found(findRoute(campus(), [stopOfNode('gate'), stopOfNode('door'), stopOfBuilding('A')]));
      expect(route.steps.map((s) => s.end), [StepEnd.arrive]);
    });

    test('соседние корпуса соединены, только если переход описан', () {
      final around = found(findRoute(campus(), [stop('a'), stop('b', 'B')]));
      expect(around.steps.map((s) => s.end), [StepEnd.exit, StepEnd.enter, StepEnd.arrive]);
      final through = found(findRoute(campus(withPassage: true), [stop('a'), stop('b', 'B')]));
      expect(through.steps.map((s) => s.end), [StepEnd.passage, StepEnd.arrive]);
      expect(through.steps.first.nextFloor, (building: 'B', level: 1));
    });

    test('незнакомый вид прохода не ломает схему и не используется', () {
      final graph = RouteGraph.fromJson({
        'nodes': [
          {'id': 'a', 'at': [0, 0], 'building': 'A', 'level': 1, 'space': 'a'},
          {'id': 'b', 'at': [5, 0], 'building': 'A', 'level': 1, 'space': 'b'},
        ],
        'edges': [{'a': 'a', 'b': 'b', 'kind': 'teleport'}],
      });
      expect(problem(findRoute(graph, [stop('a'), stop('b')])), RouteProblem.none);
    });

    test('здание без входов и его собственный вход — понятный отказ', () {
      expect(problem(findRoute(campus(), [stop('a'), stopOfBuilding('Z')])), RouteProblem.none);
      expect(problem(findRoute(campus(), [stopOfBuilding('A'), stopOfNode('door')])), RouteProblem.same);
    });
  });

  group('демо-пакет', () {
    final demo = DemoPackage.twoBuildings();
    final dead = {for (final s in demo.catalog.spaces) if (!s.type.isPassage) s.id};
    final closed = {for (final s in demo.catalog.spaces) if (s.isClosed) s.id};
    final options = RouteOptions(dead: dead, closed: closed);

    test('от 101 первого корпуса есть путь до каждого открытого помещения, и он не проходит сквозь стены', () {
      final plans = <FloorRef, List<(Offset, Offset)>>{}, doors = <FloorRef, List<(Offset, Offset)>>{};
      for (final b in demo.catalog.buildings) {
        for (final f in b.floors) {
          final plan = demo.floor(b.code, f.level), ref = (building: b.code, level: f.level);
          plans[ref] = [
            for (final s in plan.spaces)
              for (final ring in [s.polygon, ...s.holes])
                for (var i = 0; i < ring.length; i++) (ring[i], ring[(i + 1) % ring.length]),
          ];
          doors[ref] = [for (final s in plan.spaces) ...s.doors];
        }
      }
      Offset? crossing(Offset a, Offset b, (Offset, Offset) w) {
        final r = b - a, s = w.$2 - w.$1, d = cross(r, s);
        if (d.abs() < 1e-9) return null;
        final t = cross(w.$1 - a, s) / d, u = cross(w.$1 - a, r) / d;
        return t > .001 && t < .999 && u >= 0 && u <= 1 ? a + r * t : null;
      }

      bool isOpen(Offset p, Iterable<(Offset, Offset)> doors) => doors.any((d) => (p - d.$1).distance + (p - d.$2).distance < (d.$2 - d.$1).distance + .05);
      final from = demo.catalog.spaces.firstWhere((s) => s.building == 'DEMO-1' && s.number == '101').id;
      var checked = 0;
      for (final s in demo.catalog.spaces) {
        if (s.id == from || s.isClosed) continue;
        final answer = findRoute(demo.graph, [from, s.id], options);
        expect(answer, isA<FoundRoute>(), reason: '${s.id}');
        for (final step in (answer as FoundRoute).steps) {
          if (step.floor == null) continue;
          for (var i = 0; i + 1 < step.points.length; i++) {
            final a = Offset(step.points[i].x, step.points[i].y), b = Offset(step.points[i + 1].x, step.points[i + 1].y);
            for (final wall in plans[step.floor]!) {
              final p = crossing(a, b, wall);
              if (p != null) expect(isOpen(p, doors[step.floor]!), isTrue, reason: '${s.id}: стена в $p');
            }
          }
        }
        checked++;
      }
      expect(checked, greaterThan(150));
    });

    test('между корпусами путь выходит на улицу и заходит обратно', () {
      final to = demo.catalog.spaces.firstWhere((s) => s.building == 'DEMO-2' && s.number == '203').id;
      final from = demo.catalog.spaces.firstWhere((s) => s.building == 'DEMO-1' && s.number == '205').id;
      final route = found(findRoute(demo.graph, [from, to], options));
      expect(route.steps.map((s) => s.floor?.building), ['DEMO-1', 'DEMO-1', null, 'DEMO-2', 'DEMO-2']);
      expect(route.steps.map((s) => s.end).skip(1), [StepEnd.exit, StepEnd.enter, StepEnd.stairs, StepEnd.arrive]);
    });

    test('от главного входа есть путь в оба корпуса, и по улице он не идёт сквозь здания', () {
      final map = DemoPackage.campus();
      final walls = [
        // В этом вымышленном пакете крытого перехода нет: улица идёт там, где он стоит. Настоящие планы — в demo_plans_test
        for (final p in [for (final o in map.objects) if (o.id != 'passage') ...o.parts, ...map.context])
          for (var i = 0; i < p.points.length; i++) (p.points[i], p.points[(i + 1) % p.points.length]),
      ];
      bool crosses(Offset a, Offset b, (Offset, Offset) w) =>
          cross(b - a, w.$1 - a) * cross(b - a, w.$2 - a) < 0 && cross(w.$2 - w.$1, a - w.$1) * cross(w.$2 - w.$1, b - w.$1) < 0;
      for (final code in ['DEMO-1', 'DEMO-2']) {
        final outside = found(findRoute(demo.graph, [stopOfNode(demo.catalog.mainEntrance!.id), stopOfBuilding(code)], options)).steps.single;
        final points = [for (final p in outside.points) Offset(p.x, p.y)];
        // Последний отрезок ведёт в саму дверь
        for (var i = 0; i + 2 < points.length; i++) {
          expect(walls.any((w) => crosses(points[i], points[i + 1], w)), isFalse, reason: '$code: ${points[i]} → ${points[i + 1]}');
        }
      }
    });

    test('во втором корпусе лифта нет: без лестниц на второй этаж не попасть', () {
      final ids = {for (final s in demo.catalog.spaces) if (s.building == 'DEMO-2' && s.number != null) s.number!: s.id};
      expect(problem(findRoute(demo.graph, [ids['101']!, ids['201']!], RouteOptions(dead: dead, closed: closed, avoidStairs: true))), RouteProblem.onlyStairs);
    });

    test('служебные помещения в граф ученика не попадают', () {
      expect(demo.graph.has((building: 'DEMO-2', key: '104')), isFalse);
    });
  });
}
