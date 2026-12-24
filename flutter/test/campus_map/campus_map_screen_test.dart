import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/app_theme.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/features/campus_map/ui/campus_object_card.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:primakov_app/screens/rooms_list_screen.dart';

import '../helpers/app_screens.dart';

void main() {
  setUpAll(loadFonts);

  CampusMapViewState view(WidgetTester tester) => tester.state(find.byType(CampusMapView));

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 15; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  /// Нажатие в центр крыши объекта там, где он сейчас на экране.
  Future<void> tapObject(WidgetTester tester, String id) async {
    final state = view(tester);
    final part = state.scene.partsOf(id).first;
    await tester.tapAt(state.camera.toScreen(part.roof.reduce((a, b) => a + b) / part.roof.length.toDouble()));
    await tester.pump(kDoubleTapTimeout + const Duration(milliseconds: 20));
    await settle(tester);
  }

  Finder card(String title) => find.descendant(of: find.byType(CampusObjectCard), matching: find.text(title));

  testWidgets('нажатие на здание приближает его и открывает карточку, закрытие возвращает общий вид', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    final home = view(tester).camera.zoom;

    await tapObject(tester, 'sports');
    expect(card('Спортивное ядро'), findsOneWidget);
    expect(find.textContaining('Бассейн · '), findsOneWidget);
    expect(view(tester).camera.zoom, greaterThan(home * 1.3));

    // Здание целиком между поиском и карточкой
    final state = view(tester);
    final box = state.scene.boundsOfObject('sports');
    final top = state.camera.toScreen(box.topLeft), bottom = state.camera.toScreen(box.bottomRight);
    expect(top.dy, greaterThanOrEqualTo(tester.getBottomLeft(find.byType(TextField)).dy));
    expect(bottom.dy, lessThanOrEqualTo(tester.getTopLeft(find.byType(CampusObjectCard)).dy));

    await tester.tap(find.byTooltip('Закрыть'));
    await settle(tester);
    expect(find.byType(CampusObjectCard), findsNothing);
    expect(view(tester).camera.zoom, closeTo(home, .01));
  });

  testWidgets('нажатия точны после масштаба и сдвига', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    view(tester).camera
      ..zoomAt(const Offset(200, 300), 2.2)
      ..panBy(const Offset(30, 60));
    await tester.pump();
    for (final id in ['vzlet-2', 'stadium', 'teachers', 'boarding-3']) {
      view(tester).camera.pose = view(tester).camera.poseFor(view(tester).scene.boundsOfObject(id), padding: const EdgeInsets.all(90));
      await tester.pump();
      await tapObject(tester, id);
      expect(tester.widget<CampusObjectCard>(find.byType(CampusObjectCard)).object.id, id);
      await tester.tap(find.byTooltip('Закрыть'));
      await settle(tester);
    }
  });

  testWidgets('издалека выбирается корпус целиком, второе нажатие уточняет блок, из блока можно вернуться', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await tapObject(tester, 'science');
    expect(card('Учебный корпус 8–11 классов'), findsOneWidget);
    await tapObject(tester, 'science');
    expect(card('Блок «Наука»'), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Учебный корпус 8–11 классов'));
    await settle(tester);
    expect(card('Учебный корпус 8–11 классов'), findsOneWidget);
    expect(find.byType(CampusObjectCard), findsOneWidget);
  });

  testWidgets('нажатие мимо снимает выбор', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await tapObject(tester, 'vzlet-1');
    expect(find.byType(CampusObjectCard), findsOneWidget);
    final state = view(tester);
    state.camera.pose = state.camera.homePose;
    await tester.pump();
    await tester.tapAt(const Offset(20, 420));
    await tester.pump(kDoubleTapTimeout);
    await settle(tester);
    expect(find.byType(CampusObjectCard), findsNothing);
  });

  testWidgets('быстрая смена объектов не роняет экран', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await tapObject(tester, 'science');
    for (final name in ['Искусство', 'Учебный корпус 8–11 классов', 'Наука', 'Учебный корпус 8–11 классов', 'Искусство']) {
      await tester.tap(find.descendant(of: find.byType(CampusObjectCard), matching: find.text(name)).last, warnIfMissed: false);
      // Переход ещё идёт (320 мс), но кнопка уже на экране
      await tester.pump(const Duration(milliseconds: 16));
      await tester.pump(const Duration(milliseconds: 200));
    }
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byType(CampusObjectCard), findsOneWidget);
  });

  testWidgets('поиск открывает объект, пустой результат объясняется', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await tester.enterText(find.byType(TextField), 'космодром');
    await settle(tester);
    expect(find.text('Ничего не нашлось'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'лаборат');
    await settle(tester);
    await tester.tap(find.widgetWithText(ListTile, 'Блок «Наука»'));
    await settle(tester);
    expect(card('Блок «Наука»'), findsOneWidget);
    expect(find.byType(ListTile), findsNothing);
  });

  testWidgets('английский язык: на экране нет кириллицы', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), lang: 'en');
    await tapObject(tester, 'science');
    expect(find.textContaining(RegExp('[А-Яа-я]')), findsNothing);
    expect(card('School building, grades 8–11'), findsOneWidget);
  });

  testWidgets('при ограничении анимаций камера переходит сразу', (tester) async {
    tester.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await pumpApp(tester, const CampusMapScreen());
    final before = view(tester).camera.zoom;
    await tester.tap(find.byTooltip('Приблизить'));
    await tester.pump();
    expect(view(tester).camera.zoom, closeTo(before * 1.7, .01));
    expect(tester.hasRunningAnimations && view(tester).camera.zoom == before, isFalse);
  });

  testWidgets('колесо мыши и щипок меняют масштаб, перетаскивание двигает', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), width: 1200);
    final camera = view(tester).camera;
    final before = camera.zoom;
    await tester.sendEventToBinding(const PointerScrollEvent(position: Offset(600, 400), scrollDelta: Offset(0, -300)));
    await tester.pump();
    expect(camera.zoom, greaterThan(before));

    final a = await tester.startGesture(const Offset(500, 400)), b = await tester.startGesture(const Offset(700, 400));
    final pinchFrom = camera.zoom;
    for (var i = 0; i < 8; i++) {
      await a.moveBy(const Offset(-10, 0));
      await b.moveBy(const Offset(10, 0));
      await tester.pump();
    }
    await a.up();
    await b.up();
    expect(camera.zoom, greaterThan(pinchFrom * 1.2));

    final center = camera.pose.center;
    await tester.dragFrom(const Offset(600, 400), const Offset(-120, 0));
    await tester.pump();
    expect(camera.pose.center.dx, greaterThan(center.dx));
    await settle(tester);
  });

  testWidgets('кнопки не накладываются на карточку и поиск ни на одной ширине', (tester) async {
    for (final width in [320.0, 390.0, 768.0, 1024.0, 1440.0]) {
      await pumpApp(tester, const CampusMapScreen(), width: width);
      await tapObject(tester, 'science');
      expect(tester.takeException(), isNull, reason: '$width');
      final cardBox = tester.getRect(find.byType(CampusObjectCard));
      for (final tip in [if (width >= 840) ...['Приблизить', 'Отдалить', 'Показать весь кампус'], 'Список кабинетов']) {
        expect(tester.getRect(find.byTooltip(tip)).overlaps(cardBox), isFalse, reason: '$width $tip');
      }
      expect(tester.getRect(find.byType(TextField)).overlaps(cardBox), isFalse, reason: '$width');
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('поворот экрана перестраивает карту и сохраняет выбор', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await tapObject(tester, 'stadium');
    final yaw = view(tester).scene.projection.yaw;
    tester.view.physicalSize = const Size(844, 390);
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(view(tester).scene.projection.yaw, isNot(yaw));
    expect(card('Стадион'), findsOneWidget);
  });

  testWidgets('карта открывается из «Сервисов», список кабинетов доступен с карты', (tester) async {
    await pumpApp(tester, const ServicesScreen(), width: 600);
    await tester.scrollUntilVisible(find.text('Карта'), 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('Карта'));
    await settle(tester);
    expect(find.byType(CampusMapScreen), findsOneWidget);
    await tester.tap(find.byTooltip('Список кабинетов'));
    await settle(tester);
    expect(find.byType(RoomsListScreen), findsOneWidget);
  });

  testWidgets('тёмная тема открывается без ошибок', (tester) async {
    await pumpApp(tester, const CampusMapScreen(), dark: true);
    expect(Theme.of(tester.element(find.byType(CampusMapView))).brightness, AppTheme.darkTheme.brightness);
    await tapObject(tester, 'school-1-7');
    expect(tester.takeException(), isNull);
  });
}
