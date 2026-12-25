import 'dart:collection';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../models/api_models.dart';
import '../../../providers/auth_provider.dart';
import '../../../providers/session_client_provider.dart';
import '../../../services/cache/offline_cache_service.dart';
import '../domain/indoor.dart';
import '../domain/room_schedule.dart';
import '../domain/routing.dart';

/// Планы этажей с сервера. Что показать, решает сервер по роли; копия на устройстве — только на случай без сети.
class IndoorRepository {
  IndoorRepository(this._client, this._cache, this._scope);

  final Dio _client;
  final OfflineCacheService _cache;

  /// Чья это копия: пользователь и роль, от них зависит состав помещений.
  final String _scope;

  /// Столько разобранных этажей держится в памяти.
  static const int _maxFloors = 6;
  final LinkedHashMap<String, Future<FloorPlan>> _floors = LinkedHashMap();

  static String _floorKey(IndoorBuilding b, int level) => 'floor/${b.versionId}/${b.code}/$level';

  Future<IndoorCatalog> catalog() async {
    final Map<String, dynamic> json;
    try {
      json = await _load('catalog', '/campus/indoor');
    } on DioException catch (e) {
      // Сервер старше приложения: планов у него просто нет
      if (e.response?.statusCode == 404) return IndoorCatalog.empty;
      rethrow;
    }
    // Каталог обновили — этажи тоже спросим заново: кабинет могли закрыть
    _floors.clear();
    final catalog = IndoorCatalog.fromJson(json);
    await _quietly(() => _cache.keepIndoor(_scope, {
          'catalog',
          'graph',
          'rooms',
          for (final b in catalog.buildings)
            for (final f in b.floors) _floorKey(b, f.level),
        }));
    return catalog;
  }

  /// Справочник кабинетов: в нём и те, которых нет ни на одном плане.
  Future<List<Room>> rooms() async => [for (final r in (await _load('rooms', '/rooms'))['items'] as List) Room.fromJson(r as Map<String, dynamic>)];

  /// Неделя с понедельника [monday]. Копии нет: устаревшее расписание хуже честного «нет связи».
  Future<RoomWeek> roomWeek(String roomId, DateTime monday) async {
    String key(DateTime d) => d.toIso8601String().substring(0, 10);
    final response = await _client.get<Map<String, dynamic>>(
      '/rooms/${Uri.encodeComponent(roomId)}/schedule',
      queryParameters: {'from': key(monday), 'to': key(monday.add(const Duration(days: 6)))},
    );
    return RoomWeek.fromJson(response.data!['data'] as Map<String, dynamic>);
  }

  Future<RouteGraph> graph() async => RouteGraph.fromJson(await _load('graph', '/campus/indoor/graph'));

  Future<FloorPlan> floor(IndoorBuilding building, int level) {
    final key = _floorKey(building, level);
    final plan = _floors.remove(key) ?? _loadFloor(key, building.code, level);
    _floors[key] = plan;
    if (_floors.length > _maxFloors) _floors.remove(_floors.keys.first);
    return plan;
  }

  Future<FloorPlan> _loadFloor(String key, String code, int level) async {
    try {
      // И здесь сначала сеть: кабинет могли закрыть для учеников без новой версии плана
      final json = await _load(key, '/campus/indoor/buildings/${Uri.encodeComponent(code)}/floors/$level');
      return FloorPlan.fromJson(json);
    } catch (_) {
      // Неудачу не запоминаем: «Повторить» должно повторить
      _floors.remove(key)?.ignore();
      rethrow;
    }
  }

  /// Сначала сеть. Копия — когда связи нет; отказ сервера ею не подменяется.
  Future<Map<String, dynamic>> _load(String key, String path) async {
    try {
      final response = await _client.get<Map<String, dynamic>>(path);
      final raw = response.data!['data'];
      final data = raw is List ? <String, dynamic>{'items': raw} : raw as Map<String, dynamic>;
      await _quietly(() => _cache.saveIndoor(_scope, key, data));
      return data;
    } on DioException catch (e) {
      final stored = e.response == null ? await _stored(key) : null;
      if (stored != null) return stored;
      rethrow;
    }
  }

  Future<Map<String, dynamic>?> _stored(String key) async {
    try {
      return await _cache.getIndoor(_scope, key);
    } on Exception {
      return null;
    }
  }

  /// Не удалось сохранить копию — карта всё равно работает.
  static Future<void> _quietly(Future<void> Function() save) async {
    try {
      await save();
    } on Exception {
      return;
    }
  }
}

final indoorRepositoryProvider = Provider.autoDispose<IndoorRepository>(
  (ref) => IndoorRepository(ref.watch(sessionClientProvider), ref.watch(offlineCacheServiceProvider), '${ref.watch(userIdProvider) ?? ''}/${ref.watch(userRoleProvider)?.name ?? ''}'),
);

final indoorCatalogProvider = FutureProvider.autoDispose<IndoorCatalog>((ref) => ref.watch(indoorRepositoryProvider).catalog());

final routeGraphProvider = FutureProvider.autoDispose<RouteGraph>((ref) => ref.watch(indoorRepositoryProvider).graph());

final roomWeekProvider = FutureProvider.autoDispose.family<RoomWeek, ({String roomId, DateTime monday})>(
  (ref, week) => ref.watch(indoorRepositoryProvider).roomWeek(week.roomId, week.monday),
);

final floorPlanProvider = FutureProvider.autoDispose.family<FloorPlan, ({IndoorBuilding building, int level})>(
  (ref, floor) => ref.watch(indoorRepositoryProvider).floor(floor.building, floor.level),
);
