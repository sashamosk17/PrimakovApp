import 'dart:math' as math;
import 'dart:ui';

import 'geometry.dart';

/// Данные территории. Координаты — метры: X на восток, Y на юг, ноль рядом с центром кампуса.
/// Модель не знает ни об экране, ни о способе отрисовки.
class LocalizedText {
  const LocalizedText(this._values);

  factory LocalizedText.fromJson(Object? json) => LocalizedText((json! as Map).cast<String, String>());

  final Map<String, String> _values;

  String of(String languageCode) => _values[languageCode] ?? _values['ru']!;
  Iterable<String> get all => _values.values;
}

enum CampusCategory { study, common, food, sport, living, campus }

enum FacadeMaterial { brick, clinker, arched, colonnade, round, glass, seats, frame, pavilion, house }

enum RoofKind { flat, panels, lattice, folded, seats, canopy }

/// Что стоит на крыше: вентиляция, надстройка, стеклянный фонарь, люк, купол.
enum RoofItemKind { unit, hall, glass, disc, lantern, dome }

/// Цвет оконных рам жилых корпусов — по нему их различают на территории.
enum FrameAccent { yellow, red, blue, green }

/// Покрытия земли. Порядок отрисовки задаётся порядком в данных, а не здесь.
enum SurfaceKind {
  wild,
  grove,
  soil,
  dirt,
  track,
  lane,
  kerb,
  road,
  asphalt,
  patch,
  concrete,
  sidewalk,
  site,
  lawn,
  bed,
  plaza,
  run,
  rubber,
  play,
  sand,
  blue,
  court,
}

enum MarkingKind { dash, line, zebra, joint }

enum TreeKind { broadleaf, conifer, shrub, birch }

/// Насколько уверенно число мест читается на снимках.
enum SurveyConfidence { high, medium, low }

class RoofItem {
  const RoofItem(this.kind, this.points, this.height);

  factory RoofItem.fromJson(Map<String, dynamic> json) =>
      RoofItem(RoofItemKind.values.byName(json['kind'] as String), _points(json['points']), _number(json['height']));

  final RoofItemKind kind;
  final List<Offset> points;

  /// Высота над крышей.
  final double height;
}

/// Один объём здания: контур, вытянутый на высоту.
class BuildingPart {
  const BuildingPart({
    required this.points,
    required this.height,
    required this.floors,
    required this.material,
    required this.roof,
    this.items = const [],
    this.crown = 0,
    this.accent,
  });

  factory BuildingPart.fromJson(Map<String, dynamic> json) => BuildingPart(
        points: _points(json['points']),
        height: _number(json['height']),
        floors: json['floors'] as int,
        material: FacadeMaterial.values.byName(json['material'] as String),
        roof: RoofKind.values.byName(json['roof'] as String),
        items: _list(json['items'] ?? const [], RoofItem.fromJson),
        crown: _number(json['crown'] ?? 0),
        accent: json['accent'] == null ? null : FrameAccent.values.byName(json['accent'] as String),
      );

  final List<Offset> points;
  final double height;

  /// Число рядов окон на рисунке, а не официальная этажность.
  final int floors;
  final FacadeMaterial material;
  final RoofKind roof;
  final List<RoofItem> items;

  /// Доля высоты сверху, занятая сплошным остеклением.
  final double crown;
  final FrameAccent? accent;
}

class StadiumGeometry {
  const StadiumGeometry({
    required this.center,
    required this.angle,
    required this.straight,
    required this.radius,
    required this.lanes,
    required this.field,
    required this.fieldOffset,
    required this.court,
    required this.pad,
  });

  factory StadiumGeometry.fromJson(Map<String, dynamic> json) => StadiumGeometry(
        center: _point(json['center']),
        angle: _number(json['angle']),
        straight: _number(json['straight']),
        radius: _number(json['radius']),
        lanes: _number(json['lanes']),
        field: Size(_number((json['field'] as List)[0]), _number((json['field'] as List)[1])),
        fieldOffset: _number(json['fieldOffset']),
        court: _points(json['court']),
        pad: _points(json['pad']),
      );

  final Offset center;

  /// Поворот продольной оси, градусы.
  final double angle;
  final double straight;
  final double radius;
  final double lanes;
  final Size field;

  /// Сдвиг поля вдоль оси: оно не в центре дорожки, на свободном торце — баскетбольная площадка.
  final double fieldOffset;
  final List<Offset> court;
  final List<Offset> pad;

  /// Точка в осях стадиона: вдоль и поперёк от центра.
  Offset at(double along, double across) {
    final a = angle * math.pi / 180;
    return center + Offset(math.cos(a), math.sin(a)) * along + Offset(-math.sin(a), math.cos(a)) * across;
  }

  List<Offset> get fieldCorners => [
        at(fieldOffset - field.width / 2, -field.height / 2),
        at(fieldOffset + field.width / 2, -field.height / 2),
        at(fieldOffset + field.width / 2, field.height / 2),
        at(fieldOffset - field.width / 2, field.height / 2),
      ];
}

class CampusObject {
  const CampusObject({
    required this.id,
    required this.category,
    required this.name,
    required this.short,
    required this.priority,
    required this.parts,
    required this.features,
    this.keywords = const [],
    this.about,
    this.parentId,
    this.complex,
    this.stadium,
  });

  factory CampusObject.fromJson(Map<String, dynamic> json) => CampusObject(
        id: json['id'] as String,
        category: CampusCategory.values.byName(json['category'] as String),
        name: LocalizedText.fromJson(json['name']),
        short: LocalizedText.fromJson(json['short']),
        priority: json['priority'] as int,
        parts: _list(json['parts'], BuildingPart.fromJson),
        features: [for (final f in json['features'] as List? ?? const []) LocalizedText.fromJson(f)],
        keywords: (json['keywords'] as List?)?.cast<String>() ?? const [],
        about: json['about'] == null ? null : LocalizedText.fromJson(json['about']),
        parentId: json['parent'] as String?,
        complex: json['complex'] as String?,
        stadium: json['stadium'] == null ? null : StadiumGeometry.fromJson(json['stadium'] as Map<String, dynamic>),
      );

  final String id;
  final CampusCategory category;
  final LocalizedText name;
  final LocalizedText short;

  /// 1 — виден всегда, больше — подпись уступает место более важным.
  final int priority;
  final List<BuildingPart> parts;
  final List<LocalizedText> features;

  /// Синонимы и сокращения для поиска, на экране не показываются.
  final List<String> keywords;
  final LocalizedText? about;

  /// Блок внутри корпуса.
  final String? parentId;

  /// Комплекс, частью которого архитектурно является корпус. Внутреннего прохода это не обещает.
  final String? complex;
  final StadiumGeometry? stadium;
}

/// Участок земли: контур или, если задана ширина, лента вдоль линии.
class Surface {
  const Surface(this.kind, this.points, {required this.isSmooth, this.width});

  factory Surface.fromJson(Map<String, dynamic> json) => Surface(
        SurfaceKind.values.byName(json['kind'] as String),
        _points(json['points']),
        isSmooth: json['smooth'] as bool,
        width: json['width'] == null ? null : _number(json['width']),
      );

  final SurfaceKind kind;
  final List<Offset> points;
  final bool isSmooth;
  final double? width;

  List<Offset> get outline {
    final w = width;
    if (w != null) return ribbon(isSmooth ? smooth(points) : points, w);
    return isSmooth ? smooth(points, closed: true) : points;
  }
}

class RoadMarking {
  const RoadMarking(this.kind, this.points, this.width);

  factory RoadMarking.fromJson(Map<String, dynamic> json) =>
      RoadMarking(MarkingKind.values.byName(json['kind'] as String), _points(json['points']), _number(json['width']));

  final MarkingKind kind;
  final List<Offset> points;
  final double width;
}

/// Ряд мест вдоль бордюра.
class ParkingRow {
  const ParkingRow({required this.line, required this.count, required this.depth, required this.angle});

  factory ParkingRow.fromJson(Map<String, dynamic> json) =>
      ParkingRow(line: _points(json['line']), count: json['count'] as int, depth: _number(json['depth']), angle: _number(json['angle']));

  final List<Offset> line;
  final int count;

  /// Глубина ряда поперёк бордюра.
  final double depth;

  /// Угол линий разметки к направлению бордюра, градусы; плюс — вправо по ходу.
  final double angle;

  List<(Offset, Offset)> get stallLines {
    final a = angle * math.pi / 180;
    final length = depth / math.max(.5, math.sin(a).abs());
    return [
      for (final (p, direction) in alongPolyline(line, count))
        (p, p + Offset(direction.dx * math.cos(a) - direction.dy * math.sin(a), direction.dx * math.sin(a) + direction.dy * math.cos(a)) * length),
    ];
  }
}

class ParkingLot {
  const ParkingLot({required this.id, required this.name, required this.isMarked, required this.confidence, required this.capacity, required this.rows});

  factory ParkingLot.fromJson(Map<String, dynamic> json) => ParkingLot(
        id: json['id'] as String,
        name: LocalizedText.fromJson(json['name']),
        isMarked: json['marked'] as bool,
        confidence: SurveyConfidence.values.byName(json['confidence'] as String),
        capacity: ((json['capacity'] as List)[0] as int, (json['capacity'] as List)[1] as int),
        rows: _list(json['rows'], ParkingRow.fromJson),
      );

  final String id;
  final LocalizedText name;

  /// На снимках видна разметка мест.
  final bool isMarked;
  final SurveyConfidence confidence;

  /// Оценка вместимости: от и до.
  final (int, int) capacity;
  final List<ParkingRow> rows;
}

class Tree {
  const Tree(this.position, this.radius, this.kind);

  factory Tree.fromJson(List<dynamic> json) =>
      Tree(Offset(_number(json[0]), _number(json[1])), _number(json[2]), TreeKind.values[json[3] as int]);

  final Offset position;
  final double radius;
  final TreeKind kind;
}

class CampusMap {
  CampusMap({
    required this.bounds,
    required this.campus,
    required this.surfaces,
    required this.markings,
    required this.parking,
    required this.fences,
    required this.trees,
    required this.context,
    required this.objects,
  }) : _byId = {for (final o in objects) o.id: o};

  factory CampusMap.fromJson(Map<String, dynamic> json) => CampusMap(
        bounds: _rect(json['bounds']),
        campus: _rect(json['campus']),
        surfaces: _list(json['surfaces'], Surface.fromJson),
        markings: _list(json['markings'], RoadMarking.fromJson),
        parking: _list(json['parking'], ParkingLot.fromJson),
        fences: [for (final f in json['fences'] as List) _points(f)],
        trees: [for (final t in json['trees'] as List) Tree.fromJson(t as List)],
        context: _list(json['context'], BuildingPart.fromJson),
        objects: _list(json['objects'], CampusObject.fromJson),
      );

  /// Всё, что нарисовано, и область общего вида.
  final Rect bounds;
  final Rect campus;

  /// Покрытия от нижних к верхним.
  final List<Surface> surfaces;
  final List<RoadMarking> markings;
  final List<ParkingLot> parking;
  final List<List<Offset>> fences;
  final List<Tree> trees;

  /// Соседние постройки: видны, но не выбираются.
  final List<BuildingPart> context;
  final List<CampusObject> objects;
  final Map<String, CampusObject> _byId;

  CampusObject? objectById(String id) => _byId[id];

  /// Сам объект или его блок.
  bool isWithin(String? id, String? wholeId) => id != null && wholeId != null && (id == wholeId || _byId[id]?.parentId == wholeId);

  /// Остальные корпуса того же комплекса.
  List<CampusObject> neighboursOf(CampusObject object) => [for (final o in objects) if (object.complex != null && o.complex == object.complex && o.id != object.id) o];

  List<CampusObject> childrenOf(String id) => [for (final o in objects) if (o.parentId == id) o];

  /// Объёмы объекта вместе со вложенными блоками.
  List<BuildingPart> partsOf(String id) => [
        ...?_byId[id]?.parts,
        for (final child in childrenOf(id)) ...child.parts,
      ];
}

double _number(Object? value) => (value! as num).toDouble();
Offset _point(Object? value) => Offset(_number((value! as List)[0]), _number((value as List)[1]));
List<Offset> _points(Object? value) => [for (final p in value! as List) _point(p)];
Rect _rect(Object? value) {
  final v = value! as List;
  return Rect.fromLTRB(_number(v[0]), _number(v[1]), _number(v[2]), _number(v[3]));
}

List<T> _list<T>(Object? value, T Function(Map<String, dynamic>) parse) =>
    [for (final item in value! as List) parse(item as Map<String, dynamic>)];
