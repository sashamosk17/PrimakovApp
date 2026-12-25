import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/camera/campus_camera.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/features/campus_map/ui/campus_object_card.dart';

import '../helpers/app_screens.dart';

void main() {
  setUpAll(loadFonts);

  CampusMapViewState view(WidgetTester tester) => tester.state(find.byType(CampusMapView));

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 20; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> tapObject(WidgetTester tester, String id) async {
    final state = view(tester);
    final part = state.scene.partsOf(id).first;
    await tester.tapAt(state.camera.toScreen(part.roof.reduce((a, b) => a + b) / part.roof.length.toDouble()));
    await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
    await settle(tester);
  }

  /// Своё положение, не общий вид: рядом с «Взлётом».
  Future<CameraPose> start(WidgetTester tester, {double width = 390}) async {
    await pumpApp(tester, const CampusMapScreen(), width: width);
    await settle(tester);
    final camera = view(tester).camera;
    camera.pose = CameraPose(view(tester).scene.boundsOfObject('vzlet-1').center, camera.homePose.zoom * 1.6);
    await settle(tester);
    return camera.pose;
  }

  void expectPose(WidgetTester tester, CameraPose pose, {String? reason}) {
    final now = view(tester).camera.pose;
    expect(now.zoom, closeTo(pose.zoom, .01), reason: reason);
    expect((now.center - pose.center).distance, lessThan(.5), reason: reason);
  }

  Future<void> close(WidgetTester tester) async {
    await tester.tap(find.byTooltip('Закрыть'));
    await settle(tester);
  }

  testWidgets('закрытие карточки возвращает прежнее положение, а не общий вид', (tester) async {
    final before = await start(tester);
    await tapObject(tester, 'vzlet-1');
    expect(view(tester).camera.zoom, isNot(closeTo(before.zoom, .05)));
    await close(tester);
    expectPose(tester, before);
  });

  testWidgets('после нескольких выборов подряд возвращаемся туда, откуда начали', (tester) async {
    final before = await start(tester);
    await tapObject(tester, 'vzlet-1');
    await tester.enterText(find.byType(TextField), 'стадион');
    await settle(tester);
    await tester.tap(find.widgetWithText(ListTile, 'Стадион'));
    await settle(tester);
    expect(tester.widget<CampusObjectCard>(find.byType(CampusObjectCard)).object.id, 'stadium');
    await close(tester);
    expectPose(tester, before);
  });

  testWidgets('если карту сдвинули рукой, закрытие карточки её не трогает', (tester) async {
    await start(tester);
    await tapObject(tester, 'vzlet-1');
    await tester.dragFrom(const Offset(200, 300), const Offset(-60, 40));
    await settle(tester);
    final moved = view(tester).camera.pose;
    await close(tester);
    expectPose(tester, moved);
  });

  testWidgets('выбор после ручного сдвига запоминает новое положение', (tester) async {
    await start(tester);
    await tapObject(tester, 'vzlet-1');
    await tester.dragFrom(const Offset(200, 300), const Offset(-30, 30));
    await settle(tester);
    final moved = view(tester).camera.pose;
    await tester.enterText(find.byType(TextField), 'стадион');
    await settle(tester);
    await tester.tap(find.widgetWithText(ListTile, 'Стадион'));
    await settle(tester);
    await close(tester);
    expectPose(tester, moved);
  });

  testWidgets('кнопка общего вида работает и при открытой карточке, прежнее положение забывается', (tester) async {
    for (final width in [390.0, 1200.0]) {
      await start(tester, width: width);
      await tapObject(tester, 'vzlet-1');
      await tester.tap(find.byTooltip('Показать весь кампус'));
      await settle(tester);
      expect(find.byType(CampusObjectCard), findsNothing);
      expectPose(tester, view(tester).camera.homePose, reason: '$width');
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('системная кнопка «назад»: поиск, затем карточка, затем выход', (tester) async {
    final before = await start(tester);
    await tapObject(tester, 'vzlet-1');
    await tester.tap(find.byType(TextField));
    await settle(tester);
    await tester.binding.handlePopRoute();
    await settle(tester);
    expect(find.byType(ListTile), findsNothing);
    expect(find.byType(CampusObjectCard), findsOneWidget);
    await tester.binding.handlePopRoute();
    await settle(tester);
    expect(find.byType(CampusObjectCard), findsNothing);
    expectPose(tester, before);
  });

  testWidgets('жест прерывает полёт камеры, карта остаётся под пальцем', (tester) async {
    await start(tester);
    await tester.tap(find.byTooltip('Показать весь кампус'));
    await tester.pump(const Duration(milliseconds: 16));
    await tester.pump(const Duration(milliseconds: 120));
    final finger = await tester.startGesture(const Offset(200, 400));
    await finger.moveBy(const Offset(0, 40));
    await tester.pump();
    final held = view(tester).camera.pose;
    // Плитки готовятся по нескольку за кадр: им нужны кадры, а не время
    for (var i = 0; i < 60; i++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    expectPose(tester, held);
    await finger.up();
    await settle(tester);
    expect(tester.takeException(), isNull);
  });

  testWidgets('поворот экрана сохраняет место на карте, а общий вид остаётся общим', (tester) async {
    await start(tester);
    Offset ground() => view(tester).scene.projection.unprojectGround(view(tester).camera.pose.center);
    final before = ground();
    tester.view.physicalSize = const Size(844, 390);
    await settle(tester);
    expect((ground() - before).distance, lessThan(60));

    view(tester).showAll();
    await settle(tester);
    tester.view.physicalSize = const Size(390, 844);
    await settle(tester);
    expectPose(tester, view(tester).camera.homePose);
  });

  testWidgets('поворот при открытой карточке: после закрытия возвращаемся к тому же месту', (tester) async {
    await start(tester);
    final before = view(tester).scene.projection.unprojectGround(view(tester).camera.pose.center);
    await tapObject(tester, 'stadium');
    tester.view.physicalSize = const Size(844, 390);
    await settle(tester);
    expect(find.byType(CampusObjectCard), findsOneWidget);
    await close(tester);
    final state = view(tester);
    expect((state.scene.projection.unprojectGround(state.camera.pose.center) - before).distance, lessThan(60));
  });

  testWidgets('подписи можно скрыть и вернуть', (tester) async {
    await start(tester);
    expect(view(tester).labelIds, isNotEmpty);
    await tester.tap(find.byTooltip('Скрыть подписи'));
    await settle(tester);
    expect(view(tester).labelIds, isEmpty);
    await tester.tap(find.byTooltip('Показать подписи'));
    await settle(tester);
    expect(view(tester).labelIds, isNotEmpty);
  });

  testWidgets('подписи не заходят под поиск, кнопки и карточку при крупном шрифте', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 1.6;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final width in [320.0, 390.0, 1200.0]) {
      await pumpApp(tester, const CampusMapScreen(), width: width);
      await settle(tester);
      void check(String when) {
        final busy = [
          tester.getRect(find.byType(TextField)),
          for (final tip in ['Приблизить', 'Показать весь кампус'])
            if (find.byTooltip(tip).evaluate().isNotEmpty) tester.getRect(find.byTooltip(tip)),
          if (find.byType(CampusObjectCard).evaluate().isNotEmpty) tester.getRect(find.byType(CampusObjectCard)),
        ];
        for (final r in view(tester).labelRects) {
          for (final b in busy) {
            expect(r.overlaps(b), isFalse, reason: '$width $when $r $b');
          }
        }
      }

      check('общий вид');
      await tapObject(tester, 'sports');
      check('карточка');
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('клавиатура не двигает карту и не обрывает полёт к найденному', (tester) async {
    const bar = FakeViewPadding(bottom: 34);
    addTearDown(tester.view.reset);
    await start(tester);
    tester.view
      ..viewPadding = bar
      ..padding = bar;
    await settle(tester);
    await tapObject(tester, 'vzlet-1');
    await tester.dragFrom(const Offset(200, 300), const Offset(-60, 40));
    await settle(tester);
    final moved = view(tester).camera.pose;
    await tester.enterText(find.byType(TextField), 'стадион');
    tester.view
      ..viewInsets = const FakeViewPadding(bottom: 300)
      ..padding = FakeViewPadding.zero;
    await settle(tester);
    expectPose(tester, moved, reason: 'клавиатура открыта');

    await tester.tap(find.widgetWithText(ListTile, 'Стадион'));
    await tester.pump();
    for (final left in [20.0, 10.0, 0.0]) {
      tester.view
        ..viewInsets = FakeViewPadding(bottom: left)
        ..padding = FakeViewPadding(bottom: 34 - left);
      await tester.pump(const Duration(milliseconds: 16));
    }
    final early = view(tester).camera.pose;
    await settle(tester);
    expect((view(tester).camera.pose.center - early.center).distance, greaterThan(5), reason: 'полёт продолжается, а не прыгает в конец');
  });

  testWidgets('поворот и крупный шрифт не уводят карту, сдвинутую рукой при открытой карточке', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await start(tester);
    await tapObject(tester, 'stadium');
    await tester.dragFrom(const Offset(200, 300), const Offset(60, -120));
    await settle(tester);
    Offset ground() => view(tester).scene.projection.unprojectGround(view(tester).camera.pose.center);
    final before = ground();
    final zoom = view(tester).camera.zoom;
    tester.platformDispatcher.textScaleFactorTestValue = 1.4;
    await settle(tester);
    expect((ground() - before).distance, lessThan(1), reason: 'шрифт');
    tester.view.physicalSize = const Size(640, 360);
    await settle(tester);
    expect(view(tester).camera.zoom, closeTo(zoom, .01));
    expect((ground() - before).distance, lessThan(25), reason: 'поворот');
  });

  testWidgets('повторный выбор того же объекта запоминает, куда карту сдвинули', (tester) async {
    await start(tester);
    Future<void> find_() async {
      await tester.enterText(find.byType(TextField), 'стадион');
      await settle(tester);
      await tester.tap(find.widgetWithText(ListTile, 'Стадион'));
      await settle(tester);
    }

    await find_();
    await tester.dragFrom(const Offset(200, 300), const Offset(-40, -100));
    await settle(tester);
    final moved = view(tester).camera.pose;
    await find_();
    await close(tester);
    expectPose(tester, moved);
  });

  testWidgets('карточка на телефоне появляется и уходит плавно', (tester) async {
    await start(tester);
    final part = view(tester).scene.partsOf('vzlet-1').first;
    await tester.tapAt(view(tester).camera.toScreen(part.roof.reduce((a, b) => a + b) / part.roof.length.toDouble()));
    await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
    await tester.pump(const Duration(milliseconds: 40));
    double opacity() => tester
        .widgetList<FadeTransition>(find.ancestor(of: find.byType(CampusObjectCard), matching: find.byType(FadeTransition)))
        .map((f) => f.opacity.value)
        .reduce((a, b) => a * b);
    expect(opacity(), lessThan(.9));
    await settle(tester);
    expect(opacity(), 1);
    await tester.tap(find.byTooltip('Закрыть'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 40));
    expect(find.byType(CampusObjectCard), findsOneWidget);
    await settle(tester);
    expect(find.byType(CampusObjectCard), findsNothing);
  });

  testWidgets('инерция заканчивается, когда движения уже не видно', (tester) async {
    await start(tester);
    await tester.flingFrom(const Offset(200, 300), const Offset(-120, 40), 1500);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 1400));
    // Плитки готовятся по нескольку за кадр: им нужны кадры, а не время
    for (var i = 0; i < 60; i++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    expect(tester.hasRunningAnimations, isFalse, reason: 'камера ползёт на доли точки и заставляет рисовать кадры');
  });
}
