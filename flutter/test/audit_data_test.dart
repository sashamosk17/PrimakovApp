import 'dart:async';
import 'dart:io';
import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/grades_provider.dart';
import 'package:primakov_app/providers/boarding_provider.dart';
import 'package:primakov_app/providers/schedule_provider.dart';
import 'package:primakov_app/services/api/grades_service.dart';
import 'package:primakov_app/services/api/schedule_service.dart';
import 'package:primakov_app/services/api/boarding_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

class DeferredGrades extends GradesService {
  final first = Completer<List<SubjectGradeSummary>>();
  int calls = 0;
  @override
  Future<List<SubjectGradeSummary>> getMyGrades({String? period}) async {
    calls++;
    if (period == 'T1') return first.future;
    return [];
  }
}

class DeferredCheck extends BoardingService {
  int calls = 0;
  @override
  Future<BoardingCheckInItem> checkIn(
      {String? notes, double? latitude, double? longitude}) async {
    calls++;
    throw Exception('offline');
  }
}

class DeferredSchedule extends ScheduleService {
  final first = Completer<Schedule>();
  int calls = 0;
  @override
  Future<Schedule> getScheduleByDate(String groupId, String date) async {
    calls++;
    if (date == '2026-02-01') return first.future;
    throw Exception('offline');
  }
}

void main() {
  test('F1 no stale schedule after later date fails', () async {
    final service = DeferredSchedule();
    final n = ScheduleNotifier(service);
    final f = n.fetchSchedule('A', '2026-02-01');
    await n.fetchSchedule('A', '2026-02-02');
    service.first.completeError(Exception('stale'));
    await f;
    expect(n.state.error, contains('offline'));
    n.setError(null);
    expect(n.state.error, isNull);
  });
  test('G3 deduplicates reads and keeps selected T2', () async {
    final service = DeferredGrades();
    final n = GradesNotifier(service, null, 'A');
    final a = n.loadGrades(period: 'T1'), b = n.loadGrades(period: 'T1');
    await Future<void>.delayed(Duration.zero);
    await n.loadGrades(period: 'T2');
    service.first.completeError(Exception('stale'));
    await Future.wait([a, b]);
    expect(n.state.hasValue, isTrue);
    expect(service.calls, 2);
  });
  test('F4 double check-in writes once and reports failure', () async {
    final service = DeferredCheck();
    final n = BoardingNotifier(service);
    expect(await Future.wait([n.submitCheckIn(), n.submitCheckIn()]),
        [false, false]);
    expect(service.calls, 1);
  });
  test('F3 school midnight invalidates cached menu', () async {
    final dir = await Directory.systemTemp.createTemp('school');
    Hive.init(dir.path);
    addTearDown(() async {
      await Hive.close();
      await dir.delete(recursive: true);
    });
    final cache = OfflineCacheService();
    await withClock(Clock.fixed(DateTime.utc(2026, 1, 1, 20, 59)),
        () => cache.saveTodaysMenu([]));
    expect(
        await withClock(
            Clock.fixed(DateTime.utc(2026, 1, 1, 21)), cache.getTodaysMenu),
        isNull);
  });
  test('F5 unauthenticated 401 must not end restored session', () async {
    final dio = ApiConfig.createDio();
    var logouts = 0;
    ApiConfig.onUnauthorized = () => logouts++;
    dio.interceptors.add(InterceptorsWrapper(
        onRequest: (o, h) => h.reject(
            DioException(
                requestOptions: o,
                response: Response(requestOptions: o, statusCode: 401)),
            true)));
    await expectLater(dio.get('/profile'), throwsA(isA<DioException>()));
    expect(logouts, 0);
  });
  test('D1 no production HTTP default', () {
    expect(File('lib/config/api_config.dart').readAsStringSync(),
        isNot(contains('http://primakov.ddns.net')));
  });

  test('F5 only active session redirects once for required password or expiry',
      () async {
    ApiConfig.setToken('current');
    addTearDown(() {
      ApiConfig.clearToken();
      ApiConfig.onUnauthorized = null;
      ApiConfig.onPasswordChangeRequired = null;
    });
    int changes = 0, logouts = 0;
    ApiConfig.onPasswordChangeRequired = () => changes++;
    ApiConfig.onUnauthorized = () => logouts++;
    Future<void> check(String token, int? status, [String? code]) async {
      final client = ApiConfig.sessionClient(token);
      client.interceptors
          .add(InterceptorsWrapper(onRequest: (options, handler) {
        handler.reject(
            DioException(
                requestOptions: options,
                type: status == null
                    ? DioExceptionType.receiveTimeout
                    : DioExceptionType.badResponse,
                response: status == null
                    ? null
                    : Response(
                        requestOptions: options,
                        statusCode: status,
                        data: {
                            'error': {'code': code}
                          })),
            true);
      }));
      await expectLater(
          client.get('/test'),
          throwsA(isA<DioException>()
              .having((e) => e.response?.statusCode, 'status', status)));
      client.close();
    }

    await check('old', 401);
    await check('current', 403);
    await check('current', null);
    expect([changes, logouts], [0, 0]);
    for (var i = 0; i < 2; i++)
      await check('current', 403, 'PASSWORD_CHANGE_REQUIRED');
    expect([changes, logouts], [1, 0]);
    for (var i = 0; i < 2; i++) await check('current', 401);
    expect([changes, logouts], [1, 1]);
  });
  test('D1 production URL must be configured and use HTTPS', () {
    for (final url in [
      '',
      'http://example.org',
      'http://127.0.0.1:13000/api'
    ]) {
      expect(() => ApiConfig.validateUrl(url, release: true), throwsStateError);
    }
    expect(ApiConfig.validateUrl('https://example.org/api', release: true),
        'https://example.org/api');
  });
}
