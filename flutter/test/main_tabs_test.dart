import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/main.dart';
import 'package:primakov_app/screens/main/profile_screen.dart';
import 'package:primakov_app/screens/main/schedule_screen.dart';
import 'package:primakov_app/screens/main/services_screen.dart';

import 'helpers/app_screens.dart';

void main() {
  setUpAll(loadFonts);
  late List<String> paths;

  /// Приложение открыто на «Главной»; запросы копятся в [paths].
  Future<void> open(WidgetTester tester) async {
    paths = [];
    final server = installServer();
    await pumpApp(tester, const MainNavigator(), reply: (o) {
      paths.add(o.path);
      return server.reply(o);
    });
  }

  Future<void> tab(WidgetTester tester, String label) async {
    await tester.tap(find.descendant(of: find.byType(BottomNavigationBar), matching: find.text(label)));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
  }

  testWidgets('при входе строится и грузится только «Главная»', (tester) async {
    await open(tester);
    expect(find.byType(ScheduleScreen, skipOffstage: false), findsNothing);
    expect(find.byType(ServicesScreen, skipOffstage: false), findsNothing);
    expect(find.byType(ProfileScreen, skipOffstage: false), findsNothing);
    expect(paths.where((p) => p.startsWith('/users/me')), isEmpty);
    expect(paths.toSet().length, paths.length, reason: 'повторные запросы: $paths');
  });

  testWidgets('вкладка переключается сразу после касания', (tester) async {
    await open(tester);
    await tester.tap(find.descendant(of: find.byType(BottomNavigationBar), matching: find.text('Сервисы')));
    await tester.pump();
    expect(find.byType(ServicesScreen), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets('открытая вкладка сохраняет состояние и повторно не грузится', (tester) async {
    await open(tester);
    await tab(tester, 'Сервисы');
    await tester.enterText(find.descendant(of: find.byType(ServicesScreen), matching: find.byType(TextField)), 'иванов');
    await tester.pump(const Duration(seconds: 1));
    await tab(tester, 'Профиль');
    final before = paths.length;
    await tab(tester, 'Сервисы');
    await tab(tester, 'Профиль');
    expect(paths.length, before);
    await tab(tester, 'Сервисы');
    expect(find.text('иванов'), findsOneWidget);
  });

  testWidgets('анимации скрытой вкладки остановлены', (tester) async {
    await open(tester);
    await tab(tester, 'Расписание');
    expect(TickerMode.of(tester.element(find.byType(ScheduleScreen))), isTrue);
    await tab(tester, 'Главная');
    expect(TickerMode.of(tester.element(find.byType(ScheduleScreen, skipOffstage: false))), isFalse);
  });
}
