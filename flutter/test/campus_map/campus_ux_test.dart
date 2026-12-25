import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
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

  Future<void> search(WidgetTester tester, String query) async {
    await tester.enterText(find.byType(TextField), query);
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await settle(tester);
  }

  String shown(WidgetTester tester) => tester.widget<CampusObjectCard>(find.byType(CampusObjectCard)).object.id;

  testWidgets('«Найти» на клавиатуре открывает лучший результат, пустой запрос не закрывает поиск', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await search(tester, 'садик');
    expect(shown(tester), 'preschool');
    await search(tester, 'космодром');
    expect(find.text('Ничего не нашлось'), findsOneWidget);
  });

  testWidgets('поиск уже открытого объекта возвращает к нему, если карту увели', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await search(tester, 'стадион');
    final focused = view(tester).camera.pose;
    await tester.dragFrom(const Offset(200, 300), const Offset(0, -150));
    await settle(tester);
    expect((view(tester).camera.pose.center - focused.center).distance, greaterThan(5));
    await search(tester, 'стадион');
    expect((view(tester).camera.pose.center - focused.center).distance, lessThan(.5));
  });

  testWidgets('карточку можно смахнуть вниз, короткий сдвиг возвращает её на место', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await search(tester, 'стадион');
    final title = find.descendant(of: find.byType(CampusObjectCard), matching: find.text('Стадион'));
    final before = tester.getTopLeft(title);
    await tester.timedDrag(title, const Offset(0, 40), const Duration(milliseconds: 600));
    await settle(tester);
    expect(tester.getTopLeft(title), before);
    await tester.timedDrag(title, const Offset(0, 110), const Duration(milliseconds: 600));
    await settle(tester);
    expect(find.byType(CampusObjectCard), findsNothing);
  });

  testWidgets('в результатах видно, что совпало внутри объекта', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await tester.enterText(find.byType(TextField), 'лаборат');
    await settle(tester);
    expect(find.textContaining('Лаборатории · '), findsOneWidget);
  });

  testWidgets('подписи доступны программам чтения с экрана как кнопки', (tester) async {
    final handle = tester.ensureSemantics();
    await pumpApp(tester, const CampusMapScreen());
    await settle(tester);
    final node = find.semantics.byLabel('Стадион');
    expect(node, findsOne);
    tester.semantics.tap(node);
    await settle(tester);
    expect(shown(tester), 'stadium');
    handle.dispose();
  });

  for (final width in [320.0, 360.0, 390.0, 430.0]) {
    testWidgets('ширина $width: обе темы, RU/EN, крупный текст — без переполнений', (tester) async {
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      for (final (dark, lang, scale) in [(false, 'ru', 1.0), (true, 'en', 1.0), (false, 'en', 2.0), (true, 'ru', 2.0)]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        await pumpApp(tester, const CampusMapScreen(), width: width, dark: dark, lang: lang);
        await settle(tester);
        expect(view(tester).labelIds, containsAll(['school-1-7', 'school-8-11']), reason: '$lang $scale');
        await search(tester, lang == 'ru' ? 'старшая школа' : 'high school');
        expect(shown(tester), 'school-8-11');
        final cardBox = tester.getRect(find.byType(CampusObjectCard));
        final overview = find.byTooltip(lang == 'ru' ? 'Показать весь кампус' : 'Show the whole campus');
        expect(tester.getRect(overview).overlaps(cardBox), isFalse);
        expect(tester.getRect(find.byType(TextField)).overlaps(cardBox), isFalse);
        expect(tester.takeException(), isNull, reason: '$lang $scale');
        await tester.pumpWidget(const SizedBox());
      }
    });
  }

  testWidgets('шрифт 3.0 на маленьком экране не ломает карточку и список', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 3;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await pumpApp(tester, const CampusMapScreen(), width: 320);
    tester.view.physicalSize = const Size(320, 568);
    await search(tester, 'старшая школа');
    expect(tester.takeException(), isNull);
    expect(shown(tester), 'school-8-11');
    await tester.enterText(find.byType(TextField), 'зал');
    await settle(tester);
    expect(tester.getRect(find.byType(ListTile).first).top, greaterThanOrEqualTo(tester.getRect(find.byType(TextField)).bottom));
    expect(tester.takeException(), isNull);
  });

  testWidgets('наполнение объекта — текст, а не ложные кнопки', (tester) async {
    await pumpApp(tester, const CampusMapScreen());
    await search(tester, 'фок');
    expect(find.text('Внутри'), findsOneWidget);
    expect(find.textContaining('Бассейн · '), findsOneWidget);
  });
}
