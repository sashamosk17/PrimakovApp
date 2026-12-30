import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/app_screens.dart';

const _titles = {
  'Учёба', 'Успеваемость', 'Расписание', 'Анкеты', 'Рейтинги', 'Мои показатели', 'Мои результаты', //
  'Жизнь в школе', 'Столовая', 'Карта', 'Пансион', 'Кубок Домов',
  'Обращения и новости', 'Заявки', 'Объявления',
};

void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> pumpServices(WidgetTester tester, {String role = 'STUDENT', double width = 390, String lang = 'ru'}) async {
    await pumpApp(tester, const ServicesScreen(), role: role, width: width, lang: lang);
    // Высокий экран: видны все разделы сразу
    tester.view.physicalSize = Size(width, 2400);
    await tester.pumpAndSettle();
  }

  /// Заголовки и плитки в том порядке, в котором их читают: раздел за разделом.
  List<String> order(WidgetTester tester) => [
        for (final text in tester.widgetList<Text>(find.byType(Text)))
          if (_titles.contains(text.data)) text.data!
      ];

  for (final (role, study, life) in [
    ('STUDENT', ['Успеваемость', 'Расписание', 'Анкеты', 'Рейтинги'], ['Столовая', 'Карта', 'Пансион', 'Кубок Домов']),
    ('TEACHER', ['Расписание', 'Мои показатели', 'Мои результаты'], ['Столовая', 'Карта', 'Кубок Домов']),
    ('STAFF', ['Расписание'], ['Столовая', 'Карта', 'Кубок Домов']),
    ('ADMIN', ['Успеваемость', 'Расписание', 'Рейтинги'], ['Столовая', 'Карта', 'Кубок Домов']),
  ]) {
    testWidgets('плитки сгруппированы по смыслу: $role', (tester) async {
      await pumpServices(tester, role: role);

      expect(order(tester), ['Учёба', ...study, 'Жизнь в школе', ...life, 'Обращения и новости', 'Заявки', 'Объявления']);
      expect(find.text('Все сервисы'), findsNothing);
    });
  }

  testWidgets('названия разделов — заголовки для диктора', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpServices(tester);

    for (final title in ['Учёба', 'Жизнь в школе', 'Обращения и новости']) {
      expect(tester.getSemantics(find.text(title)), isSemantics(label: title, isHeader: true));
    }
    semantics.dispose();
  });

  testWidgets('названия разделов на английском', (tester) async {
    await pumpServices(tester, lang: 'en');

    for (final title in ['Study', 'School life', 'Requests and news']) {
      expect(find.text(title), findsOneWidget);
    }
  });

  for (final (width, columns) in [(320.0, 2), (390.0, 2), (719.0, 2), (720.0, 4), (1440.0, 4)]) {
    testWidgets('колонок при ширине $width: $columns', (tester) async {
      await pumpServices(tester, width: width);

      final lefts = {
        for (final title in ['Успеваемость', 'Расписание', 'Анкеты', 'Рейтинги']) tester.getTopLeft(find.text(title)).dx.round()
      };
      expect(lefts, hasLength(columns));
      expect(tester.takeException(), isNull);
    });
  }

  for (final scale in [1.0, 1.3, 1.5]) {
    testWidgets('на 720 dp при шрифте $scale «Успеваемость» не рвётся', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await pumpServices(tester, width: 720);

      expect(tester.getSize(find.text('Успеваемость')).height, lessThan(30 * scale));
    });
  }
}
