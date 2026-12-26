import 'dart:ui';

import 'campus_map.dart';
import 'geometry.dart';

/// Планы этажей. Формат и правила — docs/campus_indoor.md; какие есть корпуса и этажи, знают только данные.

enum SpaceType {
  classroom,
  lab,
  hall,
  library,
  canteen,
  sport,
  office,
  medical,
  wc,
  common,
  corridor,
  stairs,
  lift,
  entrance,
  service;

  /// Незнакомый тип из более новой версии данных — просто служебное место.
  static SpaceType parse(Object? name) => values.asNameMap()[name] ?? service;

  /// Через такие места ходят, остальные — только начало или конец пути.
  bool get isPassage => switch (this) { corridor || common || stairs || lift || entrance => true, _ => false };

  /// Коридор и закрытую часть не выбирают: сказать о них нечего.
  bool get isSelectable => this != corridor && this != service;
}

enum BlockColor {
  yellow,
  red,
  blue,
  green,
  violet,
  teal;

  static BlockColor? parse(Object? name) => values.asNameMap()[name];
}

/// Помещение на всём кампусе: номер и ключ повторяются в разных корпусах, пара — нет.
typedef SpaceId = ({String building, String key});

/// Запись указателя: по ней ищут и открывают помещение, геометрии в ней нет.
class IndoorSpace {
  const IndoorSpace({
    required this.building,
    required this.level,
    required this.key,
    required this.type,
    this.number,
    this.name,
    this.block,
    this.keywords = const [],
    this.capacity,
    this.isClosed = false,
    this.roomId,
  });

  factory IndoorSpace.fromJson(Map<String, dynamic> json) => IndoorSpace(
        building: json['building'] as String,
        level: json['level'] as int,
        key: json['key'] as String,
        type: SpaceType.parse(json['type']),
        number: json['number'] as String?,
        name: json['name'] == null ? null : LocalizedText.fromJson(json['name']),
        block: json['block'] as String?,
        keywords: (json['keywords'] as List?)?.cast<String>() ?? const [],
        capacity: json['capacity'] as int?,
        isClosed: json['closed'] == true,
        roomId: json['roomId'] as String?,
      );

  final String building;
  final int level;
  final String key;
  final SpaceType type;
  final String? number;
  final LocalizedText? name;
  final String? block;
  final List<String> keywords;
  final int? capacity;
  final bool isClosed;

  /// Запись справочника кабинетов: по ней помещение находит расписание.
  final String? roomId;

  SpaceId get id => (building: building, key: key);
}

class IndoorBlock {
  const IndoorBlock(this.code, this.name, this.color);

  factory IndoorBlock.fromJson(Map<String, dynamic> json) =>
      IndoorBlock(json['code'] as String, LocalizedText.fromJson(json['name']), BlockColor.parse(json['color']));

  final String code;
  final LocalizedText name;
  final BlockColor? color;
}

class IndoorFloor {
  const IndoorFloor(this.level, this.name);

  factory IndoorFloor.fromJson(Map<String, dynamic> json) => IndoorFloor(json['level'] as int, LocalizedText.fromJson(json['name']));

  final int level;

  /// Короткая подпись для переключателя: «1», «Ц».
  final LocalizedText name;
}

class IndoorBuilding {
  IndoorBuilding({required this.code, required this.objectId, required this.name, required this.versionId, required this.isDemo, required this.blocks, required List<IndoorFloor> floors})
      : floors = [...floors]..sort((a, b) => a.level.compareTo(b.level));

  factory IndoorBuilding.fromJson(Map<String, dynamic> json) => IndoorBuilding(
        code: json['code'] as String,
        objectId: json['objectId'] as String,
        name: LocalizedText.fromJson(json['name']),
        versionId: json['versionId'] as String,
        isDemo: json['isDemo'] == true,
        blocks: _list(json['blocks'], IndoorBlock.fromJson),
        floors: _list(json['floors'], IndoorFloor.fromJson),
      );

  final String code;

  /// Объект на карте территории.
  final String objectId;
  final LocalizedText name;
  final String versionId;

  /// Помещения вымышлены: об этом говорится везде, где виден план.
  final bool isDemo;
  final List<IndoorBlock> blocks;

  /// Снизу вверх.
  final List<IndoorFloor> floors;

  bool hasLevel(int level) => floors.any((f) => f.level == level);

  /// Первый наземный этаж, а если его нет — ближайший к земле.
  int get entryLevel => hasLevel(1) ? 1 : floors.reduce((a, b) => (a.level - 1).abs() <= (b.level - 1).abs() ? a : b).level;

  IndoorBlock? blockOf(String? code) => code == null ? null : blocks.where((b) => b.code == code).firstOrNull;
}

enum PlaceKind {
  mainEntrance,
  entrance,
  gate;

  static PlaceKind parse(Object? name) => switch (name) { 'main_entrance' => mainEntrance, 'gate' => gate, _ => entrance };
}

/// Вход или калитка: отсюда начинают и сюда приходят.
class MapPlace {
  const MapPlace({required this.id, required this.at, required this.kind, required this.name, this.building, this.isDemo = false});

  factory MapPlace.fromJson(Map<String, dynamic> json) => MapPlace(
        id: json['id'] as String,
        at: Offset(_number((json['at'] as List)[0]), _number((json['at'] as List)[1])),
        kind: PlaceKind.parse(json['kind']),
        name: LocalizedText.fromJson(json['name']),
        building: json['building'] as String?,
        isDemo: json['isDemo'] == true,
      );

  /// Узел схемы проходов.
  final String id;
  final Offset at;
  final PlaceKind kind;
  final LocalizedText name;

  /// Корпус, в который ведёт вход; null — на территорию.
  final String? building;
  final bool isDemo;
}

/// Какие корпуса открыты внутри и что в них есть.
class IndoorCatalog {
  IndoorCatalog({required List<IndoorBuilding> buildings, required this.spaces, this.places = const []}) : buildings = [for (final b in buildings) if (b.floors.isNotEmpty) b];

  factory IndoorCatalog.fromJson(Map<String, dynamic> json) =>
      IndoorCatalog(buildings: _list(json['buildings'], IndoorBuilding.fromJson), spaces: _list(json['spaces'], IndoorSpace.fromJson), places: _list(json['places'], MapPlace.fromJson));

  static final IndoorCatalog empty = IndoorCatalog(buildings: const [], spaces: const []);

  final List<IndoorBuilding> buildings;
  final List<IndoorSpace> spaces;

  /// Входы и калитки.
  final List<MapPlace> places;
  MapPlace? get mainEntrance => places.where((p) => p.kind == PlaceKind.mainEntrance).firstOrNull;
  MapPlace? place(String? id) => places.where((p) => p.id == id).firstOrNull;

  late final Map<String, IndoorBuilding> _byCode = {for (final b in buildings) b.code: b};
  late final Map<SpaceId, IndoorSpace> _byId = {for (final s in spaces) if (_byCode[s.building]?.hasLevel(s.level) ?? false) s.id: s};
  late final Map<String, IndoorSpace> _byRoom = {for (final s in _byId.values) if (s.roomId != null) s.roomId!: s};

  IndoorBuilding? building(String? code) => _byCode[code];
  IndoorBuilding? buildingOfObject(String? objectId) => buildings.where((b) => b.objectId == objectId).firstOrNull;
  IndoorSpace? space(SpaceId? id) => _byId[id];
  IndoorSpace? spaceOfRoom(String roomId) => _byRoom[roomId];
}

/// Помещение на плане.
class FloorSpace {
  FloorSpace({required this.key, required this.type, required this.polygon, this.holes = const [], this.number, this.name, this.block, this.doors = const [], this.isClosed = false});

  factory FloorSpace.fromJson(Map<String, dynamic> json) => FloorSpace(
        key: json['key'] as String,
        type: SpaceType.parse(json['type']),
        polygon: _points(json['polygon']),
        holes: _polygons(json['holes']),
        number: json['number'] as String?,
        name: json['name'] == null ? null : LocalizedText.fromJson(json['name']),
        block: json['block'] as String?,
        doors: [
          for (final d in (json['doors'] as List?)?.cast<List<dynamic>>() ?? const <List<dynamic>>[])
            (Offset(_number(d[0]), _number(d[1])), Offset(_number(d[2]), _number(d[3]))),
        ],
        isClosed: json['closed'] == true,
      );

  final String key;
  final SpaceType type;
  final List<Offset> polygon;
  final List<List<Offset>> holes;
  final String? number;
  final LocalizedText? name;
  final String? block;

  /// Проёмы в стенах.
  final List<(Offset, Offset)> doors;
  final bool isClosed;

  /// Место подписи; у помещения с двором или другим помещением внутри — самое просторное место вокруг него.
  late final Offset center = holes.isEmpty ? polygonCenter(polygon) : roomiestPoint(polygon, holes);
  late final Rect bounds = boundsOf(polygon);

  bool contains(Offset p) => bounds.contains(p) && containsPoint(polygon, p) && !holes.any((h) => containsPoint(h, p));
}

/// Геометрия одного этажа в метрах территории.
class FloorPlan {
  FloorPlan({required this.building, required this.level, required this.outline, required this.holes, required this.spaces});

  factory FloorPlan.fromJson(Map<String, dynamic> json) => FloorPlan(
        building: json['building'] as String,
        level: json['level'] as int,
        outline: _polygons(json['outline']),
        holes: _polygons(json['holes']),
        spaces: _list(json['spaces'], FloorSpace.fromJson),
      );

  final String building;
  final int level;

  /// Один контур или несколько отдельных блоков.
  final List<List<Offset>> outline;

  /// Внутренние дворы и проёмы.
  final List<List<Offset>> holes;
  final List<FloorSpace> spaces;

  late final Map<String, FloorSpace> _byKey = {for (final s in spaces) s.key: s};

  FloorSpace? space(String? key) => _byKey[key];

  /// Помещение под точкой; маленькое внутри большого — раньше большого.
  FloorSpace? spaceAt(Offset p) {
    FloorSpace? best;
    for (final s in spaces) {
      if (s.contains(p) && (best == null || signedArea(s.polygon).abs() < signedArea(best.polygon).abs())) best = s;
    }
    return best;
  }
}

double _number(Object? value) => (value! as num).toDouble();
List<Offset> _points(Object? value) => [for (final p in value! as List) Offset(_number((p as List)[0]), _number(p[1]))];
List<List<Offset>> _polygons(Object? value) => [for (final p in value as List? ?? const []) _points(p)];
List<T> _list<T>(Object? value, T Function(Map<String, dynamic>) parse) => [for (final item in value as List? ?? const []) parse(item as Map<String, dynamic>)];
