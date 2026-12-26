import 'campus_map.dart';
import 'indoor.dart';
import 'routing.dart';

/// Конец маршрута: помещение, вход или здание целиком (подойдёт любой его вход).
sealed class MapPoint {
  const MapPoint();

  RouteStop get stop;
  String? get building;

  @override
  bool operator ==(Object other) => other is MapPoint && other.stop == stop;

  @override
  int get hashCode => stop.hashCode;
}

class SpacePoint extends MapPoint {
  const SpacePoint(this.space);
  final IndoorSpace space;

  @override
  RouteStop get stop => space.id;
  @override
  String get building => space.building;
}

class PlacePoint extends MapPoint {
  const PlacePoint(this.place);
  final MapPlace place;

  @override
  RouteStop get stop => stopOfNode(place.id);
  @override
  String? get building => place.building;
}

class BuildingPoint extends MapPoint {
  const BuildingPoint(this.value);
  final IndoorBuilding value;

  @override
  RouteStop get stop => stopOfBuilding(value.code);
  @override
  String get building => value.code;
}

/// Куда вести к объекту территории. Часть корпуса, у которой есть одноимённое помещение («Столовая», «Сцена»), — это
/// само помещение; остальное — здание. null — плана нет, и проложить путь нельзя.
MapPoint? pointOfObject(IndoorCatalog catalog, CampusMap map, String? id) {
  final object = id == null ? null : map.objectById(id);
  if (object == null) return null;
  final building = catalog.buildingOfObject(object.id) ?? catalog.buildingOfObject(object.parentId);
  if (building == null) return null;
  if (object.parentId != null) {
    final names = {object.name.of('ru'), object.short.of('ru')};
    for (final s in catalog.spaces) {
      if (s.building == building.code && s.level == building.entryLevel && names.contains(s.name?.of('ru'))) return SpacePoint(s);
    }
  }
  return BuildingPoint(building);
}
