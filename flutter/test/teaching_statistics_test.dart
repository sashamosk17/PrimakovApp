/// BE-297, BE-298: показатели учителя, фильтры и выгрузка.
import 'dart:typed_data';
import 'dart:ui';

import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/providers/statistics_provider.dart';
import 'package:primakov_app/screens/statistics/teaching_statistics_screen.dart';

import 'helpers/api_stub.dart';

Map<String, Object?> _data(List<Map<String, Object?>> rows) => {
      'status': 'success',
      'data': {'options': {'groups': ['9Б', '10А'], 'subjects': ['Алгебра']}, 'rows': rows},
    };
const _rows = [
  {'groupId': '9Б', 'subject': 'Алгебра', 'lessons': 5, 'withHomework': 1},
  {'groupId': '10А', 'subject': 'Алгебра', 'lessons': 20, 'withHomework': 18},
];

void main() {
  final shared = <(String, String, int)>[];
  setUp(shared.clear);

  Future<void> open(WidgetTester tester, {String lang = 'ru'}) async {
    await pumpScreen(tester, const TeachingStatisticsScreen(), lang: lang, size: const Size(420, 1400), overrides: [
      sessionClientProvider.overrideWithValue(ApiConfig.createDio()),
      fileSharerProvider.overrideWithValue((Uint8List bytes, {required String name, required String mimeType}) async {
        shared.add((name, mimeType, bytes.length));
      }),
    ]);
    await tester.pumpAndSettle();
  }

  // 28 декабря 22:30 UTC — в Москве уже 29-е
  void atNight(String name, Future<void> Function(WidgetTester) body) =>
      testWidgets(name, (tester) => withClock(Clock.fixed(DateTime.utc(2026, 12, 28, 22, 30)), () => body(tester)));

  atNight('числа, полосы по классам и фильтры; период считается по школьному дню', (tester) async {
    final api = ApiStub.install((_) => jsonReply(200, _data(_rows)));
    await open(tester);
    expect(find.text('25'), findsOneWidget);
    expect(find.text('19'), findsOneWidget);
    expect(find.text('10А · Алгебра'), findsOneWidget);
    expect(find.textContaining('Посещаемость уроков в системе не отмечается'), findsOneWidget);
    expect(api.requests.last.queryParameters, {'from': '2026-11-30', 'to': '2026-12-29'});

    await tester.tap(find.text('7 дней'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Все мои классы'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('10А').last);
    await tester.pumpAndSettle();
    expect(api.requests.last.queryParameters, {'from': '2026-12-23', 'to': '2026-12-29', 'groupId': '10А'});
  });

  atNight('Excel и PDF уходят с теми же фильтрами и языком', (tester) async {
    final api = ApiStub.install((options) => options.path.endsWith('/export')
        ? ResponseBody.fromBytes([1, 2, 3], 200)
        : jsonReply(200, _data(_rows)));
    await open(tester, lang: 'en');
    for (final (label, format) in [('Share Excel', 'xlsx'), ('Share PDF', 'pdf')]) {
      await tester.ensureVisible(find.text(label));
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
      expect(api.requests.last.queryParameters, {'from': '2026-11-30', 'to': '2026-12-29', 'format': format, 'lang': 'en'});
    }
    expect(shared.map((file) => (file.$1, file.$3)), [('my-lessons.xlsx', 3), ('my-lessons.pdf', 3)]);
  });

  testWidgets('сбой выгрузки показывает сообщение, файл не отправляется', (tester) async {
    ApiStub.install((options) => options.path.endsWith('/export') ? errorReply(500, 'x') : jsonReply(200, _data(_rows)));
    await open(tester);
    await tester.ensureVisible(find.text('Отправить PDF'));
    await tester.tap(find.text('Отправить PDF'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Не удалось получить данные. Повторите попытку.'), findsOneWidget);
    expect(shared, isEmpty);
    await tester.pumpAndSettle();
  });

  testWidgets('пустой период назван словами, ошибка загрузки — с повтором', (tester) async {
    var fails = true;
    ApiStub.install((_) => fails ? errorReply(500, 'x') : jsonReply(200, _data([])));
    await open(tester);
    expect(find.text('0'), findsNothing);
    fails = false;
    await tester.tap(find.text('Повторить'));
    await tester.pumpAndSettle();
    expect(find.text('За этот период уроков нет'), findsOneWidget);
  });

  test('экран открыт только учителю', () {
    expect(UserRole.values.where((role) => role.hasTeachingStatistics), [UserRole.TEACHER]);
  });
}
