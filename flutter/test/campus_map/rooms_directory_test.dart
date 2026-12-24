import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';

import '../helpers/api_stub.dart';
import '../helpers/app_screens.dart';
import 'demo_package.dart';

const _rooms = [
  {'id': 'a1', 'number': '101', 'name': 'Актовый зал', 'building': 'A', 'floor': 1, 'isDemo': false},
  {'id': 'd1', 'number': '101', 'name': 'Кабинет языков', 'building': 'DEMO-1', 'floor': 1, 'type': 'classroom', 'isDemo': true},
  {'id': 'd2', 'number': '205', 'name': 'Лаборатория робототехники', 'building': 'DEMO-1', 'floor': 2, 'type': 'lab', 'isDemo': true},
  {'id': 'd3', 'number': '102', 'name': 'Большой зал', 'building': 'DEMO-2', 'floor': 1, 'type': 'sport', 'isDemo': true},
];

void main() {
  setUpAll(loadFonts);

  final demo = DemoPackage();
  late ResponseBody Function(RequestOptions) onRooms;
  var roomRequests = 0;

  setUp(() {
    roomRequests = 0;
    onRooms = (_) => jsonReply(200, {'status': 'success', 'data': _rooms});
  });

  ResponseBody reply(RequestOptions o) {
    if (o.path == '/rooms') {
      roomRequests++;
      return onRooms(o);
    }
    return jsonReply(200, {'status': 'success', 'data': o.path == '/campus/indoor' ? demo.catalogJson() : <Object>[]});
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> openList(WidgetTester tester) async {
    await tester.tap(find.byTooltip('Список кабинетов'));
    await settle(tester);
  }

  Future<void> closeList(WidgetTester tester) async {
    await tester.tap(find.byTooltip('Назад').last);
    await settle(tester);
  }

  // Так ошибка и появлялась: список открыт повторно, а сервер в этот раз не ответил
  for (final (name, failure) in [
    ('нет связи', offline as ResponseBody Function(RequestOptions)),
    ('сервер перезапускается', (RequestOptions _) => errorReply(502, 'bad gateway')),
    ('слишком много запросов', (RequestOptions _) => errorReply(429, 'later')),
  ]) {
    testWidgets('повторное открытие не теряет загруженные кабинеты: $name', (tester) async {
      await pumpApp(tester, const CampusMapScreen(), reply: reply);
      await openList(tester);
      expect(find.text('Кабинет языков'), findsOneWidget);
      await closeList(tester);

      onRooms = failure;
      await openList(tester);
      expect(find.text('Кабинет языков'), findsOneWidget);
      expect(find.textContaining('Список мог устареть'), findsOneWidget);
      expect(find.text('Ошибка загрузки аудиторий'), findsNothing);

      onRooms = (_) => jsonReply(200, {'status': 'success', 'data': _rooms});
      await tester.tap(find.text('Повторить'));
      await settle(tester);
      expect(find.textContaining('Список мог устареть'), findsNothing);
    });
  }

  testWidgets('без единой удачной загрузки — ошибка с причиной и повтором, а не пустой список', (tester) async {
    onRooms = offline;
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await openList(tester);
    expect(find.textContaining('Нет связи с сервером'), findsOneWidget);
    expect(find.text('Аудитории не найдены'), findsNothing);
    onRooms = (_) => jsonReply(200, {'status': 'success', 'data': _rooms});
    await tester.tap(find.text('Повторить'));
    await settle(tester);
    expect(find.text('Кабинет языков'), findsOneWidget);
  });

  testWidgets('выбор корпуса запросов не делает и показывает только его кабинеты', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await openList(tester);
    final before = roomRequests;
    onRooms = offline;
    await tester.tap(find.text('Демо-корпус 1').first);
    await settle(tester);
    expect(roomRequests, before);
    expect(find.text('Кабинет языков'), findsOneWidget);
    expect(find.text('Актовый зал'), findsNothing);
    expect(find.text('Большой зал'), findsNothing);
  });
}
