import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/config/school_time.dart';
import 'package:primakov_app/screens/main/boarding_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

const _path = '/boarding/my-leave-requests';

Map<String, Object?> _leave(String id, String status, {String from = '2026-12-19T17:30', String to = '2026-12-21T21:00', String transport = 'PARENTS'}) => {
      'id': id,
      'departureDate': from,
      'returnDate': to,
      'transportType': transport,
      'status': status,
      'createdAt': '2026-12-16T22:30:00.000Z',
    };

ResponseBody _ok(Object data) => jsonReply(200, {'status': 'success', 'data': data});

/// BE-306: ученик видит свои заявки на выезд и что с ними.
void main() {
  setUpAll(initializeDateFormatting);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  StubReply server({required ResponseBody Function() leaves, ResponseBody Function(RequestOptions)? submit}) => (request) {
        if (request.path == _path) return leaves();
        if (request.path == '/boarding/leave-request') return submit!(request);
        return _ok({'recentCheckIns': <Object>[]});
      };

  Future<void> open(WidgetTester tester, StubReply reply, {String lang = 'ru'}) => withClock(
        Clock.fixed(DateTime.utc(2026, 12, 30, 9)),
        () => pumpApp(tester, const BoardingScreen(), lang: lang, reply: reply),
      );

  Future<void> submitForm(WidgetTester tester) => withClock(Clock.fixed(DateTime.utc(2026, 12, 30, 9)), () async {
        await tester.tap(find.text('Оформить'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Подать заявление на выезд'));
        await tester.tap(find.text('Подать заявление на выезд'));
        await tester.pumpAndSettle();
      });

  testWidgets('статусы, даты и пояснения', (tester) async {
    await open(tester, server(leaves: () => _ok([_leave('1', 'PENDING'), _leave('2', 'APPROVED'), _leave('3', 'EXPIRED')])));

    expect(find.text('Мои заявки'), findsOneWidget);
    expect(find.text('На рассмотрении'), findsOneWidget);
    expect(find.text('Одобрено'), findsOneWidget);
    expect(find.text('Не рассмотрено'), findsOneWidget);
    expect(find.textContaining('заявка закрыта автоматически'), findsOneWidget);
    expect(find.textContaining('17:30 — 21 дек'), findsNWidgets(3));
    // 22:30 UTC — уже следующий день по Москве
    expect(find.textContaining('С родителями · подана 17 дек'), findsNWidgets(3));
  });

  testWidgets('отклонённая и английский язык', (tester) async {
    await open(tester, server(leaves: () => _ok([_leave('1', 'REJECTED')])), lang: 'en');
    expect(find.text('My requests'), findsOneWidget);
    expect(find.text('Declined'), findsOneWidget);
    expect(find.textContaining('With parents · sent Dec 17'), findsOneWidget);
  });

  testWidgets('сначала три новые, остальные — по кнопке', (tester) async {
    await open(tester, server(leaves: () => _ok([for (var i = 0; i < 5; i++) _leave('$i', 'APPROVED')])));
    expect(find.text('Одобрено'), findsNWidgets(3));

    await tester.ensureVisible(find.text('Показать все (5)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Показать все (5)'));
    await tester.pumpAndSettle();
    expect(find.text('Одобрено', skipOffstage: false), findsNWidgets(5));
  });

  testWidgets('пустой список', (tester) async {
    await open(tester, server(leaves: () => _ok(<Object>[])));
    expect(find.textContaining('Заявок пока нет'), findsOneWidget);
  });

  testWidgets('сбой: ошибка и «Повторить», а не «заявок нет»', (tester) async {
    var broken = true;
    await open(tester, server(leaves: () => broken ? errorReply(500, 'pg: relation') : _ok([_leave('1', 'PENDING')])));
    expect(find.textContaining('Заявок пока нет'), findsNothing);
    expect(find.textContaining('Не удалось загрузить'), findsOneWidget);

    broken = false;
    await tester.tap(find.text('Повторить'));
    await tester.pumpAndSettle();
    expect(find.text('На рассмотрении'), findsOneWidget);
  });

  testWidgets('поданная заявка сразу в списке, даты — как показала форма', (tester) async {
    Object? sent;
    await open(
      tester,
      server(
        leaves: () => _ok([_leave('old', 'APPROVED')]),
        submit: (request) {
          sent = request.data;
          return _ok({..._leave('new', 'PENDING'), ...request.data as Map<String, Object?>});
        },
      ),
    );
    await submitForm(tester);

    expect(sent, containsPair('departureDate', '2027-01-01T17:30'));
    expect(sent, containsPair('returnDate', '2027-01-03T21:00'));
    expect(find.text('На рассмотрении'), findsOneWidget);
    expect(find.text('Одобрено'), findsOneWidget);
    expect(find.textContaining('успешно подано'), findsOneWidget);
  });

  testWidgets('отказ при подаче показан, в списке ничего не появляется', (tester) async {
    await open(tester, server(leaves: () => _ok(<Object>[]), submit: (_) => errorReply(409, 'Leave request overlaps an existing one')));
    await submitForm(tester);
    expect(find.textContaining('на эти даты заявка уже есть'), findsOneWidget);
    expect(find.text('На рассмотрении'), findsNothing);
  });

  testWidgets('сбой сети при подаче показан', (tester) async {
    await open(tester, server(leaves: () => _ok(<Object>[]), submit: offline));
    await submitForm(tester);
    expect(find.textContaining('Заявление не отправлено'), findsOneWidget);
  });

  group('nextWeekend', () {
    String at(DateTime utc) => withClock(Clock.fixed(utc), () => nextWeekend().$1.toIso8601String().substring(0, 16));

    test('ближайшая пятница по Москве, а после выезда — следующая', () {
      expect(at(DateTime.utc(2026, 12, 30, 9)), '2027-01-01T17:30');
      expect(at(DateTime.utc(2027, 1, 1, 14)), '2027-01-01T17:30');
      expect(at(DateTime.utc(2027, 1, 1, 14, 30)), '2027-01-08T17:30');
      expect(at(DateTime.utc(2027, 1, 2, 9)), '2027-01-08T17:30');
    });
  });

  test('schoolMoment: без смещения — московское, со смещением — переводится', () {
    expect(schoolMoment('2026-12-19T17:30')!.hour, 17);
    expect(schoolMoment('2026-12-19T17:30:00Z')!.hour, 20);
    expect(schoolMoment('2026-12-19T17:30:00+05:00')!.hour, 15);
    expect(schoolMoment('воскресенье'), isNull);
  });
}
