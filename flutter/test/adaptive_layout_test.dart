import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/main.dart';
import 'package:primakov_app/screens/auth/login_screen.dart';
import 'package:primakov_app/screens/canteen_menu_screen.dart';
import 'package:primakov_app/screens/requests/requests_screen.dart';
import 'package:primakov_app/screens/main/schedule_screen.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:primakov_app/screens/teacher_ratings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/app_screens.dart';

void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('ширина (FL-31)', () {
    const subject = 'Вероятность и статистика, углублённый курс';

    testWidgets('название урока занимает две строки', (tester) async {
      await pumpApp(tester, const ScheduleScreen(), width: 360);

      final title = tester.widget<Text>(find.text(subject).first);
      expect(title.maxLines, 2);
      expect(tester.getSize(find.text(subject).first).height, greaterThan(30));
    });

    for (final role in ['STUDENT', 'STAFF']) {
      testWidgets('на ПК главная и расписание не растянуты: $role', (tester) async {
        await pumpApp(tester, const MainNavigator(), role: role, width: 1440);
        final home = tester.getRect(find.byType(InkWell).at(1));
        expect(home.left, greaterThan(300));
        expect(home.right, lessThan(1140));

        await pumpApp(tester, const ScheduleScreen(), role: role, width: 1440);
        final lesson = tester.getRect(find.text(subject).first);
        expect(lesson.left, greaterThan(340));
      });
    }

    testWidgets('плитки сервисов: две колонки на телефоне, больше на ПК, слово не рвётся', (tester) async {
      double top(String text) => tester.getTopLeft(find.text(text)).dy;

      await pumpApp(tester, const ServicesScreen(), width: 320);
      // Подпись плитки занимает одну или две строки, поэтому в ряду заголовки чуть смещены
      expect(top('Заявки'), closeTo(top('Столовая'), 30));
      expect(top('Расписание'), greaterThan(top('Заявки') + 100));
      await tester.scrollUntilVisible(find.text('Успеваемость'), 200, scrollable: find.byType(Scrollable).last);
      expect(tester.getSize(find.text('Успеваемость')).height, lessThan(30));
      await tester.pumpWidget(const SizedBox());

      await pumpApp(tester, const ServicesScreen(), width: 1440);
      expect(top('Расписание'), closeTo(top('Заявки'), 30));
    });
  });

  group('вход (FL-61)', () {
    for (final width in [800.0, 1400.0]) {
      testWidgets('на планшете форма по центру и не шире 420: $width', (tester) async {
        await pumpApp(tester, const LoginScreen(), signedIn: false, width: width);

        for (final box in [find.byType(TextField).first, find.byType(TextField).last, find.byType(ElevatedButton)]) {
          final rect = tester.getRect(box);
          expect(rect.width, 420);
          expect(rect.center.dx, closeTo(width / 2, 1));
        }
      });
    }

    testWidgets('на телефоне форма занимает ширину экрана', (tester) async {
      await pumpApp(tester, const LoginScreen(), signedIn: false);
      expect(tester.getSize(find.byType(ElevatedButton)).width, 390 - 48);
    });

    for (final (lang, scale) in [('ru', 1.0), ('en', 1.0), ('en', 2.0)]) {
      testWidgets('надпись на кнопке не обрезана: $lang, шрифт $scale', (tester) async {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await pumpApp(tester, const LoginScreen(), signedIn: false, lang: lang);

        final label = find.descendant(of: find.byType(ElevatedButton), matching: find.byType(RichText));
        final text = tester.renderObject<RenderParagraph>(label);
        expect(text.size.height, greaterThanOrEqualTo(text.getMaxIntrinsicHeight(text.size.width)));
        expect(tester.getSize(find.byType(ElevatedButton)).height, greaterThanOrEqualTo(52));
      });
    }
  });

  group('клавиатура (FL-32)', () {
    /// Экран 390×844, клавиатура занимает нижние 336.
    void openKeyboard(WidgetTester tester) {
      tester.view.viewInsets = const FakeViewPadding(bottom: 336);
    }

    testWidgets('вход: поле и кнопка над клавиатурой, «Готово» отправляет', (tester) async {
      await pumpApp(tester, const LoginScreen(), signedIn: false);
      await tester.tap(find.byType(TextField).last);
      openKeyboard(tester);
      await tester.pumpAndSettle();

      expect(tester.getRect(find.byType(TextField).last).top, greaterThan(0));
      expect(tester.getRect(find.byType(ElevatedButton)).bottom, lessThanOrEqualTo(844 - 336));

      expect(tester.widget<TextField>(find.byType(TextField).first).textInputAction, TextInputAction.next);
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pump();
      expect(find.text(AppLocalizations(const Locale('ru')).translate('fillAllFields')), findsOneWidget);
    });

    testWidgets('заявка: кнопка отправки видна сразу и над клавиатурой', (tester) async {
      await pumpApp(tester, const RequestsScreen(), width: 360);
      expect(tester.getRect(find.byType(ElevatedButton)).bottom, lessThanOrEqualTo(844));

      await tester.tap(find.byType(TextFormField).at(1));
      openKeyboard(tester);
      await tester.pumpAndSettle();

      expect(tester.getRect(find.byType(ElevatedButton)).bottom, lessThanOrEqualTo(844 - 336));
      expect(tester.getRect(find.byType(TextFormField).at(1)).top, greaterThan(56));
    });
  });

  group('диктор (FL-30)', () {
    testWidgets('столовая называет все приёмы пищи и выбранный', (tester) async {
      final handle = tester.ensureSemantics();
      await pumpApp(tester, const CanteenMenuScreen());

      for (final name in ['Завтрак', 'Обед', 'Перекус', 'Ужин']) {
        expect(find.bySemanticsLabel(name), findsWidgets);
      }
      expect(tester.getSemantics(find.bySemanticsLabel('Завтрак').first), isSemantics(isButton: true, hasSelectedState: true));
      handle.dispose();
    });

    testWidgets('рейтинг: у звёзд есть имя', (tester) async {
      await pumpApp(tester, const TeacherRatingsScreen());
      await tester.tap(find.byType(DropdownButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Петрова Анна').last);
      await tester.pumpAndSettle();

      expect(find.byTooltip('Оценка 3 из 5'), findsOneWidget);
    });
  });
}
