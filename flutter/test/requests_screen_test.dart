import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/request_provider.dart';
import 'package:primakov_app/providers/room_provider.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:primakov_app/screens/requests/requests_screen.dart';
import 'package:primakov_app/services/api/request_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

Map<String, Object?> _request(String id, String title, {String status = 'PENDING', String? notes, String? roomId}) => {
      'id': id,
      'title': title,
      'description': 'Подробности $id',
      'type': 'IT',
      'priority': 'MEDIUM',
      'status': status,
      'creatorId': 'u1',
      'notes': notes,
      'roomId': roomId,
      'createdAt': '2026-12-20T10:00:00.000Z',
      'updatedAt': '2026-12-20T10:00:00.000Z',
    };

/// Сервер заявок: помнит отправленное, [fail] отвечает ошибкой на выбранные запросы.
class _Server {
  _Server([List<Map<String, Object?>>? requests]) : requests = [...?requests];

  final List<Map<String, Object?>> requests;
  final List<Map<String, dynamic>> sent = [];
  int history = 0;
  bool noRooms = false;
  int? Function(RequestOptions options)? fail;

  ResponseBody reply(RequestOptions o) {
    final code = fail?.call(o);
    if (code != null) return errorReply(code, 'internal text');
    Object ok(Object data) => {'status': 'success', 'data': data};
    if (o.path == '/rooms') {
      return jsonReply(
          200,
          ok(noRooms
              ? <Object>[]
              : [
                  {'id': 'c1', 'number': '210', 'name': 'Физика', 'building': 'A', 'floor': 2}
                ]));
    }
    if (o.path.endsWith('/comments')) {
      history++;
      return jsonReply(
          200,
          ok([
            {'text': 'Первый ответ'},
            {'text': 'Последний ответ'}
          ]));
    }
    if (o.path == '/requests' && o.method == 'POST') {
      final body = Map<String, dynamic>.from(o.data as Map);
      sent.add(body);
      final created = {..._request('new${sent.length}', body['title'] as String), ...body};
      requests.insert(0, created);
      return jsonReply(201, ok(created));
    }
    return jsonReply(200, ok(o.path == '/requests' ? requests : <Object>[]));
  }
}

void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  final submit = find.widgetWithText(ElevatedButton, 'Отправить заявку');

  Future<void> openList(WidgetTester tester) async {
    await tester.tap(find.byType(Tab).last);
    await tester.pumpAndSettle();
  }

  Future<void> choose(WidgetTester tester, String filter) async {
    final chip = find.widgetWithText(ChoiceChip, filter);
    await tester.ensureVisible(chip);
    await tester.tap(chip);
    await tester.pumpAndSettle();
  }

  testWidgets('плитка «Заявки» открывает сразу форму', (tester) async {
    await pumpApp(tester, const ServicesScreen(), reply: _Server().reply);
    await tester.scrollUntilVisible(find.text('Заявки'), 200, scrollable: find.byType(Scrollable).last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Заявки'));
    await tester.pumpAndSettle();

    expect(submit, findsOneWidget);
    expect(find.byType(TextFormField), findsNWidgets(2));
  });

  testWidgets('отправка без подробностей: заявка видна в «Моих заявках», форма пустая', (tester) async {
    final server = _Server();
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);

    await tester.tap(find.text('Ремонт'));
    await tester.enterText(find.byType(TextFormField).first, '  Сломан стул ');
    await tester.tap(submit);
    await tester.pumpAndSettle();

    expect(server.sent.single, containsPair('title', 'Сломан стул'));
    expect(server.sent.single, containsPair('type', 'MAINTENANCE'));
    expect(server.sent.single, containsPair('description', ''));
    expect(find.text('Сломан стул'), findsOneWidget);
    expect(find.text('Ожидает'), findsOneWidget);
    expect(find.text('Мои заявки · 1'), findsOneWidget);

    await tester.tap(find.byType(Tab).first);
    await tester.pumpAndSettle();
    expect(find.text('Сломан стул'), findsNothing);
    expect(find.text('Опишите проблему в двух словах'), findsNothing);
  });

  testWidgets('пустая тема не отправляется', (tester) async {
    final server = _Server();
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    await tester.tap(submit);
    await tester.pumpAndSettle();

    expect(server.sent, isEmpty);
    expect(find.text('Опишите проблему в двух словах'), findsOneWidget);
  });

  testWidgets('ошибка отправки не стирает текст, черновик переживает смену вкладки', (tester) async {
    final server = _Server()..fail = (o) => o.method == 'POST' ? 500 : null;
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    await tester.enterText(find.byType(TextFormField).first, 'Нет света');
    await tester.tap(submit);
    await tester.pumpAndSettle();

    expect(find.textContaining('Не удалось отправить'), findsOneWidget);
    expect(find.textContaining('internal'), findsNothing);
    await openList(tester);
    expect(find.text('Заявок пока нет'), findsOneWidget);
    await tester.tap(find.byType(Tab).first);
    await tester.pumpAndSettle();
    expect(find.text('Нет света'), findsOneWidget);
  });

  testWidgets('по умолчанию видны только невыполненные, остальные — по фильтру', (tester) async {
    final server = _Server([
      _request('1', 'Готовая', status: 'COMPLETED', notes: 'Заменили лампу'),
      _request('2', 'Новая', roomId: 'c1'),
    ]);
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    expect(find.text('Мои заявки · 1'), findsOneWidget);
    await openList(tester);

    expect(find.text('Новая'), findsOneWidget);
    expect(find.text('Готовая'), findsNothing);
    expect(find.textContaining('каб. 210'), findsOneWidget);

    await choose(tester, 'Выполненные');
    expect(find.text('Новая'), findsNothing);
    expect(find.text('Заменили лампу'), findsOneWidget);

    expect(server.history, 0);
    await tester.tap(find.text('Готовая'));
    await tester.pumpAndSettle();
    expect(server.history, 1);
    expect(find.text('Первый ответ'), findsOneWidget);
  });

  testWidgets('ошибка списка: повтор помогает, форма при этом работает', (tester) async {
    final server = _Server([_request('1', 'Проектор')])
      ..fail = (o) => o.path == '/requests' && o.method == 'GET' ? 500 : null;
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    expect(tester.widget<ElevatedButton>(submit).onPressed, isNotNull);

    await openList(tester);
    expect(find.textContaining('internal'), findsNothing);
    server.fail = null;
    await tester.tap(find.text('Повторить'));
    await tester.pumpAndSettle();
    expect(find.text('Проектор'), findsOneWidget);
  });

  testWidgets('нет открытых заявок: это сказано, закрытые доступны через «Все»', (tester) async {
    await pumpApp(tester, const RequestsScreen(openList: true),
        reply: _Server([_request('1', 'Отменённая', status: 'CANCELLED')]).reply);
    expect(find.text('Здесь пусто'), findsOneWidget);
    await choose(tester, 'Все');
    expect(find.text('Отменённая'), findsOneWidget);
  });

  testWidgets('категория «Другое» отправляется', (tester) async {
    final server = _Server();
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    await tester.tap(find.text('Другое'));
    await tester.enterText(find.byType(TextFormField).first, 'Потерян пропуск');
    await tester.tap(submit);
    await tester.pumpAndSettle();
    expect(server.sent.single, containsPair('type', 'OTHER'));
  });

  testWidgets('пустой список ведёт к форме', (tester) async {
    await pumpApp(tester, const RequestsScreen(), reply: _Server().reply);
    await openList(tester);
    await tester.tap(find.text('Подать заявку'));
    await tester.pumpAndSettle();
    expect(submit, findsOneWidget);
  });

  testWidgets('кабинеты не загрузились: об этом сказано, есть повтор', (tester) async {
    final server = _Server()..fail = (o) => o.path == '/rooms' ? 500 : null;
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    final retry = find.text('Кабинеты не загрузились. Повторить');
    await tester.scrollUntilVisible(retry, 100, scrollable: find.byType(Scrollable).last);
    server.fail = null;
    await tester.tap(retry);
    await tester.pumpAndSettle();
    expect(retry, findsNothing);
  });

  testWidgets('во время отправки форму нельзя изменить и закрыть', (tester) async {
    await pumpApp(tester, const RequestsScreen(), reply: _Server().reply);
    await tester.enterText(find.byType(TextFormField).first, 'Нет света');
    await tester.tap(submit);
    await tester.pump();

    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.byType(TextFormField).first.hitTestable(), findsNothing);
    expect(tester.widget<PopScope>(find.byWidgetPredicate((w) => w is PopScope).last).canPop, isFalse);
    await tester.pumpAndSettle();
  });

  testWidgets('последняя заявка не уходит под системную панель', (tester) async {
    tester.view.padding = const FakeViewPadding(bottom: 80);
    tester.view.viewPadding = const FakeViewPadding(bottom: 80);
    await pumpApp(tester, const RequestsScreen(openList: true),
        reply: _Server([for (var i = 0; i < 20; i++) _request('$i', 'Заявка $i')]).reply);
    await tester.fling(find.byType(ListView), const Offset(0, -5000), 5000);
    await tester.pumpAndSettle();
    expect(tester.getRect(find.byType(ExpansionTile).last).bottom, lessThanOrEqualTo(844 - 80));
  });

  testWidgets('выбранный кабинет исчез из справочника: выбор сброшен', (tester) async {
    final server = _Server();
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('210 — Физика').last);
    await tester.pumpAndSettle();

    server.noRooms = true;
    final container = ProviderScope.containerOf(tester.element(find.byType(RequestsScreen)));
    container.read(roomProvider.notifier).fetchRooms();
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);

    await tester.enterText(find.byType(TextFormField).first, 'Нет света');
    await tester.tap(submit);
    await tester.pumpAndSettle();
    expect(server.sent.single.containsKey('roomId'), isFalse);
  });

  test('заявка, отправленная во время загрузки списка, не пропадает', () async {
    final service = _SlowList();
    final notifier = RequestNotifier(service);
    final loading = notifier.fetchUserRequests();
    await notifier.createRequest(title: 'Новая', description: '', type: RequestType.IT);
    expect(notifier.state.isLoading, isTrue, reason: 'отправка не завершает загрузку списка');

    service.page.complete([SupportRequest.fromJson(_request('old', 'Старая'))]);
    await loading;
    expect(notifier.state.requests.map((r) => r.id), ['new', 'old']);
  });

  testWidgets('в списке сразу видны категория, описание и исполнитель', (tester) async {
    final server = _Server([
      {..._request('r1', 'Проектор', roomId: 'c1'), 'assigneeName': 'Олег Морозов'},
      _request('r2', 'Дверь'),
    ]);
    await pumpApp(tester, const RequestsScreen(), reply: server.reply);
    await openList(tester);

    expect(find.text('Техника · каб. 210'), findsOneWidget);
    expect(find.text('Подробности r1'), findsOneWidget);
    expect(find.text('Исполнитель: Олег Морозов'), findsOneWidget);
    expect(find.textContaining('Исполнитель:'), findsOneWidget);
  });
}

class _SlowList extends RequestService {
  _SlowList() : super(Dio());

  final page = Completer<List<SupportRequest>>();

  @override
  Future<List<SupportRequest>> getUserRequests({int offset = 0, int limit = 50}) => page.future;

  @override
  Future<SupportRequest> createRequest({
    required String title,
    required String description,
    required RequestType type,
    RequestPriority priority = RequestPriority.LOW,
    String? roomId,
  }) async =>
      SupportRequest.fromJson(_request('new', title));
}
