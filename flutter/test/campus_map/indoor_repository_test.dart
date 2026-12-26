import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/features/campus_map/data/indoor_repository.dart';
import 'package:primakov_app/features/campus_map/domain/geometry.dart';
import 'package:primakov_app/features/campus_map/rendering/floor_scene.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

import '../helpers/api_stub.dart';
import 'demo_package.dart';

/// Копии в памяти вместо Hive.
class _MemoryCache extends OfflineCacheService {
  final Map<String, Map<String, dynamic>> items = {};

  @override
  Future<void> saveIndoor(String scope, String key, Map<String, dynamic> data) async => items['$scope|$key'] = data;
  @override
  Future<Map<String, dynamic>?> getIndoor(String scope, String key) async => items['$scope|$key'];
  @override
  Future<void> keepIndoor(String scope, Set<String> keep) async => items.removeWhere((k, _) => !keep.any((x) => k == '$scope|$x'));
}

void main() {
  final demo = DemoPackage.twoBuildings();
  late _MemoryCache cache;
  late ApiStub stub;
  IndoorRepository repository([String scope = 'u1']) => IndoorRepository(ApiConfig.createDio(), cache, scope);

  ResponseBody online(RequestOptions o) {
    final floor = RegExp(r'buildings/(.+)/floors/(\d+)').firstMatch(o.path);
    return jsonReply(200, {
      'status': 'success',
      'data': floor != null ? demo.floorJson(floor[1]!, int.parse(floor[2]!)) : (o.path.endsWith('graph') ? demo.graphJson() : demo.catalogJson()),
    });
  }

  setUp(() {
    cache = _MemoryCache();
    stub = ApiStub.install(online);
  });

  test('без сети показывает сохранённое, но только своё', () async {
    final first = repository();
    final building = (await first.catalog()).building('DEMO-1')!;
    await first.floor(building, 2);
    await first.graph();
    stub.reply = offline;
    final again = repository();
    expect((await again.catalog()).buildings, hasLength(2));
    expect((await again.floor(building, 2)).level, 2);
    await again.graph();
    await expectLater(repository('u2').catalog(), throwsA(isA<DioException>()));
  });

  test('отказ сервера копией не подменяется', () async {
    await repository().catalog();
    stub.reply = (_) => errorReply(403, 'нет доступа');
    await expectLater(repository().catalog(), throwsA(isA<DioException>()));
  });

  test('сервер без планов — пустой каталог, а не ошибка', () async {
    stub.reply = (_) => errorReply(404, 'нет');
    expect((await repository().catalog()).buildings, isEmpty);
  });

  test('открытый этаж за сеанс скачивается один раз, неудача не запоминается, новый сеанс спрашивает сервер', () async {
    final r = repository();
    final building = (await r.catalog()).building('DEMO-1')!;
    stub.reply = (_) => errorReply(500, 'сбой');
    await expectLater(r.floor(building, 1), throwsA(isA<DioException>()));
    stub
      ..reply = online
      ..requests.clear();
    await r.floor(building, 1);
    await r.floor(building, 1);
    expect(stub.requests, hasLength(1));
    await repository().floor(building, 1);
    expect(stub.requests, hasLength(2));
  });

  test('после обновления каталога этаж спрашивается заново: кабинет могли закрыть', () async {
    final r = repository();
    final building = (await r.catalog()).building('DEMO-1')!;
    await r.floor(building, 1);
    await r.catalog();
    stub.requests.clear();
    await r.floor(building, 1);
    expect(stub.requests, hasLength(1));
  });

  test('новая загрузка каталога убирает копии прежних версий и чужие', () async {
    cache.items['u1|floor/v0/DEMO-1/1'] = {};
    cache.items['u2|catalog'] = {};
    await repository().catalog();
    expect(cache.items.keys, ['u1|catalog']);
  });

  test('в стене остаются проёмы, даже если дверь записана у соседа', () {
    const a = Offset(0, 0), b = Offset(10, 0);
    final parts = wallWithoutDoors(a, b, const [(Offset(3, 0), Offset(4, 0)), (Offset(8, 0), Offset(7, 0)), (Offset(5, 2), Offset(6, 2))]);
    expect(parts, [(a, const Offset(3, 0)), (const Offset(4, 0), const Offset(7, 0)), (const Offset(8, 0), b)]);
  });

  test('центр каждого помещения лежит внутри него: туда ставятся подпись и метка', () {
    for (final b in demo.catalog.buildings) {
      for (final f in b.floors) {
        for (final s in demo.floor(b.code, f.level).spaces) {
          expect(containsPoint(s.polygon, s.center), isTrue, reason: '${b.code}/${f.level}/${s.key}');
        }
      }
    }
  });
}
