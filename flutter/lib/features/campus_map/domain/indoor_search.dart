import 'campus_map.dart';
import 'campus_search.dart';
import 'indoor.dart';
import 'room_info.dart';

class SpaceSearchHit {
  const SpaceSearchHit(this.space, this.score);

  final IndoorSpace space;
  final double score;
}

const Map<SpaceType, List<String>> _typeWords = {
  SpaceType.classroom: ['кабинет', 'аудитория', 'класс', 'classroom', 'room'],
  SpaceType.lab: ['лаборатория', 'кабинет', 'аудитория', 'lab', 'laboratory', 'room'],
  SpaceType.hall: ['зал', 'hall'],
  SpaceType.library: ['библиотека', 'library'],
  SpaceType.canteen: ['столовая', 'кафе', 'буфет', 'canteen', 'cafe'],
  SpaceType.sport: ['спортзал', 'спорт', 'зал', 'gym', 'sport'],
  SpaceType.office: ['кабинет', 'office'],
  SpaceType.medical: ['медпункт', 'медицинский', 'врач', 'medical', 'nurse'],
  SpaceType.wc: ['туалет', 'уборная', 'санузел', 'wc', 'toilet', 'restroom'],
  SpaceType.common: ['рекреация', 'отдых', 'lounge'],
  SpaceType.stairs: ['лестница', 'stairs'],
  SpaceType.lift: ['лифт', 'lift', 'elevator'],
  SpaceType.entrance: ['вход', 'вестибюль', 'entrance', 'lobby'],
};

final RegExp _floorPattern = RegExp(r'(-?\d+)\s*-?\s*(?:й|ый|ой|ий|м|ом|st|nd|rd|th)?\s*(?:этаже?|эт\.?|floor)(?![a-zа-я])|(?:этаж|floor)\s*(-?\d+)');

/// Помещения по номеру, названию, типу, корпусу, блоку, этажу и синонимам. Все слова запроса должны найтись.
List<SpaceSearchHit> searchSpaces(IndoorCatalog catalog, CampusMap map, String query) {
  final (words, level) = _parse(query);
  if (words.isEmpty && level == null) return const [];
  final hits = <SpaceSearchHit>[];
  for (final s in catalog.spaces) {
    final building = catalog.building(s.building);
    if (building == null || !s.type.isSelectable || (level != null && s.level != level)) continue;
    // Лестница находится только по своему имени: в списке «блок А» она лишняя
    final own = [...?s.name?.all.expand(searchWords), ...s.keywords.expand(searchWords), ...?_typeWords[s.type]];
    final place = [
      s.building.toLowerCase(),
      ...building.name.all.expand(searchWords),
      ...?building.blockOf(s.block)?.name.all.expand(searchWords),
      ...?map.objectById(building.objectId)?.short.all.expand(searchWords),
    ];
    final (total, isOwn) = _score(words, s.number, own, place);
    if (total.isFinite && (isOwn || s.number != null)) hits.add(SpaceSearchHit(s, total));
  }
  int byPlace(IndoorSpace a, IndoorSpace b) {
    final building = a.building.compareTo(b.building);
    if (building != 0) return building;
    return a.level != b.level ? a.level.compareTo(b.level) : (a.number ?? '~').compareTo(b.number ?? '~');
  }

  return hits..sort((a, b) => a.score != b.score ? a.score.compareTo(b.score) : byPlace(a.space, b.space));
}

/// Кабинеты справочника по тем же правилам, в исходном порядке. Пустой запрос — все.
Iterable<RoomInfo> searchRooms(Iterable<RoomInfo> rooms, IndoorCatalog catalog, CampusMap map, String query) {
  final (words, level) = _parse(query);
  return rooms.where((r) {
    if (level != null && r.level != level) return false;
    final building = catalog.building(r.building);
    final own = [...?r.name?.all.expand(searchWords), ...?r.space?.keywords.expand(searchWords), ...?_typeWords[r.type]];
    final place = [
      r.building.toLowerCase(),
      ...?building?.name.all.expand(searchWords),
      ...?building?.blockOf(r.space?.block)?.name.all.expand(searchWords),
      ...?map.objectById(building?.objectId ?? '')?.short.all.expand(searchWords),
    ];
    return _score(words, r.number, own, place).$1.isFinite;
  });
}

/// Слова запроса и этаж, если он назван.
(List<String>, int?) _parse(String query) {
  final text = query.toLowerCase().replaceAll('ё', 'е');
  final onFloor = _floorPattern.firstMatch(text);
  return (
    searchWords(onFloor == null ? text : text.replaceRange(onFloor.start, onFloor.end, ' ')),
    onFloor == null ? null : int.parse(onFloor[1] ?? onFloor[2]!),
  );
}

/// Насколько далеко место от запроса (бесконечность — не оно) и нашлось ли что-то в его собственном имени.
(double, bool) _score(List<String> words, String? number, List<String> own, List<String> place) {
  var total = 0.0, isOwn = false;
  for (final word in words) {
    // Одна буква — это имя блока, а не начало любого слова
    double distance(List<String> candidates) =>
        word.length == 1 && int.tryParse(word) == null ? (candidates.contains(word) ? 0 : double.infinity) : wordDistance(word, candidates);
    final byOwn = distance(own) + .5;
    if (byOwn.isFinite) isOwn = true;
    total += [_numberDistance(word, number), byOwn, distance(place) + 1].reduce((a, b) => a < b ? a : b);
  }
  return (total, isOwn);
}

/// Номер набирают с начала: «20» — это 201, 202…
double _numberDistance(String word, String? number) {
  final n = number?.toLowerCase();
  if (n == null) return double.infinity;
  if (n == word) return 0;
  return word.contains(RegExp(r'\d')) && n.startsWith(word) ? .7 : double.infinity;
}
