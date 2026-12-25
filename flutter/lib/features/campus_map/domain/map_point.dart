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
