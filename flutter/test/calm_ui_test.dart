import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/config/app_colors.dart';
import 'package:primakov_app/config/app_theme.dart';
import 'package:primakov_app/main.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/app_screens.dart';

/// FL-68: вокруг карточек и кнопок нет свечения, анимации обычные для системы.
void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  /// Тень остаётся только у того, что лежит поверх экрана, — у нижней панели.
  final floating = [...AppColors.floatingShadow, ...AppColors.darkFloatingShadow];

  List<String> glows(WidgetTester tester) => [
        for (final box in tester.renderObjectList(find.byType(DecoratedBox, skipOffstage: false)).whereType<RenderDecoratedBox>())
          if (box.decoration case BoxDecoration(:final boxShadow?))
            for (final shadow in boxShadow)
              if (!floating.contains(shadow)) '$shadow',
        for (final shape in tester.widgetList<Material>(find.byType(Material, skipOffstage: false)))
          if (shape.elevation > 0 && shape.shadowColor?.a != 0) 'elevation ${shape.elevation}',
      ];

  for (final MapEntry(key: name, value: build) in screens.entries) {
    // Кнопки и панели карты лежат поверх сцены: тень отделяет их от неё
    if (name == 'карта') continue;
    for (final dark in [false, true]) {
      testWidgets('$name, ${dark ? 'тёмная' : 'светлая'} тема: свечений нет', (tester) async {
        await pumpApp(tester, build(), dark: dark, signedIn: name != 'вход');
        expect(glows(tester), isEmpty);
      });
    }
  }

  test('нажатие на Android — волна без белых искр, их видно в тёмной теме', () {
    for (final theme in [AppTheme.lightTheme, AppTheme.darkTheme]) {
      expect(theme.splashFactory, InkRipple.splashFactory);
    }
  });

  testWidgets('«Сервисы» открываются сразу целиком, нижняя панель не пружинит', (tester) async {
    await pumpApp(tester, const MainNavigator(), dark: true);
    final bar = find.byType(BottomNavigationBar);
    final before = tester.getRect(bar);
    await tester.tap(find.descendant(of: bar, matching: find.text('Сервисы')));
    await tester.pump();
    final tile = find.descendant(of: find.byType(ServicesScreen), matching: find.text('Карта'));
    final place = tester.getRect(tile);
    await tester.pump(const Duration(milliseconds: 100));
    expect(tester.getRect(bar), before);
    expect(tester.getRect(tile), place);
    await tester.pump(const Duration(seconds: 2));
    expect(tester.getRect(tile), place);
  });
}
