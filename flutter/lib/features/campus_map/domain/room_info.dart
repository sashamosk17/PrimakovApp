import '../../../models/api_models.dart' show Room;
import 'campus_map.dart';
import 'indoor.dart';

/// Кабинет для человека, откуда бы он ни взялся: из справочника, с плана или из урока.
class RoomInfo {
  const RoomInfo({this.roomId, this.number, this.name, this.type, required this.building, required this.level, this.capacity, this.description, this.isDemo = false, this.space});

  factory RoomInfo.ofSpace(IndoorSpace s, IndoorCatalog catalog) => RoomInfo(
        roomId: s.roomId,
        number: s.number,
        name: s.name,
        type: s.type,
        building: s.building,
        level: s.level,
        capacity: s.capacity,
        isDemo: catalog.building(s.building)?.isDemo ?? false,
        space: s,
      );

  factory RoomInfo.ofRoom(Room r, IndoorCatalog catalog) {
    final space = catalog.spaceOfRoom(r.id), name = r.name?.trim();
    return RoomInfo(
      roomId: r.id,
      number: r.number,
      name: name == null || name.isEmpty ? space?.name : LocalizedText({'ru': name, if (r.nameEn != null) 'en': r.nameEn!}),
      type: space?.type ?? SpaceType.values.asNameMap()[r.type],
      building: r.building,
      level: r.floor,
      capacity: r.capacity ?? space?.capacity,
      description: r.description,
      isDemo: r.isDemo,
      space: space,
    );
  }

  /// Тот же кабинет, когда планы загрузились позже справочника.
  RoomInfo placedOn(IndoorCatalog catalog) {
    final found = space == null ? catalog.spaceOfRoom(roomId ?? '') : null;
    if (found == null) return this;
    return RoomInfo(
      roomId: roomId,
      number: number,
      name: name ?? found.name,
      type: type ?? found.type,
      building: building,
      level: level,
      capacity: capacity ?? found.capacity,
      description: description,
      isDemo: isDemo,
      space: found,
    );
  }

  /// Запись справочника: по ней находится расписание.
  final String? roomId;
  final String? number;
  final LocalizedText? name;
  final SpaceType? type;
  final String building;
  final int level;
  final int? capacity;
  final String? description;
  final bool isDemo;

  /// Место на плане; null — на планах кабинета нет.
  final IndoorSpace? space;

  /// Одинаков у кабинета с плана и из справочника.
  Object get id => roomId ?? space!.id;
  bool get isClosed => space?.isClosed ?? false;
}
