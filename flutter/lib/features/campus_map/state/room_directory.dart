import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../providers/auth_provider.dart';
import '../domain/campus_map.dart';
import '../domain/indoor.dart';
import '../domain/indoor_search.dart';
import '../domain/room_info.dart';

/// Что выбрано в справочнике аудиторий.
class RoomFilter {
  const RoomFilter({this.building, this.level, this.type});

  final String? building;
  final int? level;
  final SpaceType? type;

  bool get isEmpty => building == null && level == null && type == null;

  bool matches(RoomInfo r) => (building == null || r.building == building) && (level == null || r.level == level) && (type == null || r.type == type);

  /// Другой корпус: этаж и назначение остаются, только если в нём такие есть.
  RoomFilter inBuilding(String? code, List<RoomInfo> rooms) {
    final here = rooms.where((r) => code == null || r.building == code);
    return RoomFilter(
      building: code,
      level: here.any((r) => r.level == level) ? level : null,
      type: here.any((r) => r.type == type) ? type : null,
    );
  }

  RoomFilter onLevel(int? value) => RoomFilter(building: building, level: value, type: type);
  RoomFilter ofType(SpaceType? value) => RoomFilter(building: building, level: level, type: value);
}

/// Кабинеты одного этажа.
typedef RoomGroup = ({String building, int level, List<RoomInfo> rooms});

/// Справочник после поиска и фильтров, по корпусам и этажам. Настоящие корпуса — раньше демонстрационных.
List<RoomGroup> groupRooms(List<RoomInfo> rooms, RoomFilter filter, String query, IndoorCatalog catalog, CampusMap map) {
  final groups = <(String, int), List<RoomInfo>>{};
  for (final r in searchRooms(rooms.where(filter.matches), catalog, map, query)) {
    (groups[(r.building, r.level)] ??= []).add(r);
  }
  final order = {for (final (i, code) in buildingsOf(rooms).indexed) code: i};
  final keys = groups.keys.toList()..sort((a, b) => a.$1 != b.$1 ? order[a.$1]!.compareTo(order[b.$1]!) : a.$2.compareTo(b.$2));
  return [for (final k in keys) (building: k.$1, level: k.$2, rooms: groups[k]!..sort(_byNumber))];
}

/// Корпуса справочника в порядке показа.
List<String> buildingsOf(List<RoomInfo> rooms) {
  final isDemo = {for (final r in rooms) r.building: r.isDemo};
  return isDemo.keys.toList()..sort((a, b) => isDemo[a] != isDemo[b] ? (isDemo[a]! ? 1 : -1) : a.compareTo(b));
}

int _byNumber(RoomInfo a, RoomInfo b) {
  int leading(RoomInfo r) => int.tryParse(RegExp(r'^\d+').stringMatch(r.number ?? '') ?? '') ?? 1 << 30;
  final byValue = leading(a).compareTo(leading(b));
  return byValue != 0 ? byValue : (a.number ?? '').compareTo(b.number ?? '');
}

/// Фильтры, запрос и место в списке живут до выхода из аккаунта: вернулся в справочник — всё на месте.
StateProvider<T> _session<T>(T initial) => StateProvider((ref) {
      ref.watch(userIdProvider);
      return initial;
    });

final roomFilterProvider = _session(const RoomFilter());
final roomQueryProvider = _session('');
final roomScrollProvider = _session(0.0);
