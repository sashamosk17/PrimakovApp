import 'package:dio/dio.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/camera/campus_camera.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/features/campus_map/ui/campus_object_card.dart';
import 'package:primakov_app/features/campus_map/ui/indoor_cards.dart';
import 'package:primakov_app/features/campus_map/ui/room_card.dart';
import 'package:primakov_app/features/campus_map/ui/route_panel.dart';

import '../helpers/api_stub.dart';
import '../helpers/app_screens.dart';
import 'demo_package.dart';

void main() {
  setUpAll(loadFonts);
  final demo = DemoPackage.twoBuildings(), school = demo.catalog.building('DEMO-1')!, sports = demo.catalog.building('DEMO-2')!;
  late List<String> floors;
  var isBroken = false;

  setUp(() {
    floors = [];
    isBroken = false;
  });

  ResponseBody reply(RequestOptions o) {
    final floor = RegExp(r'/campus/indoor/buildings/(.+)/floors/(\d+)').firstMatch(o.path);
    if (floor != null) floors.add('${floor[1]}/${floor[2]}');
    if (floor != null && isBroken) return errorReply(500, 'сбой');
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

  CampusMapViewState view(WidgetTester tester) => tester.state(find.byType(CampusMapView));

  Future<void> settle(WidgetTester tester, [int steps = 12]) async {
    for (var i = 0; i < steps; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Offset middle(WidgetTester tester) => view(tester).camera.viewport.center(Offset.zero);

  /// Ставит точку крыши объекта под середину, масштаб — в долях «здание целиком в кадре».
  Future<void> place(WidgetTester tester, String objectId, double share) async {
    final state = view(tester), part = state.scene.partsOf(objectId).first;
    final at = part.roof.reduce((a, b) => a + b) / part.roof.length.toDouble();
    final zoom = state.fitZoomOf(objectId == 'sports' ? sports : school) * share;
    state.camera.pose = CameraPose(at - (middle(tester) - state.camera.viewport.center(Offset.zero)) / zoom, zoom);
    await tester.pump();
  }

  /// Колёсико: каждый щелчок меняет масштаб в [factor] раз.
  Future<void> wheel(WidgetTester tester, double factor, {int clicks = 1}) async {
    for (var i = 0; i < clicks; i++) {
      await tester.sendEventToBinding(PointerScrollEvent(position: middle(tester), scrollDelta: Offset(0, factor > 1 ? -50 : 50)));
      await tester.pump(const Duration(milliseconds: 30));
    }
  }

  Future<void> open(WidgetTester tester, {double width = 390}) async {
    await pumpApp(tester, const CampusMapScreen(), width: width, reply: reply);
    await settle(tester);
  }

  for (final width in [390.0, 1366.0]) {
    testWidgets('приближение открывает здание постепенно, отдаление закрывает: $width', (tester) async {
      await open(tester, width: width);
      expect(floors, isEmpty, reason: 'на общем виде планы не грузятся');
      await place(tester, 'school-1-7', 1.0);
      await wheel(tester, 1.1);
      await settle(tester, 3);
      expect(view(tester).widget.indoor, isNull);
      expect(view(tester).opening, 0);

      await wheel(tester, 1.1);
      await settle(tester, 6);
      expect(view(tester).opening, inExclusiveRange(0, .6), reason: 'крыша тает вслед за масштабом');
      expect(view(tester).widget.indoor, isNull);

      await wheel(tester, 1.1, clicks: 3);
      final pose = view(tester).camera.pose;
      await settle(tester);
      expect(view(tester).widget.indoor?.building.code, 'DEMO-1');
      expect(view(tester).opening, 1);
      expect(view(tester).camera.pose.zoom, closeTo(pose.zoom, 1e-6), reason: 'камера остаётся там, где её оставили');
      expect((view(tester).camera.pose.center - pose.center).distance, lessThan(1e-6));
      expect(floors.toSet(), {'DEMO-1/1'}, reason: 'грузится только нужный этаж');

      // Чуть отдалили — здание не захлопывается
      await wheel(tester, .9, clicks: 3);
      await settle(tester);
      expect(view(tester).widget.indoor, isNotNull);
      await wheel(tester, .9, clicks: 7);
      final far = view(tester).camera.pose;
      await settle(tester);
      expect(view(tester).widget.indoor, isNull);
      expect(view(tester).opening, 0);
      expect(view(tester).camera.pose.zoom, closeTo(far.zoom, 1e-6));
      expect(find.byType(CampusObjectCard), findsNothing, reason: 'до приближения ничего не было выбрано');
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('вернулись в здание — тот же этаж и то же помещение', (tester) async {
    await open(tester);
    await place(tester, 'school-1-7', 1.3);
    await wheel(tester, 1.1, clicks: 3);
    await settle(tester);
    await tester.tap(find.bySemanticsLabel('2 этаж').hitTestable().last);
    await settle(tester);
    final state = view(tester), floor = state.floor!;
    await tester.tapAt(state.camera.toScreen(floor.centerOf(floor.plan.space('205')!)));
    await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
    await settle(tester);
    if (find.byType(RoomCard).evaluate().isEmpty) {
      await tester.tapAt(state.camera.toScreen(floor.centerOf(floor.plan.space('205')!)));
      await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
      await settle(tester);
    }
    expect(find.byType(RoomCard), findsOneWidget);
    await place(tester, 'school-1-7', .8);
    await wheel(tester, .9, clicks: 6);
    await settle(tester);
    expect(find.byType(RoomCard), findsNothing);
    await place(tester, 'school-1-7', 1.3);
    await wheel(tester, 1.1);
    await settle(tester, 4);
    await wheel(tester, 1.1, clicks: 3);
    await settle(tester);
    expect(find.byType(RoomCard), findsOneWidget);
    expect(view(tester).floor!.plan.level, 2);
  });

  testWidgets('здание без плана и здание, чей план не загрузился, остаются снаружи', (tester) async {
    await open(tester);
    await place(tester, 'vzlet-1', 1.4);
    await wheel(tester, 1.1, clicks: 4);
    await settle(tester);
    expect(view(tester).widget.indoor, isNull);
    expect(floors, isEmpty);

    isBroken = true;
    await place(tester, 'school-1-7', 1.3);
    await wheel(tester, 1.1, clicks: 4);
    await settle(tester);
    expect(view(tester).widget.indoor, isNull);
    expect(view(tester).opening, 0);
    expect(tester.takeException(), isNull);
  });

  testWidgets('двор между крыльями — тоже это здание', (tester) async {
    await open(tester, width: 1366);
    final state = view(tester), area = state.scene.boundsOfObject('school-1-7');
    Offset? yard;
    for (var x = .1; x < .9 && yard == null; x += .02) {
      for (var y = .1; y < .9 && yard == null; y += .02) {
        final p = area.topLeft + Offset(area.width * x, area.height * y);
        if (state.scene.partAt(p) == null) yard = p;
      }
    }
    final zoom = state.fitZoomOf(school) * 1.3;
    state.camera.pose = CameraPose(yard! - (middle(tester) - state.camera.viewport.center(Offset.zero)) / zoom, zoom);
    await wheel(tester, 1.1, clicks: 3);
    await settle(tester);
    expect(view(tester).widget.indoor?.building.code, 'DEMO-1');
  });

  testWidgets('приближают то, что под курсором, а не то, что в середине', (tester) async {
    await open(tester, width: 1366);
    await place(tester, 'school-1-7', 1.05);
    final state = view(tester), at = middle(tester) + const Offset(150, 0);
    state.camera.panBy(const Offset(150, 0));
    for (var i = 0; i < 5; i++) {
      await tester.sendEventToBinding(PointerScrollEvent(position: at, scrollDelta: const Offset(0, -50)));
      await tester.pump(const Duration(milliseconds: 60));
    }
    await settle(tester);
    expect(view(tester).widget.indoor?.building.code, 'DEMO-1');
  });

  testWidgets('соседнее здание от сдвига не открывается вместо нынешнего, уход далеко закрывает', (tester) async {
    await open(tester);
    await place(tester, 'school-1-7', 1.3);
    await wheel(tester, 1.1, clicks: 3);
    await settle(tester);
    await tester.dragFrom(middle(tester), const Offset(-60, 0));
    await settle(tester);
    expect(view(tester).widget.indoor?.building.code, 'DEMO-1');
    await place(tester, 'sports', 1.0);
    await tester.dragFrom(middle(tester), const Offset(-80, 0));
    await settle(tester);
    expect(view(tester).widget.indoor, isNull);
  });

  testWidgets('полёт к выбранному и построенный маршрут сами здание не открывают и не закрывают', (tester) async {
    await open(tester);
    await tester.enterText(find.byType(TextField), 'спортивное ядро');
    await settle(tester, 3);
    await tester.tap(find.widgetWithText(ListTile, 'Спортивное ядро').first);
    await settle(tester, 16);
    expect(view(tester).widget.indoor, isNull);
    expect(view(tester).opening, 0);
    await tester.pumpWidget(const SizedBox());

    await pumpApp(tester, const CampusMapScreen(roomId: 'room-DEMO-1-205'), reply: reply);
    await settle(tester);
    await tester.tap(find.text('Маршрут'));
    await settle(tester);
    await tester.enterText(find.byType(TextField), '101');
    await settle(tester, 3);
    await tester.tap(find.byType(ListTile).first);
    await settle(tester);
    expect(find.byType(RoutePanel), findsOneWidget);
    await wheel(tester, .9, clicks: 25);
    await settle(tester);
    expect(view(tester).widget.indoor, isNotNull);
  });

  testWidgets('без анимаций здание открывается сразу, без промежуточных видов', (tester) async {
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await open(tester);
    await place(tester, 'school-1-7', 1.05);
    for (var i = 0; i < 5; i++) {
      await wheel(tester, 1.1);
      expect([0.0, 1.0], contains(view(tester).opening));
    }
    expect(view(tester).opening, 1);
    expect(find.byType(IndoorBar), findsOneWidget);
  });
}
