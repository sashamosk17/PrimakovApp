import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/screens/main/notification_center_screen.dart';
import 'package:primakov_app/widgets/notification_bell_icon.dart';

import 'helpers/api_stub.dart';

Map<String, Object?> _item(String id, String title, {String type = 'DEADLINE_ALERT', bool urgent = false, bool isRead = false}) => {
      'id': id,
      'type': type,
      'title': title,
      'body': 'Текст $id',
      'priority': urgent ? 'urgent' : 'normal',
      'hoursRemaining': type == 'DEADLINE_ALERT' ? (urgent ? 2 : 24) : null,
      'receivedAt': '2026-12-20T10:00:00.000Z',
      'payload': {'type': type},
      'isRead': isRead,
    };

final _items = [
  _item('n1', 'Дедлайн через 2 часа', urgent: true),
  _item('n2', 'Дедлайн завтра'),
  _item('n3', 'Замена учителя', type: 'SCHEDULE_CHANGE', isRead: true),
];

StubReply _server({List<Map<String, Object?>>? items, int unread = 2, int patchStatus = 200}) => (options) {
      if (options.method == 'PATCH') {
        return patchStatus == 200 ? jsonReply(200, {'status': 'success', 'data': <String, Object?>{}}) : errorReply(patchStatus, 'fail');
      }
      final all = items ?? _items;
      final offset = options.queryParameters['offset'] as int;
      final limit = options.queryParameters['limit'] as int;
      return jsonReply(200, {
        'status': 'success',
        'data': {'notifications': all.skip(offset).take(limit).toList(), 'unreadCount': unread},
      });
    };

Future<ApiStub> _pump(WidgetTester tester, StubReply reply, {Widget? screen, String lang = 'ru'}) async {
  final stub = ApiStub.install(reply);
  await pumpScreen(tester, screen ?? const NotificationCenterScreen(),
      lang: lang, overrides: [sessionClientProvider.overrideWithValue(ApiConfig.createDio())]);
  await tester.pumpAndSettle();
  return stub;
}

List<String> _patches(ApiStub stub) => [
      for (final request in stub.requests)
        if (request.method == 'PATCH') request.path,
    ];

void main() {
  testWidgets('счётчик колокольчика — с сервера, а не по загруженной части', (tester) async {
    await _pump(tester, _server(unread: 7), screen: Scaffold(body: NotificationBellIcon(onPressed: () {})));
    expect(find.text('7'), findsOneWidget);
  });

  testWidgets('показаны уведомления сервера, фильтры работают, «очистить» нет', (tester) async {
    await _pump(tester, _server());
    for (final item in _items) {
      expect(find.text(item['title']! as String), findsOneWidget);
    }
    expect(find.byType(PopupMenuButton<String>), findsNothing);

    await tester.tap(find.text('Срочные 2ч'));
    await tester.pumpAndSettle();
    expect(find.text('Дедлайн через 2 часа'), findsOneWidget);
    expect(find.text('Дедлайн завтра'), findsNothing);

    await tester.ensureVisible(find.text('Расписание'));
    await tester.tap(find.text('Расписание'));
    await tester.pumpAndSettle();
    expect(find.text('Замена учителя'), findsOneWidget);
  });

  testWidgets('«Прочитать все» отправляет запрос и скрывается', (tester) async {
    final stub = await _pump(tester, _server());
    await tester.tap(find.text('Прочитать все'));
    await tester.pumpAndSettle();
    expect(_patches(stub), ['/notifications/read-all']);
    expect(find.text('Прочитать все'), findsNothing);
  });

  testWidgets('сервер не принял «Прочитать все»: сообщение, список не изменился', (tester) async {
    await _pump(tester, _server(patchStatus: 500));
    await tester.tap(find.text('Прочитать все'));
    await tester.pumpAndSettle();
    expect(find.text('Не удалось отметить уведомления. Попробуйте ещё раз'), findsOneWidget);
    expect(find.text('Прочитать все'), findsOneWidget);
  });

  testWidgets('нажатие отмечает одно уведомление; повторное запроса не шлёт', (tester) async {
    final stub = await _pump(tester, _server(items: [_item('n9', 'Новость', type: 'GENERAL')], unread: 1));
    await tester.tap(find.text('Новость'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Новость'));
    await tester.pumpAndSettle();
    expect(_patches(stub), ['/notifications/n9/read']);
    expect(find.text('Прочитать все'), findsNothing);
  });

  testWidgets('отметка не сохранилась: уведомление снова непрочитанное', (tester) async {
    await _pump(tester, _server(items: [_item('n9', 'Новость', type: 'GENERAL')], unread: 1, patchStatus: 500));
    await tester.tap(find.text('Новость'));
    await tester.pumpAndSettle();
    expect(find.text('Прочитать все'), findsOneWidget);
  });

  testWidgets('следующая страница без повторов', (tester) async {
    final many = [for (var i = 0; i < 60; i++) _item('m$i', 'Запись $i', type: 'GENERAL')];
    final stub = await _pump(tester, _server(items: many, unread: 60));
    final more = find.text('Показать ещё');
    await tester.scrollUntilVisible(more, 600, scrollable: find.byType(Scrollable).last);
    await tester.tap(more);
    await tester.pumpAndSettle();
    expect(stub.requests.last.queryParameters['offset'], 50);
    await tester.scrollUntilVisible(find.text('Запись 59'), 600, scrollable: find.byType(Scrollable).last);
    expect(more, findsNothing);
  });

  testWidgets('нет связи: сообщение и повтор', (tester) async {
    final stub = await _pump(tester, offline);
    expect(find.text('Нет уведомлений в этой категории'), findsNothing);
    stub.reply = _server();
    await tester.tap(find.byType(TextButton));
    await tester.pumpAndSettle();
    expect(find.text('Замена учителя'), findsOneWidget);
  });

  testWidgets('пустой список', (tester) async {
    await _pump(tester, _server(items: [], unread: 0));
    expect(find.text('Нет уведомлений в этой категории'), findsOneWidget);
  });
}
