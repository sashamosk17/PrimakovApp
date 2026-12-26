import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/features/campus_map/ui/route_panel.dart';

import '../helpers/api_stub.dart';
import '../helpers/app_screens.dart';
import 'demo_package.dart';

/// Ученик на демо-планах корпусов A и B: от карты до маршрута.
void main() {
  setUpAll(loadFonts);
  final demo = DemoPackage();

  ResponseBody reply(RequestOptions o) {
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

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).hitTestable().first);
    await settle(tester);
  }

  Future<void> search(WidgetTester tester, String query, String result) async {
    await tester.enterText(find.byType(TextField), query);
    await settle(tester, 3);
    await tester.tap(find.widgetWithText(ListTile, result).first);
    await settle(tester);
  }

  testWidgets('столовая корпуса B: маршрут из кабинета корпуса A через внутренний переход', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await settle(tester);
    await tester.enterText(find.byType(TextField), 'столовая');
    await settle(tester, 3);
    await tester.tap(find.widgetWithText(ListTile, 'Столовая').first);
    await settle(tester);
    await tap(tester, 'Маршрут');
    expect(find.byType(RoutePanel), findsOneWidget);
    await search(tester, 'A101', '101, Кабинет языков');

    await tap(tester, 'Начать маршрут');
    expect(view(tester).floor!.plan.building, 'DEMO-1');
    expect(find.textContaining('Корпус B'), findsWidgets, reason: 'этап говорит, куда ведёт переход');
    await tap(tester, 'Дальше');
    expect(view(tester).floor!.plan.building, 'DEMO-3');
    expect(find.textContaining('Столовая'), findsWidgets);
    await tap(tester, 'Готово');
    expect(find.byType(RoutePanel), findsNothing);
  });

  testWidgets('корпус B открывается, на каждом этаже свои кабинеты, подписи не налезают', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), reply: reply);
    await settle(tester);
    await search(tester, '8–11', 'Учебный корпус 8–11 классов');
    await tap(tester, 'Внутри здания');
    for (final (level, key) in [(1, '110'), (2, '240'), (3, '320')]) {
      if (level > 1) {
        await tester.tap(find.bySemanticsLabel('$level этаж').hitTestable().last);
        await settle(tester);
      }
      final state = view(tester);
      expect((state.floor!.plan.building, state.floor!.plan.level), ('DEMO-3', level));
      expect(state.floor!.plan.space(key), isNotNull);
      // На общем виде подписаны только блоки, номера появляются вблизи
      state.camera.zoomAt(const Offset(195, 380), 8 / state.camera.zoom);
      await settle(tester, 2);
      final placed = state.floorLabels!.placedFor(state.camera);
      expect(placed, isNotEmpty);
      for (final (i, a) in placed.indexed) {
        for (final other in placed.skip(i + 1)) {
          expect(a.$2.overlaps(other.$2), isFalse, reason: '${a.$1} и ${other.$1}');
        }
      }
    }
  });
}
