import 'dart:math' as math;

/// Поиск пути по графу проходов. Чистый Dart: ни экрана, ни карты, ни сети.
///
/// A*, а не Дейкстра: у узлов есть координаты, а расстояние по прямой никогда не длиннее пути, поэтому
/// ответ остаётся кратчайшим, но просматривается меньше узлов. На графе школы оба быстры; при нулевой
/// оценке остатка алгоритм превращается в Дейкстру.

typedef Place = math.Point<double>;

/// Этаж корпуса; null — улица.
typedef FloorRef = ({String building, int level});

/// Место, до которого или через которое идут: помещение (корпус и ключ), вход или здание целиком.
typedef RouteStop = ({String building, String key});

/// Именованный узел схемы.
RouteStop stopOfNode(String id) => (building: '', key: id);

/// Любой вход в здание с улицы.
RouteStop stopOfBuilding(String code) => (building: code, key: '');

/// [passage] — подтверждённый переход между корпусами. Сам по себе он не появляется: соседство зданий прохода не означает.
enum LinkKind { walk, stairs, lift, outdoor, passage }

class RouteNode {
  const RouteNode({required this.id, required this.at, this.floor, this.space});

  factory RouteNode.fromJson(Map<String, dynamic> json) => RouteNode(
        id: json['id'] as String,
        at: Place(((json['at'] as List)[0] as num).toDouble(), ((json['at'] as List)[1] as num).toDouble()),
        floor: json['building'] == null ? null : (building: json['building'] as String, level: json['level'] as int),
        space: json['space'] as String?,
      );

  final String id;
  final Place at;
  final FloorRef? floor;

  /// Ключ помещения, которое представляет узел.
  final String? space;

  RouteStop? get stop => floor == null || space == null ? null : (building: floor!.building, key: space!);
}

class RouteLink {
  const RouteLink(this.a, this.b, this.kind, {this.isClosed = false});

  /// null — вид прохода из более новой версии данных: что это, приложение не знает и вести по нему не станет.
  static RouteLink? fromJson(Map<String, dynamic> json) {
    final kind = LinkKind.values.asNameMap()[json['kind']];
    return kind == null ? null : RouteLink(json['a'] as String, json['b'] as String, kind, isClosed: json['closed'] == true);
  }

  final String a;
  final String b;
  final LinkKind kind;
  final bool isClosed;
}

class RouteGraph {
  RouteGraph(Iterable<RouteNode> nodes, Iterable<RouteLink> links) : _nodes = {for (final n in nodes) n.id: n} {
    for (final l in links) {
      // Сервер вырезает недоступные места: оборванное ребро — не ошибка
      if (!_nodes.containsKey(l.a) || !_nodes.containsKey(l.b)) continue;
      (_links[l.a] ??= []).add((l.b, l));
      (_links[l.b] ??= []).add((l.a, l));
      if (l.kind != LinkKind.outdoor) continue;
      for (final id in [l.a, l.b]) {
        if (_nodes[id]!.floor case final floor?) (_entrances[floor.building] ??= {}).add(_nodes[id]!);
      }
    }
    for (final n in _nodes.values) {
      if (n.stop case final stop?) (_stops[stop] ??= []).add(n);
    }
  }

  factory RouteGraph.fromJson(Map<String, dynamic> json) => RouteGraph(
        [for (final n in json['nodes'] as List) RouteNode.fromJson(n as Map<String, dynamic>)],
        [for (final e in json['edges'] as List) RouteLink.fromJson(e as Map<String, dynamic>)].nonNulls,
      );

  final Map<String, RouteNode> _nodes;
  final Map<String, List<(String, RouteLink)>> _links = {};
  final Map<RouteStop, List<RouteNode>> _stops = {};

  /// Узлы у дверей на улицу.
  final Map<String, Set<RouteNode>> _entrances = {};

  bool has(RouteStop stop) => _nodesOf(stop).isNotEmpty;

  List<RouteNode> _nodesOf(RouteStop stop) => stop.building.isEmpty
      ? [if (_nodes[stop.key] case final node?) node]
      : (stop.key.isEmpty ? [...?_entrances[stop.building]] : _stops[stop] ?? const []);
}

class RouteOptions {
  const RouteOptions({this.avoidStairs = false, this.closed = const {}, this.dead = const {}});

  final bool avoidStairs;

  /// Закрытые помещения: ни войти, ни пройти.
  final Set<RouteStop> closed;

  /// Помещения, через которые не ходят: в них можно только начать или закончить.
  final Set<RouteStop> dead;
}

enum RouteProblem {
  /// Начало и конец — одно место.
  same,

  /// Начало или конец закрыты.
  closedPlace,

  /// Проход временно закрыт, другого нет.
  closedWay,

  /// Без лестниц не дойти.
  onlyStairs,
  none,
}

sealed class RouteAnswer {
  const RouteAnswer();
}

class NoRoute extends RouteAnswer {
  const NoRoute(this.problem);
  final RouteProblem problem;
}

/// Чем кончается этап.
enum StepEnd { stairs, lift, enter, exit, passage, stop, arrive }

/// Часть пути на одном этаже или на улице.
class RouteStep {
  const RouteStep({required this.floor, required this.points, required this.end, required this.metres, required this.seconds, this.nextFloor});

  final FloorRef? floor;
  final List<Place> points;
  final StepEnd end;

  /// Куда ведёт лестница, лифт или вход.
  final FloorRef? nextFloor;
  final double metres;
  final double seconds;
}

class FoundRoute extends RouteAnswer {
  const FoundRoute(this.steps);
  final List<RouteStep> steps;

  double get metres => steps.fold(0, (sum, s) => sum + s.metres);
  double get seconds => steps.fold(0, (sum, s) => sum + s.seconds);
}

const double _walkingSpeed = 1.2; // м/с, спокойный шаг в коридоре
const double _stairsSeconds = 18, _liftSeconds = 24; // на этаж; у лифта сюда заложено ожидание

double _cost(RouteLink link, RouteNode a, RouteNode b) {
  final walk = a.at.distanceTo(b.at) / _walkingSpeed;
  return switch (link.kind) {
    LinkKind.stairs => math.max(walk, _stairsSeconds),
    LinkKind.lift => math.max(walk, _liftSeconds),
    _ => walk,
  };
}

/// Во сколько раз улица «длиннее» при выборе пути. На показанное время не влияет: между уроками проще пройти
/// внутренним переходом, чем одеваться и выходить, даже если по улице ближе. Действует только между помещениями:
/// кто начинает или заканчивает на улице, у входа, тому обычная длина.
const double _outdoorReluctance = 3;

/// Путь через [stops] по порядку: начало, остановки, конец.
RouteAnswer findRoute(RouteGraph graph, List<RouteStop> stops, [RouteOptions options = const RouteOptions()]) {
  assert(stops.length >= 2);
  for (var i = 0; i + 1 < stops.length; i++) {
    if (stops[i] == stops[i + 1]) return const NoRoute(RouteProblem.same);
  }
  if (stops.any(options.closed.contains)) return const NoRoute(RouteProblem.closedPlace);
  final steps = <RouteStep>[];
  RouteNode? at;
  for (var i = 0; i + 1 < stops.length; i++) {
    // Следующий участок продолжается из того узла, где закончился прошлый
    final from = at == null ? graph._nodesOf(stops[i]) : [at];
    final path = _shortest(graph, from, stops[i + 1], options);
    if (path == null) return NoRoute(_explain(graph, from, stops[i + 1], options));
    at = path.last.$1;
    final isLast = i + 2 == stops.length;
    if (path.length > 1) {
      steps.addAll(_split(path, isLast: isLast));
      continue;
    }
    // Уже на месте: начало или остановка — сам вход в здание, куда идут
    if (!isLast) continue;
    if (steps.isEmpty) return const NoRoute(RouteProblem.same);
    final RouteStep(:floor, :points, :metres, :seconds) = steps.removeLast();
    steps.add(RouteStep(floor: floor, points: points, end: StepEnd.arrive, nextFloor: null, metres: metres, seconds: seconds));
  }
  return FoundRoute(steps);
}

RouteProblem _explain(RouteGraph graph, List<RouteNode> from, RouteStop to, RouteOptions options) {
  if (options.avoidStairs && _shortest(graph, from, to, RouteOptions(closed: options.closed, dead: options.dead)) != null) return RouteProblem.onlyStairs;
  if (_shortest(graph, from, to, RouteOptions(avoidStairs: options.avoidStairs, dead: options.dead), ignoreClosed: true) != null) return RouteProblem.closedWay;
  return RouteProblem.none;
}

/// Узлы пути и ребро, которым пришли в каждый; у первого ребра нет.
List<(RouteNode, RouteLink?)>? _shortest(RouteGraph graph, List<RouteNode> from, RouteStop to, RouteOptions options, {bool ignoreClosed = false}) {
  final goals = graph._nodesOf(to);
  if (goals.isEmpty) return null;
  final goalIds = {for (final g in goals) g.id};
  double remaining(RouteNode n) => goals.map((g) => g.at.distanceTo(n.at)).reduce(math.min) / _walkingSpeed;

  final isIndoors = from.every((n) => n.space != null) && goals.every((n) => n.space != null);
  final starts = {for (final n in from) n.stop};
  final cost = <String, double>{}, came = <String, (String, RouteLink)>{}, done = <String>{};
  final queue = _Queue();
  for (final n in from) {
    cost[n.id] = 0;
    queue.add(n.id, remaining(n));
  }
  while (queue.isNotEmpty) {
    final id = queue.removeFirst();
    if (!done.add(id)) continue;
    final node = graph._nodes[id]!;
    if (goalIds.contains(id)) {
      final path = <(RouteNode, RouteLink?)>[];
      for (String? at = id; at != null; at = came[at]?.$1) {
        path.add((graph._nodes[at]!, came[at]?.$2));
      }
      return path.reversed.toList();
    }
    for (final (nextId, link) in graph._links[id] ?? const <(String, RouteLink)>[]) {
      if (done.contains(nextId) || (link.isClosed && !ignoreClosed) || (options.avoidStairs && link.kind == LinkKind.stairs)) continue;
      final next = graph._nodes[nextId]!, stop = next.stop;
      if (stop != null && !goalIds.contains(nextId) && (options.closed.contains(stop) || (options.dead.contains(stop) && !starts.contains(stop)))) continue;
      final total = cost[id]! + _cost(link, node, next) * (isIndoors && link.kind == LinkKind.outdoor ? _outdoorReluctance : 1);
      if (total >= (cost[nextId] ?? double.infinity)) continue;
      cost[nextId] = total;
      came[nextId] = (id, link);
      queue.add(nextId, total + remaining(next));
    }
  }
  return null;
}

/// Делит путь там, где меняется этаж или где выходят на улицу.
List<RouteStep> _split(List<(RouteNode, RouteLink?)> path, {required bool isLast}) {
  final steps = <RouteStep>[];
  var points = [path.first.$1.at];
  var metres = 0.0, seconds = 0.0;
  FloorRef? floor = path.first.$1.floor;

  void close(StepEnd end, FloorRef? next) {
    steps.add(RouteStep(floor: floor, points: _straightened(points), end: end, nextFloor: next, metres: metres, seconds: seconds));
    metres = seconds = 0;
  }

  for (var i = 1; i < path.length; i++) {
    final (node, link) = path[i];
    final (previous, _) = path[i - 1];
    final isVertical = link!.kind == LinkKind.stairs || link.kind == LinkKind.lift;
    final legSeconds = _cost(link, previous, node), legMetres = isVertical ? 0.0 : previous.at.distanceTo(node.at);
    // За дверью путь уже уличный
    if (node.floor == null && floor != null) {
      close(StepEnd.exit, null);
      points = [previous.at];
      floor = null;
    }
    seconds += legSeconds;
    metres += legMetres;
    if (node.floor == floor) {
      points.add(node.at);
      continue;
    }
    if (isVertical) {
      // По одной лестнице идут до конца: промежуточный этаж — не отдельный этап
      final next = i + 1 < path.length ? path[i + 1].$2 : null;
      if (next?.kind == link.kind) continue;
      close(link.kind == LinkKind.stairs ? StepEnd.stairs : StepEnd.lift, node.floor);
      points = [node.at];
    } else if (link.kind == LinkKind.passage) {
      points.add(node.at);
      close(StepEnd.passage, node.floor);
      points = [node.at];
    } else {
      points.add(node.at);
      close(StepEnd.enter, node.floor);
      points = [node.at];
    }
    floor = node.floor;
  }
  final end = isLast ? StepEnd.arrive : StepEnd.stop;
  close(end, null);
  // Путь от входа или до входа: этапа «внутри» длиной в ноль метров нет
  bool isEmpty(RouteStep s) => s.points.length == 1;
  if (steps.length > 1 && isEmpty(steps.first) && steps.first.end == StepEnd.exit) steps.removeAt(0);
  if (steps.length > 1 && isEmpty(steps.last)) {
    steps.removeLast();
    final last = steps.removeLast();
    steps.add(RouteStep(floor: last.floor, points: last.points, end: end, metres: last.metres, seconds: last.seconds));
  }
  return steps;
}

/// Без лишних точек на прямых участках.
List<Place> _straightened(List<Place> points) {
  final result = <Place>[];
  for (final p in points) {
    if (result.isNotEmpty && result.last.distanceTo(p) < .01) continue;
    if (result.length >= 2) {
      final a = result[result.length - 2], b = result.last;
      final cross = (b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x), dot = (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y);
      if (dot > 0 && cross.abs() < .02 * a.distanceTo(b) * b.distanceTo(p)) result.removeLast();
    }
    result.add(p);
  }
  return result;
}

/// Двоичная куча: в стандартной библиотеке очереди с приоритетом нет.
class _Queue {
  final List<(double, String)> _items = [];

  bool get isNotEmpty => _items.isNotEmpty;

  void add(String id, double priority) {
    _items.add((priority, id));
    var i = _items.length - 1;
    while (i > 0 && _items[(i - 1) ~/ 2].$1 > _items[i].$1) {
      _swap(i, i = (i - 1) ~/ 2);
    }
  }

  String removeFirst() {
    final first = _items.first.$2, last = _items.removeLast();
    if (_items.isEmpty) return first;
    _items[0] = last;
    for (var i = 0;;) {
      var least = i;
      for (final child in [2 * i + 1, 2 * i + 2]) {
        if (child < _items.length && _items[child].$1 < _items[least].$1) least = child;
      }
      if (least == i) return first;
      _swap(i, i = least);
    }
  }

  void _swap(int a, int b) {
    final t = _items[a];
    _items[a] = _items[b];
    _items[b] = t;
  }
}
