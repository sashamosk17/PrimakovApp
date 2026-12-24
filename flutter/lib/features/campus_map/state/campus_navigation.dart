import 'package:flutter/foundation.dart';

import '../domain/indoor.dart';
import '../domain/routing.dart';

/// Что сейчас на экране карты. Стадия не хранится, а следует из данных: недостижимых сочетаний нет.
enum MapStage { overview, building, indoor, floor, room, routePlanning, routePreview, navigation }

/// Какой конец маршрута человек сейчас выбирает.
enum RouteField { from, via, to }

/// Выбор на карте, этаж и маршрут. О камере, сети и виджетах не знает.
class CampusNavigation extends ChangeNotifier {
  IndoorCatalog _catalog = IndoorCatalog.empty;
  RouteGraph? _graph;

  String? _objectId;
  IndoorBuilding? _building;
  int _level = 0;

  /// Что было открыто в здании, из которого вышли, отдалив карту: приблизят снова — вернётся то же.
  ({String building, int level, IndoorSpace? space})? _visit;

  /// Что было выбрано на территории, пока в здание не вошли приближением.
  String? _objectBefore;
  bool _isFloorChosen = false;
  IndoorSpace? _space;

  IndoorSpace? _from, _via, _to;
  RouteField? _picking;
  bool _avoidStairs = false;
  RouteAnswer? _answer;
  int _step = 0;
  bool _isNavigating = false;

  IndoorCatalog get catalog => _catalog;

  /// Выбранный объект территории.
  String? get objectId => _objectId;

  /// Корпус, открытый внутри; null — видна территория.
  IndoorBuilding? get building => _building;
  int get level => _level;
  IndoorSpace? get space => _space;

  IndoorSpace? get from => _from;
  IndoorSpace? get via => _via;
  IndoorSpace? get to => _to;
  RouteField? get picking => _picking;
  bool get avoidStairs => _avoidStairs;
  FoundRoute? get route => switch (_answer) { final FoundRoute r => r, _ => null };
  RouteProblem? get problem => switch (_answer) { NoRoute(:final problem) => problem, _ => null };
  int get stepIndex => _step;
  RouteStep? get step => route?.steps[_step];
  bool get isRouting => _from != null || _to != null || _via != null || _picking != null;

  /// Маршрут построен по вымышленным планам.
  bool get isDemoRoute => [_from, _via, _to].any((s) => s != null && (_catalog.building(s.building)?.isDemo ?? false));

  MapStage get stage {
    if (route != null) return _isNavigating ? MapStage.navigation : MapStage.routePreview;
    if (isRouting) return MapStage.routePlanning;
    if (_space != null) return MapStage.room;
    if (_building != null) return _isFloorChosen ? MapStage.floor : MapStage.indoor;
    return _objectId != null ? MapStage.building : MapStage.overview;
  }

  /// Планы пришли или обновились. Чего в новых данных нет, то закрывается.
  void updateData({IndoorCatalog? catalog, RouteGraph? graph}) {
    if (graph != null) _graph = graph;
    if (catalog != null && !identical(catalog, _catalog)) {
      _catalog = catalog;
      IndoorSpace? fresh(IndoorSpace? s) => s == null ? null : catalog.space(s.id);
      _space = fresh(_space);
      _from = fresh(_from);
      _via = fresh(_via);
      _to = fresh(_to);
      if (_building case final b?) {
        _building = catalog.building(b.code);
        if (_building case final now? when !now.hasLevel(_level)) _level = now.entryLevel;
      }
    }
    _rebuildRoute(keepStep: true);
    notifyListeners();
  }

  // ——— Выбор ———

  void selectObject(String? id) {
    if (_building != null) _leave();
    _objectId = id;
    notifyListeners();
  }

  void enter(IndoorBuilding building) {
    _open(building, building.entryLevel);
    _space = null;
    _isFloorChosen = false;
    notifyListeners();
  }

  /// К территории; корпус остаётся выбранным.
  void leaveBuilding() {
    _leave();
    notifyListeners();
  }

  /// Этаж, который откроется, если приблизить здание.
  int levelOf(IndoorBuilding building) => switch (_visit) {
        final v? when v.building == building.code && building.hasLevel(v.level) => v.level,
        _ => building.entryLevel,
      };

  /// Здание приблизили настолько, что видно, что внутри.
  void enterByZoom(IndoorBuilding building) {
    if (_building != null || route != null) return;
    final visit = _visit, before = _objectId;
    _open(building, levelOf(building));
    _isFloorChosen = _level != building.entryLevel;
    _space = visit?.building == building.code && _picking == null ? _catalog.space(visit!.space?.id) : null;
    _objectBefore = before;
    notifyListeners();
  }

  /// Карту отдалили: снова видна территория и то, что на ней было выбрано.
  void leaveByZoom() {
    final building = _building;
    if (building == null || route != null) return;
    _visit = (building: building.code, level: _level, space: _space);
    final before = _objectBefore;
    _leave();
    _objectId = before;
    notifyListeners();
  }

  void setLevel(int level) {
    if (_building == null || !_building!.hasLevel(level) || level == _level) return;
    _level = level;
    _isFloorChosen = true;
    // Карточка помещения с другого этажа вводила бы в заблуждение
    if (_space?.level != level) _space = null;
    // На этом этаже может идти другой этап пути
    final here = route?.steps.indexWhere((s) => s.floor == (building: _building!.code, level: level)) ?? -1;
    if (here >= 0) _step = here;
    notifyListeners();
  }

  void selectSpace(IndoorSpace? space) {
    if (space == null) {
      _space = null;
    } else if (_picking case final field?) {
      return setStop(field, space);
    } else if (isRouting) {
      return;
    } else if (_catalog.building(space.building) case final building?) {
      _open(building, space.level);
      _space = space;
    }
    notifyListeners();
  }

  // ——— Маршрут ———

  void pick(RouteField field) {
    _picking = field;
    notifyListeners();
  }

  void setStop(RouteField field, IndoorSpace? space) {
    switch (field) {
      case RouteField.from:
        _from = space;
      case RouteField.via:
        _via = space;
      case RouteField.to:
        _to = space;
    }
    // Одно и то же место с двух концов — человек передумал
    if (space != null && field != RouteField.to && _to?.id == space.id) _to = null;
    if (space != null && field != RouteField.from && _from?.id == space.id) _from = null;
    _picking = _nextField;
    _space = null;
    if (space != null && route == null) {
      if (_catalog.building(space.building) case final b?) _open(b, space.level);
    }
    _rebuildRoute();
    notifyListeners();
  }

  void swap() {
    final from = _from;
    _from = _to;
    _to = from;
    if (_picking != RouteField.via) _picking = _nextField;
    _rebuildRoute();
    notifyListeners();
  }

  void setAvoidStairs(bool value) {
    _avoidStairs = value;
    _rebuildRoute();
    notifyListeners();
  }

  void start() {
    if (route == null) return;
    _isNavigating = true;
    _goTo(0);
  }

  void goToStep(int index) {
    if (route == null || index < 0 || index >= route!.steps.length) return;
    _goTo(index);
  }

  /// Вернуться к обзору этапов.
  void stop() {
    _isNavigating = false;
    notifyListeners();
  }

  void closeRoute() {
    _clearRoute();
    notifyListeners();
  }

  /// Шаг назад. false — возвращаться некуда, экран можно закрыть.
  bool back() {
    if (_picking != null && _from != null && _to != null) {
      _picking = null;
      notifyListeners();
      return true;
    }
    switch (stage) {
      case MapStage.navigation:
        _isNavigating = false;
      case MapStage.routePreview:
        _clearRoute();
      case MapStage.routePlanning:
        _clearRoute();
      case MapStage.room:
        _space = null;
      case MapStage.indoor || MapStage.floor:
        _leave();
      case MapStage.building:
        _objectId = null;
      case MapStage.overview:
        return false;
    }
    notifyListeners();
    return true;
  }

  // ——— Внутреннее ———

  /// Второй конец пути спрашивается сразу: одного мало.
  RouteField? get _nextField => _to == null && _from != null ? RouteField.to : (_from == null && _to != null ? RouteField.from : null);

  void _open(IndoorBuilding building, int level) {
    if (_building?.code != building.code) _objectBefore = building.objectId;
    _visit = null;
    _building = building;
    _objectId = building.objectId;
    _level = level;
  }

  void _leave() {
    _building = null;
    _objectBefore = null;
    _space = null;
    _isFloorChosen = false;
  }

  void _clearRoute() {
    _from = _via = _to = null;
    _picking = null;
    _answer = null;
    _isNavigating = false;
    _step = 0;
  }

  void _rebuildRoute({bool keepStep = false}) {
    final graph = _graph, from = _from, to = _to;
    if (graph == null || from == null || to == null) {
      _answer = null;
      _isNavigating = false;
      _step = 0;
      return;
    }
    final stops = [from.id, if (_via != null) _via!.id, to.id];
    _answer = findRoute(
      graph,
      stops,
      RouteOptions(
        avoidStairs: _avoidStairs,
        closed: {for (final s in _catalog.spaces) if (s.isClosed) s.id},
        dead: {for (final s in _catalog.spaces) if (!s.type.isPassage) s.id},
      ),
    );
    final found = route;
    if (found == null) {
      _isNavigating = false;
      _step = 0;
      return;
    }
    if (keepStep && _step < found.steps.length) return;
    _isNavigating = false;
    _show(0);
  }

  void _goTo(int index) {
    _show(index);
    notifyListeners();
  }

  void _show(int index) {
    _step = index;
    _space = null;
    final floor = route!.steps[index].floor;
    final building = _catalog.building(floor?.building);
    if (building != null) return _open(building, floor!.level);
    _leave();
    _objectId = null;
  }
}
