import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/room_info.dart';
import 'package:primakov_app/features/campus_map/domain/room_schedule.dart';
import 'package:primakov_app/features/campus_map/state/room_directory.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/features/campus_map/ui/room_card.dart';
import 'package:primakov_app/features/campus_map/ui/room_directory_view.dart';
import 'package:primakov_app/features/campus_map/ui/route_panel.dart';
import 'package:primakov_app/models/api_models.dart' show Room;

import '../helpers/api_stub.dart';
import '../helpers/app_screens.dart';
import 'demo_package.dart';

const _rooms = [
  {'id': 'a1', 'number': '101', 'name': 'Актовый зал', 'building': 'A', 'floor': 1, 'isDemo': false},
  {'id': 'room-DEMO-1-101', 'number': '101', 'name': 'Кабинет языков', 'building': 'DEMO-1', 'floor': 1, 'type': 'classroom', 'isDemo': true},
  {'id': 'room-DEMO-1-205', 'number': '205', 'name': 'Лаборатория робототехники', 'building': 'DEMO-1', 'floor': 2, 'type': 'lab', 'isDemo': true},
  {'id': 'room-DEMO-2-102', 'number': '102', 'name': 'Большой зал', 'building': 'DEMO-2', 'floor': 1, 'type': 'sport', 'isDemo': true},
];

void main() {
  setUpAll(loadFonts);

  final demo = DemoPackage.twoBuildings();
  late ResponseBody Function(RequestOptions) onRooms;
  late ResponseBody Function(RequestOptions) onSchedule;
  var roomRequests = 0;
  var arePlansBroken = false;
  final weeks = <String>[];

  ResponseBody week(RequestOptions o, {String scope = 'own', bool hasSchedule = true, List<Object> lessons = const []}) {
    final from = DateTime.parse('${o.queryParameters['from']}T00:00:00Z');
    return jsonReply(200, {
      'status': 'success',
      'data': {
        'roomId': 'x',
        'scope': scope,
        'days': [
          for (var i = 0; i < 7; i++)
            {'date': from.add(Duration(days: i)).toIso8601String().substring(0, 10), 'hasSchedule': hasSchedule, 'lessons': lessons},
        ],
      },
    });
  }

  setUp(() {
    roomRequests = 0;
    arePlansBroken = false;
    weeks.clear();
    onSchedule = week;
    onRooms = (_) => jsonReply(200, {'status': 'success', 'data': _rooms});
  });

  ResponseBody reply(RequestOptions o) {
    if (o.path == '/rooms') {
      roomRequests++;
      return onRooms(o);
    }
    if (o.path.endsWith('/schedule')) {
      weeks.add(o.queryParameters['from'] as String);
      return onSchedule(o);
    }
    if (o.path == '/campus/indoor' && arePlansBroken) return errorReply(500, 'later');
    final floor = RegExp(r'/campus/indoor/buildings/(.+)/floors/(\d+)').firstMatch(o.path);
    return jsonReply(200, {
      'status': 'success',
      'data': switch (o.path) {
        '/campus/indoor' => demo.catalogJson(),
        '/campus/indoor/graph' => demo.graphJson(),
        _ when floor != null => demo.floorJson(floor[1]!, int.parse(floor[2]!))!,
        _ => <Object>[],
      },
    });
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> openList(WidgetTester tester) async {
    await tester.tap(find.text('Аудитории'));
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

  group('отбор', () {
    final rooms = [for (final r in _rooms) RoomInfo.ofRoom(Room.fromJson({..._bare, ...r}), demo.catalog)];
    final map = DemoPackage.campus();
    List<Object?> ids(RoomFilter f, [String query = '']) => [for (final g in groupRooms(rooms, f, query, demo.catalog, map)) for (final r in g.rooms) r.roomId];

    test('все, каждый корпус, этаж, назначение и сочетания', () {
      expect(ids(const RoomFilter()), ['a1', 'room-DEMO-1-101', 'room-DEMO-1-205', 'room-DEMO-2-102'], reason: 'настоящие раньше демонстрационных');
      expect(ids(const RoomFilter(building: 'A')), ['a1']);
      expect(ids(const RoomFilter(building: 'DEMO-1')), ['room-DEMO-1-101', 'room-DEMO-1-205']);
      expect(ids(const RoomFilter(level: 1)), ['a1', 'room-DEMO-1-101', 'room-DEMO-2-102']);
      expect(ids(const RoomFilter(building: 'DEMO-1', level: 2)), ['room-DEMO-1-205']);
      expect(ids(const RoomFilter(building: 'A', level: 2)), isEmpty);
    });

    test('поиск по номеру, названию, корпусу и этажу складывается с фильтрами', () {
      expect(ids(const RoomFilter(), '101'), ['a1', 'room-DEMO-1-101']);
      expect(ids(const RoomFilter(building: 'DEMO-1'), '101'), ['room-DEMO-1-101']);
      expect(ids(const RoomFilter(), 'робот'), ['room-DEMO-1-205']);
      expect(ids(const RoomFilter(), '2 этаж'), ['room-DEMO-1-205']);
      expect(ids(const RoomFilter(), 'космодром'), isEmpty);
    });

    test('смена корпуса убирает этаж, которого в нём нет', () {
      expect(const RoomFilter(building: 'DEMO-1', level: 2).inBuilding('A', rooms).level, isNull);
      expect(const RoomFilter(building: 'DEMO-1', level: 1).inBuilding('A', rooms).level, 1);
    });
  });

  test('сегодня — по Москве, а не по часам устройства', () {
    expect(schoolToday(DateTime.utc(2027, 3, 1, 20, 59)), DateTime.utc(2027, 3, 1));
    expect(schoolToday(DateTime.utc(2027, 3, 1, 21)), DateTime.utc(2027, 3, 2));
    expect(mondayOf(DateTime.utc(2027, 3, 7)), DateTime.utc(2027, 3, 1));
  });

  testWidgets('технических кодов корпусов на экране нет', (tester) async {
    for (final lang in ['ru', 'en']) {
      await pumpApp(tester, const CampusMapScreen(), reply: reply, lang: lang);
      await tester.tap(find.text(lang == 'ru' ? 'Аудитории' : 'Rooms'));
      await settle(tester);
      expect(find.byType(RoomDirectoryView), findsOneWidget);
      expect(find.textContaining('DEMO'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('ничего не нашлось: объяснение и сброс', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await openList(tester);
    await tester.enterText(find.byType(TextField), 'космодром');
    await settle(tester);
    expect(find.text('Аудитории не найдены'), findsOneWidget);
    await tester.tap(find.text('Сбросить').last);
    await settle(tester);
    expect(find.text('Кабинет языков'), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
  });

  testWidgets('телефон: справочник → кабинет → карта → назад к справочнику с тем же отбором', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await openList(tester);
    await tester.tap(find.text('Демо-корпус 1').first);
    await tester.enterText(find.byType(TextField), 'робот');
    await settle(tester);
    await tester.tap(find.text('Лаборатория робототехники'));
    await settle(tester);
    expect(find.byType(RoomCard), findsOneWidget);
    await tester.tap(find.descendant(of: find.byType(RoomCard), matching: find.byTooltip('На карте')));
    await settle(tester);
    await settle(tester);
    expect(find.byType(RoomDirectoryView), findsNothing);
    expect(tester.state<CampusMapViewState>(find.byType(CampusMapView)).floor!.plan.level, 2);

    await tester.binding.handlePopRoute();
    await settle(tester);
    expect(find.byType(RoomDirectoryView), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'робот');
    expect(find.text('Кабинет языков'), findsNothing);
  });

  testWidgets('планы не загрузились — так и сказано, после повтора кабинет на плане', (tester) async {
    arePlansBroken = true;
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await openList(tester);
    await tester.tap(find.text('Кабинет языков'));
    await settle(tester);
    final card = find.byType(RoomCard);
    expect(find.text('На планах этажей этого кабинета пока нет'), findsNothing);
    expect(find.descendant(of: card, matching: find.text('Планы этажей не загрузились')), findsOneWidget);
    arePlansBroken = false;
    await tester.tap(find.descendant(of: card, matching: find.text('Повторить')));
    await settle(tester);
    expect(find.descendant(of: card, matching: find.text('Маршрут')), findsOneWidget);
  });

  testWidgets('маршрут из справочника открывает карту с выбранным концом', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await openList(tester);
    await tester.tap(find.text('Кабинет языков'));
    await settle(tester);
    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    expect(find.byType(RoutePanel), findsOneWidget);
    expect(find.textContaining('101, '), findsOneWidget);
  });

  testWidgets('широкий экран: список рядом с картой, карточка на месте списка, выбор подсвечен', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), reply: reply, width: 1366);
    await openList(tester);
    expect(tester.getSize(find.byType(RoomDirectoryView)).width, lessThan(420));
    expect(find.byType(CampusMapView), findsOneWidget);
    await tester.tap(find.text('Лаборатория робототехники'));
    await settle(tester);
    await settle(tester);
    expect(find.byType(RoomCard), findsOneWidget);
    expect(tester.state<CampusMapViewState>(find.byType(CampusMapView)).widget.indoor!.selectedKey, '205');
    await tester.tap(find.byTooltip('Закрыть'));
    await settle(tester);
    expect(find.byType(RoomCard), findsNothing);
    expect(find.text('Кабинет языков').hitTestable(), findsOneWidget);
    // Кабинет без плана: карточка есть, маршрута нет
    await tester.tap(find.text('Актовый зал'));
    await settle(tester);
    expect(find.byType(RoomCard), findsOneWidget);
    expect(find.text('Маршрут'), findsNothing);
    expect(find.textContaining('На планах этажей'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  group('расписание кабинета', () {
    const lesson = {'id': 'l1', 'subject': 'Алгебра', 'startTime': '09:00', 'endTime': '09:45', 'teacherName': 'Анна Петрова', 'groupName': '11-Б'};

    Future<void> openSchedule(WidgetTester tester) async {
      await pumpApp(tester, const CampusMapScreen(roomId: 'room-DEMO-1-205'), reply: reply);
      await settle(tester);
      expect(weeks, isEmpty, reason: 'пока не раскрыли, запроса нет');
      await tester.tap(find.text('Расписание'));
      await settle(tester);
    }

    testWidgets('занятия, соседний день без нового запроса, другая неделя — с запросом', (tester) async {
      onSchedule = (o) => week(o, scope: 'all', lessons: [lesson]);
      await openSchedule(tester);
      expect(find.text('Алгебра'), findsOneWidget);
      expect(find.text('11-Б · Анна Петрова'), findsOneWidget);
      expect(find.textContaining('вашего класса'), findsNothing);
      expect(weeks, hasLength(1));
      for (var i = 0; i < 7; i++) {
        await tester.tap(find.byTooltip('Следующий день'));
        await settle(tester);
      }
      expect(weeks.toSet(), hasLength(2));
      await tester.tap(find.text('Сегодня'));
      await settle(tester);
      expect(find.text('Сегодня'), findsNothing);
      expect(find.textContaining(RegExp('свободн', caseSensitive: false)), findsNothing);
    });

    testWidgets('ученику сказано, что видны занятия только его класса', (tester) async {
      await openSchedule(tester);
      expect(find.text('У вашего класса здесь нет занятий'), findsOneWidget);
      expect(find.textContaining('может быть занят другими'), findsOneWidget);
    });

    testWidgets('нет данных — не то же, что нет занятий', (tester) async {
      onSchedule = (o) => week(o, scope: 'all', hasSchedule: false);
      await openSchedule(tester);
      expect(find.text('Расписания на этот день нет'), findsOneWidget);
    });

    testWidgets('сбой: причина и повтор; закрытый кабинет повторять не предлагают', (tester) async {
      onSchedule = offline;
      await openSchedule(tester);
      expect(find.textContaining('Нет связи с сервером'), findsOneWidget);
      onSchedule = (_) => errorReply(404, 'Room not found');
      await tester.tap(find.text('Повторить'));
      await settle(tester);
      expect(find.text('Расписание этого кабинета недоступно'), findsOneWidget);
      expect(find.text('Повторить'), findsNothing);
    });
  });

  for (final (width, scale) in [(320.0, 1.0), (320.0, 2.0), (430.0, 1.3), (820.0, 1.0), (1920.0, 1.0)]) {
    testWidgets('справочник и расписание помещаются: $width, шрифт ×$scale', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      onSchedule = (o) => week(o, lessons: [{'id': 'l', 'subject': 'Вероятность и статистика, углублённый курс', 'startTime': '09:00', 'endTime': '09:45', 'teacherName': 'Константинопольская Александра'}]);
      await pumpApp(tester, const CampusMapScreen(), reply: reply, width: width, dark: width == 430);
      await openList(tester);
      expect(tester.takeException(), isNull);
      await tester.tap(find.text('Кабинет языков'));
      await settle(tester);
      await tester.ensureVisible(find.text('Расписание'));
      await tester.tap(find.text('Расписание'));
      await settle(tester);
      expect(tester.takeException(), isNull);
    });
  }
}

const _bare = {'createdAt': '2026-01-01', 'updatedAt': '2026-01-01'};
