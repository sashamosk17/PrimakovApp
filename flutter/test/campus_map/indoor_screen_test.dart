import 'package:dio/dio.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:primakov_app/features/campus_map/domain/indoor.dart';
import 'package:primakov_app/features/campus_map/state/campus_navigation.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/features/campus_map/ui/campus_search.dart';
import 'package:primakov_app/features/campus_map/ui/campus_object_card.dart';
import 'package:primakov_app/features/campus_map/ui/indoor_cards.dart';
import 'package:primakov_app/features/campus_map/ui/room_card.dart';
import 'package:primakov_app/features/campus_map/ui/route_panel.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/screens/main/lesson_detail_screen.dart';

import '../helpers/api_stub.dart';
import '../helpers/app_screens.dart';
import 'demo_package.dart';

void main() {
  setUpAll(loadFonts);
  final demo = DemoPackage.twoBuildings();

  /// Пути, на которые сервер сейчас не отвечает.
  late Set<String> broken;

  setUp(() => broken = {});

  ResponseBody reply(RequestOptions o) {
    if (broken.any(o.path.contains)) return errorReply(500, 'сбой');
    final floor = RegExp(r'/campus/indoor/buildings/(.+)/floors/(\d+)').firstMatch(o.path);
    final data = switch (o.path) {
      '/campus/indoor' => demo.catalogJson(),
      '/campus/indoor/graph' => demo.graphJson(),
      _ when floor != null => demo.floorJson(floor[1]!, int.parse(floor[2]!))!,
      _ => <Object>[],
    };
    return jsonReply(200, {'status': 'success', 'data': data});
  }

  CampusMapViewState view(WidgetTester tester) => tester.state(find.byType(CampusMapView));

  Future<void> settle(WidgetTester tester, [int steps = 16]) async {
    for (var i = 0; i < steps; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> open(WidgetTester tester, {String? roomId, double width = 390, bool dark = false, String lang = 'ru'}) async {
    await pumpApp(tester, CampusMapScreen(roomId: roomId), width: width, dark: dark, lang: lang, reply: reply);
    await settle(tester);
  }

  Future<void> tapSpace(WidgetTester tester, String key) async {
    final state = view(tester), floor = state.floor!;
    await tester.tapAt(state.camera.toScreen(floor.centerOf(floor.plan.space(key)!)));
    await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
    await settle(tester);
  }

  Future<void> search(WidgetTester tester, String query, String result) async {
    await tester.enterText(find.byType(TextField), query);
    await settle(tester, 3);
    await tester.tap(find.widgetWithText(ListTile, result).first);
    await settle(tester);
  }

  Future<void> enter(WidgetTester tester) async {
    await search(tester, 'школа 1–7', view(tester).widget.map.objectById('school-1-7')!.name.of('ru'));
    await tester.tap(find.text('Внутри здания'));
    await settle(tester);
  }

  Future<void> systemBack(WidgetTester tester) async {
    await tester.binding.handlePopRoute();
    await settle(tester);
  }

  testWidgets('внутрь здания, этаж, кабинет и обратно: камера возвращается туда, где была', (tester) async {
    await open(tester);
    final home = view(tester).camera.pose;
    await enter(tester);
    expect(find.byType(IndoorBar), findsOneWidget);
    expect(find.textContaining('упрощён и не утверждён'), findsOneWidget);
    expect(view(tester).floor!.plan.level, 1);

    await tester.tap(find.bySemanticsLabel('2 этаж').hitTestable().last);
    await settle(tester);
    expect(view(tester).floor!.plan.level, 2);

    await tapSpace(tester, '205');
    if (find.byType(RoomCard).evaluate().isEmpty) await tapSpace(tester, '205');
    expect(find.descendant(of: find.byType(RoomCard), matching: find.text('Лаборатория робототехники')), findsOneWidget);
    expect(find.textContaining('Помещение с демонстрационного плана'), findsOneWidget);

    await systemBack(tester);
    expect(find.byType(IndoorBar), findsOneWidget);
    await systemBack(tester);
    expect(find.byType(CampusObjectCard), findsOneWidget);
    expect(view(tester).floor, isNull, reason: 'план убран из памяти');
    await systemBack(tester);
    expect(find.byType(CampusObjectCard), findsNothing);
    expect(view(tester).camera.pose.zoom, closeTo(home.zoom, .01));
  });

  testWidgets('смена этажа не двигает камеру', (tester) async {
    await open(tester);
    await enter(tester);
    view(tester).camera.zoomAt(const Offset(200, 300), 1.8);
    await settle(tester, 3);
    await tester.drag(find.byType(CampusMapView), const Offset(20, 10));
    await settle(tester);
    final pose = view(tester).camera.pose;
    for (final level in [3, 1, 2, 3]) {
      await tester.tap(find.bySemanticsLabel('$level этаж').hitTestable().last);
      await tester.pump(const Duration(milliseconds: 60));
    }
    await settle(tester);
    expect(view(tester).floor!.plan.level, 3);
    expect(view(tester).camera.pose.zoom, closeTo(pose.zoom, .001));
    expect((view(tester).camera.pose.center - pose.center).distance, lessThan(.01));
  });

  testWidgets('подписи этажа не пересекаются и не выходят за свои помещения', (tester) async {
    await open(tester);
    await enter(tester);
    final state = view(tester);
    for (final zoom in [6.0, 10.0, 16.0, 26.0]) {
      state.camera.zoomAt(const Offset(195, 400), zoom / state.camera.zoom);
      await settle(tester, 2);
      final placed = state.floorLabels!.placedFor(state.camera);
      for (final (i, a) in placed.indexed) {
        for (final b in placed.skip(i + 1)) {
          expect(a.$2.overlaps(b.$2), isFalse, reason: '${a.$1} и ${b.$1} при $zoom');
        }
      }
    }
  });

  testWidgets('маршрут между этажами: «Сюда», поиск начала, этапы и завершение', (tester) async {
    await open(tester);
    await search(tester, '301', titleRu(demo, 'DEMO-1', '301'));
    expect(find.byType(RoomCard), findsOneWidget);
    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    expect(find.byType(RoutePanel), findsOneWidget);
    await search(tester, '101', titleRu(demo, 'DEMO-1', '101'));
    expect(find.textContaining('Демо-маршрут'), findsOneWidget);
    expect(find.textContaining('мин'), findsNothing, reason: 'время по вымышленному плану ничего не значит');
    expect(view(tester).floor!.plan.level, 1);

    await tester.tap(find.text('Начать маршрут'));
    await settle(tester);
    expect(find.textContaining('Этап 1 из'), findsOneWidget);
    await tester.tap(find.text('Дальше'));
    await settle(tester);
    expect(view(tester).floor!.plan.level, 3);
    expect(find.textContaining('Идите до места: 301'), findsOneWidget);
    await tester.tap(find.text('Готово'));
    await settle(tester);
    expect(find.byType(RoutePanel), findsNothing);
  });

  testWidgets('с карты: маршрут от главного входа до кабинета и до конца', (tester) async {
    await open(tester);
    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    expect(find.text('Главный вход'), findsOneWidget, reason: 'начало подставлено');
    await search(tester, '205', titleRu(demo, 'DEMO-1', '205'));
    expect(find.text('Демо-маршрут: сверяйтесь с указателями'), findsOneWidget);
    expect(view(tester).widget.route!.step, isNull, reason: 'сначала виден весь путь');
    expect(view(tester).widget.indoor, isNull);
    final state = view(tester), end = state.widget.route!.route.steps.last.points.last;
    final goal = state.camera.toScreen(state.scene.projection.project(Offset(end.x, end.y)));
    for (final shift in const [Offset(0, -24), Offset(-18, -24), Offset(18, -24)]) {
      expect(state.labels!.hitTest(goal + shift), isNull, reason: 'подпись закрыла флажок');
    }
    await tester.tap(find.text('Начать маршрут'));
    await settle(tester);
    expect(find.text('Войдите: Демо-корпус 1'), findsOneWidget);
    while (find.text('Дальше').evaluate().isNotEmpty) {
      await tester.tap(find.text('Дальше'));
      await settle(tester);
    }
    expect(view(tester).floor!.plan.level, 2, reason: 'этаж переключился сам');
    await tester.tap(find.text('Готово'));
    await settle(tester);
    expect(find.byType(RoutePanel), findsNothing);
    expect(find.byType(RoomCard), findsOneWidget);
  });

  testWidgets('конец маршрута выбирают нажатием на здание; к зданию без схемы пути нет', (tester) async {
    await open(tester);
    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    Future<void> tapRoof(String id) async {
      final part = view(tester).scene.partsOf(id).first;
      await tester.tapAt(view(tester).camera.toScreen(part.roof.reduce((a, b) => a + b) / part.roof.length.toDouble()));
      await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
      await settle(tester, 4);
    }

    await tapRoof('preschool');
    expect(find.text('Проходов к этому месту на карте пока нет'), findsOneWidget);
    await tapRoof('school-1-7');
    expect(find.text('Начать маршрут'), findsOneWidget);
    expect(find.text('Ближайший вход'), findsOneWidget);
    await tester.tap(find.byTooltip('Поменять местами'));
    await settle(tester);
    expect(find.text('Начать маршрут'), findsOneWidget);
  });

  testWidgets('экранный диктор вернул фокус в поле сразу после выбора — поиск не открывается снова', (tester) async {
    await open(tester);
    await tester.tap(find.byType(TextField));
    await settle(tester, 3);
    await search(tester, '205', titleRu(demo, 'DEMO-1', '205'));
    final focus = tester.widget<TextField>(find.byType(TextField)).focusNode!;
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.byType(TextField));
    await settle(tester, 3);
    expect(find.byType(CampusSearchResults), findsOneWidget);
    await tester.enterText(find.byType(TextField), '205');
    await settle(tester, 3);
    await tester.tap(find.text(titleRu(demo, 'DEMO-1', '205')).last);
    await tester.pump(const Duration(milliseconds: 50));
    focus.requestFocus();
    await settle(tester);
    expect(focus.hasFocus, isFalse);
    expect(find.byType(CampusSearchResults), findsNothing);
  });

  testWidgets('сразу после закрытия поиска нажатие на поле открывает его снова', (tester) async {
    await open(tester);
    await tester.tap(find.byType(TextField));
    await settle(tester, 3);
    await tester.tap(find.byTooltip('Закрыть'));
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byType(CampusSearchResults), findsNothing);
    await tester.tap(find.byType(TextField));
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byType(CampusSearchResults), findsOneWidget);
    await settle(tester);
  });

  testWidgets('сообщение с «Повторить» уходит вместе с картой', (tester) async {
    broken = {'/campus/indoor'};
    await pumpApp(tester, const Scaffold(body: Text('Урок')), reply: reply);
    final navigator = tester.state<NavigatorState>(find.byType(Navigator).first);
    navigator.push(MaterialPageRoute<void>(builder: (_) => const CampusMapScreen(roomId: 'room-DEMO-1-205')));
    await settle(tester);
    expect(find.byType(SnackBar), findsOneWidget);
    navigator.pop();
    await settle(tester);
    expect(find.text('Урок'), findsOneWidget);
    expect(find.byType(SnackBar), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('нажатие на вход открывает его карточку', (tester) async {
    await open(tester);
    final state = view(tester);
    await tester.tapAt(state.camera.toScreen(state.scene.projection.project(demo.catalog.mainEntrance!.at)));
    await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
    await settle(tester);
    expect(find.byType(PlaceCard), findsOneWidget);
    expect(find.textContaining('гимназия их ещё не подтвердила'), findsOneWidget);
    await tester.tap(find.text('Маршрут отсюда'));
    await settle(tester);
    expect(find.byType(RoutePanel), findsOneWidget);
  });

  testWidgets('схема проходов не загрузилась: сообщение и повтор; остановку можно добавить и убрать', (tester) async {
    broken = {'/graph'};
    await open(tester, roomId: 'room-DEMO-1-205');
    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    await search(tester, '101', titleRu(demo, 'DEMO-1', '101'));
    expect(find.text('Схема проходов не загрузилась'), findsOneWidget);
    broken = {};
    await tester.ensureVisible(find.text('Повторить'));
    await tester.tap(find.text('Повторить'));
    await settle(tester);
    expect(find.text('Начать маршрут'), findsOneWidget);

    await tester.ensureVisible(find.text('Остановка'));
    await tester.tap(find.text('Остановка'));
    await settle(tester);
    await search(tester, '104', titleRu(demo, 'DEMO-1', '104'));
    final semantics = tester.ensureSemantics();
    expect(find.bySemanticsLabel(RegExp('Остановка: 104')), findsOneWidget);
    expect(find.byTooltip('Убрать остановку'), findsOneWidget);
    semantics.dispose();
    await tester.tap(find.byTooltip('Убрать остановку'));
    await settle(tester);
    expect(find.textContaining('104, '), findsNothing);
    expect(find.text('Начать маршрут'), findsOneWidget);
  });

  testWidgets('на низком экране предупреждение о демо-маршруте видно без прокрутки', (tester) async {
    await open(tester, roomId: 'room-DEMO-1-205', width: 411);
    tester.view.physicalSize = const Size(411, 660) * tester.view.devicePixelRatio;
    await settle(tester);
    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    await search(tester, '301', titleRu(demo, 'DEMO-1', '301'));
    expect(find.text('Демо-маршрут: сверяйтесь с указателями').hitTestable(), findsOneWidget);
  });

  testWidgets('одинаковые номера в поиске различаются корпусом и этажом', (tester) async {
    await open(tester);
    await tester.enterText(find.byType(TextField), '101');
    await settle(tester, 3);
    expect(find.widgetWithText(ListTile, titleRu(demo, 'DEMO-1', '101')), findsOneWidget);
    expect(find.widgetWithText(ListTile, titleRu(demo, 'DEMO-2', '101')), findsOneWidget);
    expect(find.textContaining('Демо-корпус 2 · '), findsWidgets);
  });

  testWidgets('каталог не загрузился: карта работает, поиск предлагает повторить', (tester) async {
    broken = {'/campus/indoor'};
    await open(tester);
    await tester.enterText(find.byType(TextField), 'стадион');
    await settle(tester, 3);
    expect(find.widgetWithText(ListTile, 'Стадион'), findsOneWidget);
    expect(find.text('Кабинеты не загрузились'), findsOneWidget);
    broken = {};
    await tester.tap(find.text('Повторить'));
    await settle(tester, 4);
    expect(find.text('Кабинеты не загрузились'), findsNothing);
    await tester.enterText(find.byType(TextField), '205');
    await settle(tester, 3);
    expect(find.byType(ListTile), findsWidgets);
  });

  testWidgets('этаж не загрузился: прежний план не выдаётся за новый, повтор помогает', (tester) async {
    await open(tester);
    await enter(tester);
    broken = {'floors/2'};
    await tester.tap(find.bySemanticsLabel('2 этаж').hitTestable().last);
    await settle(tester);
    expect(find.text('План этажа не загрузился'), findsOneWidget);
    expect(view(tester).widget.indoor!.plan, isNull);
    broken = {};
    await tester.tap(find.text('Повторить'));
    await settle(tester);
    expect(view(tester).widget.indoor!.plan!.level, 2);
  });

  testWidgets('кабинет открыт из поиска, а план не загрузился: об этом сказано, повтор помогает', (tester) async {
    await open(tester);
    broken = {'floors/2'};
    await tester.enterText(find.byType(TextField), '205');
    await settle(tester, 3);
    await tester.tap(find.byType(ListTile).first);
    await settle(tester);
    expect(find.text('План этажа не загрузился'), findsOneWidget);
    broken = {};
    await tester.tap(find.text('Повторить'));
    await settle(tester);
    expect(find.text('План этажа не загрузился'), findsNothing);
    expect(view(tester).widget.indoor!.plan!.level, 2);
  });

  Future<void> openFromLesson(WidgetTester tester) async {
    final lesson = Lesson.fromJson({..._lesson, 'roomId': 'room-DEMO-1-205'});
    await pumpApp(tester, LessonDetailScreen(lesson: lesson, date: DateTime(2027, 3, 2)), reply: reply);
    await tester.tap(find.text('Маршрут до кабинета'));
    await settle(tester, 25);
  }

  testWidgets('из урока: маршрут уже ведёт к кабинету, «назад» возвращает к уроку', (tester) async {
    await openFromLesson(tester);
    expect(find.byType(RoutePanel), findsOneWidget);
    expect(find.descendant(of: find.byType(RoutePanel), matching: find.textContaining('205')), findsOneWidget);
    expect(view(tester).floor!.plan.level, 2, reason: 'под панелью виден этаж кабинета');
    await systemBack(tester);
    expect(find.byType(LessonDetailScreen), findsOneWidget);
    expect(find.byType(CampusMapScreen), findsNothing);
  });

  testWidgets('из урока: выбрали начало — маршрут построен, крестик оставляет карточку кабинета', (tester) async {
    await openFromLesson(tester);
    await search(tester, '101', titleRu(demo, 'DEMO-1', '101'));
    expect(find.text('Начать маршрут'), findsOneWidget);
    await tester.tap(find.byTooltip('Закрыть маршрут'));
    await settle(tester);
    expect(find.byType(RoomCard), findsOneWidget);
    await tester.tap(find.text('Расписание'));
    await settle(tester);
    expect(find.text('Вторник, 2 марта'), findsOneWidget, reason: 'расписание кабинета — на день урока');
    await systemBack(tester);
    expect(find.byType(LessonDetailScreen), findsOneWidget);
  });

  testWidgets('из урока: крестик во время движения и «назад» с обзора оставляют карточку кабинета', (tester) async {
    await openFromLesson(tester);
    await search(tester, '101', titleRu(demo, 'DEMO-1', '101'));
    await tester.tap(find.text('Начать маршрут'));
    await settle(tester);
    await tester.tap(find.byTooltip('Завершить маршрут'));
    await settle(tester);
    expect(find.byType(RoomCard), findsOneWidget);

    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    await search(tester, '101', titleRu(demo, 'DEMO-1', '101'));
    await systemBack(tester);
    expect(find.byType(RoomCard), findsOneWidget);
    await systemBack(tester);
    expect(find.byType(LessonDetailScreen), findsOneWidget);
  });

  testWidgets('кабинета нет на плане — сообщение, карта остаётся рабочей', (tester) async {
    await open(tester, roomId: 'неизвестный');
    expect(find.text('Кабинета нет на плане'), findsOneWidget);
    expect(find.byType(CampusMapView), findsOneWidget);
  });

  for (final (name, width, dark, lang) in [('широкий экран', 1200.0, false, 'ru'), ('тёмная тема, EN', 390.0, true, 'en')]) {
    testWidgets('весь путь без ошибок раскладки: $name', (tester) async {
      await open(tester, roomId: 'room-DEMO-1-205', width: width, dark: dark, lang: lang);
      await tester.tap(find.text(lang == 'ru' ? 'Маршрут отсюда' : 'Route from here'));
      await settle(tester);
      await tester.enterText(find.byType(TextField), '203');
      await settle(tester, 3);
      await tester.tap(find.byType(ListTile).last);
      await settle(tester);
      expect(find.byType(RoutePanel), findsOneWidget);
      expect(find.text(lang == 'ru' ? 'Начать маршрут' : 'Start route'), findsOneWidget);
      await tester.tap(find.text(lang == 'ru' ? 'Начать маршрут' : 'Start route'));
      await settle(tester);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('поворот экрана внутри здания: этаж и выбранное помещение остаются на месте', (tester) async {
    await open(tester, roomId: 'room-DEMO-1-205');
    tester.view.physicalSize = const Size(844, 390);
    await settle(tester);
    expect(tester.takeException(), isNull);
    final state = view(tester), floor = state.floor!;
    expect(floor.plan.level, 2);
    final at = state.camera.toScreen(floor.centerOf(floor.plan.space('205')!));
    expect((Offset.zero & const Size(844, 390)).contains(at), isTrue);
  });

  testWidgets('крупный шрифт и маленький экран: карточки и маршрут помещаются', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await open(tester, roomId: 'room-DEMO-1-205', width: 320);
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(find.byIcon(LucideIcons.navigation).first);
    await tester.pump();
    await tester.tap(find.byIcon(LucideIcons.navigation).first);
    await settle(tester);
    await search(tester, '101', titleRu(demo, 'DEMO-1', '101'));
    expect(find.byType(RoutePanel), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('без анимаций всё переключается сразу', (tester) async {
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await open(tester, roomId: 'room-DEMO-1-205');
    final before = view(tester).camera.pose;
    await tester.tap(find.bySemanticsLabel('3 этаж').hitTestable().last);
    // Только ответ сервера, на анимацию этого времени не хватило бы
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 5));
    }
    expect(view(tester).floor!.plan.level, 3);
    expect(view(tester).camera.pose.zoom, before.zoom);
  });

  testWidgets('быстрые нажатия по помещениям и выход посреди анимации', (tester) async {
    await open(tester, roomId: 'room-DEMO-1-205');
    for (final key in ['204', '206', '205', '209']) {
      final state = view(tester), floor = state.floor!;
      await tester.tapAt(state.camera.toScreen(floor.centerOf(floor.plan.space(key)!)));
      await tester.pump(const Duration(milliseconds: 330));
    }
    await tester.binding.handlePopRoute();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.binding.handlePopRoute();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.binding.handlePopRoute();
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(view(tester).widget.indoor, isNull);
  });

  test('стадия «помещение» не теряется при повторной загрузке каталога', () {
    final nav = CampusNavigation()..updateData(catalog: demo.catalog, graph: demo.graph);
    nav.selectSpace(demo.catalog.spaceOfRoom('room-DEMO-1-205'));
    nav.updateData(catalog: IndoorCatalog.fromJson(demo.catalogJson()));
    expect(nav.stage, MapStage.room);
  });
}

String titleRu(DemoPackage demo, String building, String number) {
  final s = demo.catalog.spaces.firstWhere((s) => s.building == building && s.number == number);
  return '$number, ${s.name?.of('ru') ?? switch (s.type) { SpaceType.classroom => 'Кабинет', SpaceType.lab => 'Лаборатория', SpaceType.office => 'Рабочий кабинет', _ => s.type.name }}';
}

const _lesson = {
  'id': 'l1',
  'subject': 'Робототехника',
  'teacherId': 't1',
  'startTime': '14:45',
  'endTime': '15:30',
  'room': '205',
  'building': 'DEMO-1',
  'floor': 2,
};
