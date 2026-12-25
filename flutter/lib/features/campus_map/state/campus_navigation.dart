import 'package:flutter/foundation.dart';

import '../domain/indoor.dart';
import '../domain/map_point.dart';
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

  MapPlace? _place;

  MapPoint? _from, _via, _to;
  RouteField? _picking;
  bool _avoidStairs = false;
  RouteAnswer? _answer;
  int _step = 0;

  /// Виден весь путь на территории, а не один этап.
  bool _isWhole = false;
  bool _isNavigating = false;

  IndoorCatalog get catalog => _catalog;

  /// Выбранный объект территории.
  String? get objectId => _objectId;

  /// Корпус, открытый внутри; null — видна территория.
  IndoorBuilding? get building => _building;
  int get level => _level;
  IndoorSpace? get space => _space;

  /// Выбранный вход.
  MapPlace? get place => _place;

  MapPoint? get from => _from;
  MapPoint? get via => _via;
  MapPoint? get to => _to;
  RouteField? get picking => _picking;
  bool get avoidStairs => _avoidStairs;
  FoundRoute? get route => switch (_answer) { final FoundRoute r => r, _ => null };
  RouteProblem? get problem => switch (_answer) { NoRoute(:final problem) => problem, _ => null };
  int get stepIndex => _step;
  bool get isWholeRoute => _isWhole && route != null;
  RouteStep? get step => route?.steps[_step];
  bool get isRouting => _from != null || _to != null || _via != null || _picking != null;

  /// Маршрут построен по вымышленным планам.
  bool get isDemoRoute => [_from, _via, _to].any((p) => switch (p) { PlacePoint(:final place) => place.isDemo, null => false, _ => _catalog.building(p.building)?.isDemo ?? false });

  MapStage get stage {
    if (route != null) return _isNavigating ? MapStage.navigation : MapStage.routePreview;
    if (isRouting) return MapStage.routePlanning;
    if (_space != null) return MapStage.room;
    if (_building != null) return _isFloorChosen ? MapStage.floor : MapStage.indoor;
    return _objectId != null || _place != null ? MapStage.building : MapStage.overview;
  }

  /// Планы пришли или обновились. Чего в новых данных нет, то закрывается.
  void updateData({IndoorCatalog? catalog, RouteGraph? graph}) {
    if (graph != null) _graph = graph;
    if (catalog != null && !identical(catalog, _catalog)) {
      _catalog = catalog;
      IndoorSpace? fresh(IndoorSpace? s) => s == null ? null : catalog.space(s.id);
      _space = fresh(_space);
      MapPoint? still(MapPoint? p) => switch (p) {
            SpacePoint(:final space) => _point(fresh(space), SpacePoint.new),
            PlacePoint(:final place) => _point(catalog.place(place.id), PlacePoint.new),
            BuildingPoint(:final value) => _point(catalog.building(value.code), BuildingPoint.new),
            null => null,
          };
      _place = catalog.place(_place?.id);
      _from = still(_from);
      _via = still(_via);
      _to = still(_to);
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
    _place = null;
    notifyListeners();
  }

  void selectPlace(MapPlace place) {
    if (_picking case final field?) return setStop(field, PlacePoint(place));
    if (isRouting) return;
    selectObject(null);
    _place = place;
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
    if (_building != null || (route != null && _picking == null)) return;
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
    if (building == null || (route != null && _picking == null)) return;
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
    if (here >= 0 && route!.steps[_step].floor != (building: _building!.code, level: level)) _step = here;
    notifyListeners();
  }

  void selectSpace(IndoorSpace? space) {
    if (space == null) {
      _space = null;
    } else if (_picking case final field?) {
      return setStop(field, SpacePoint(space));
    } else if (isRouting) {
      return;
    } else if (_catalog.building(space.building) case final building?) {
      _open(building, space.level);
      _space = space;
    }
    notifyListeners();
  }

  // ——— Маршрут ———

  /// Новый маршрут. Известен только один конец: другой спрашивается сразу; не известно ничего — начинаем от главного входа.
  void plan({MapPoint? from, MapPoint? to}) {
    _clearRoute();
    _to = to;
    final entrance = _catalog.mainEntrance;
    _from = from ?? (to == null && entrance != null ? PlacePoint(entrance) : null);
    _picking = _nextField ?? RouteField.from;
    _place = null;
    _space = null;
    notifyListeners();
  }

  void pick(RouteField field) {
    _picking = field;
    notifyListeners();
  }

  void setStop(RouteField field, MapPoint? point) {
    switch (field) {
      case RouteField.from:
        _from = point;
      case RouteField.via:
        _via = point;
      case RouteField.to:
        _to = point;
    }
    // Одно и то же место с двух концов — человек передумал
    if (point != null && field != RouteField.to && _to == point) _to = null;
    if (point != null && field != RouteField.from && _from == point) _from = null;
    _picking = _nextField;
    _space = null;
    _place = null;
    _rebuildRoute();
    if (point != null && route == null) {
      switch (point) {
        case SpacePoint(:final space):
          if (_catalog.building(space.building) case final b?) _open(b, space.level);
        case PlacePoint():
          _leave();
          _objectId = null;
        case BuildingPoint(:final value):
          _leave();
          _objectId = value.objectId;
      }
    }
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

  /// Весь путь на территории: здания закрыты, видно, куда вообще идти.
  void showWholeRoute() {
    if (route == null) return;
    _isNavigating = false;
    _showWhole();
    notifyListeners();
  }

  /// Дошли: маршрут закрывается, остаётся место, куда шли.
  void finish() {
    final to = _to;
    _clearRoute();
    switch (to) {
      case SpacePoint(:final space):
        selectSpace(space);
      case PlacePoint(:final place):
        selectPlace(place);
      case BuildingPoint(:final value):
        selectObject(value.objectId);
      case null:
        notifyListeners();
    }
  }

  /// Вернуться к обзору этапов.
  void stop() {
    _stop();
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
      // Пока выбирали другое место, на карте открывали что угодно
      if (route != null) _isWhole ? _showWhole() : _show(_step);
      notifyListeners();
      return true;
    }
    switch (stage) {
      case MapStage.navigation:
        _stop();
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
        _place = null;
      case MapStage.overview:
        return false;
    }
    notifyListeners();
    return true;
  }

  // ——— Внутреннее ———

  static MapPoint? _point<T extends Object>(T? value, MapPoint Function(T) wrap) => value == null ? null : wrap(value);

  /// Путь выходит на территорию, и там есть что показать целиком.
  bool get hasWholeRoute => route != null && route!.steps.length > 1 && route!.steps.any((s) => s.floor == null);

  void _stop() {
    _isNavigating = false;
    if (hasWholeRoute) _showWhole();
  }

  void _showWhole() {
    _isWhole = true;
    _step = 0;
    _leave();
    _objectId = null;
    _place = null;
  }

  /// Второй конец пути спрашивается сразу: одного мало.
  RouteField? get _nextField => _to == null && _from != null ? RouteField.to : (_from == null && _to != null ? RouteField.from : null);

  void _open(IndoorBuilding building, int level) {
    if (_building?.code != building.code) _objectBefore = building.objectId;
    _visit = null;
    _place = null;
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
    _isNavigating = _isWhole = false;
    _step = 0;
  }

  void _rebuildRoute({bool keepStep = false}) {
    final graph = _graph, from = _from, to = _to;
    if (graph == null || from == null || to == null) {
      _answer = null;
      _isNavigating = _isWhole = false;
      _step = 0;
      return;
    }
    final hadRoute = route != null;
    final stops = [from.stop, if (_via != null) _via!.stop, to.stop];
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
      _isNavigating = _isWhole = false;
      _step = 0;
      return;
    }
    if (keepStep && hadRoute && _step < found.steps.length) return;
    _isNavigating = false;
    hasWholeRoute ? _showWhole() : _show(0);
  }

  void _goTo(int index) {
    _show(index);
    notifyListeners();
  }

  void _show(int index) {
    _step = index;
    _isWhole = false;
    _space = null;
    _place = null;
    final floor = route!.steps[index].floor;
    final building = _catalog.building(floor?.building);
    if (building != null) return _open(building, floor!.level);
    _leave();
    _objectId = null;
  }
}
