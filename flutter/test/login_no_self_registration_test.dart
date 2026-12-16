import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/screens/auth/login_screen.dart';

// ACC-01: самостоятельной регистрации нет — экран входа подсказывает, что аккаунт выдаёт гимназия.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('экран входа без кнопки регистрации, с подсказкой про выдачу аккаунта', (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(const ProviderScope(
      child: MaterialApp(
        locale: Locale('ru', 'RU'),
        localizationsDelegates: [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: [Locale('ru', 'RU'), Locale('en', 'US')],
        home: LoginScreen(),
      ),
    ));
    await tester.pump();

    final loc = AppLocalizations(const Locale('ru', 'RU'));
    expect(find.text(loc.accountIssuedBySchool), findsOneWidget);
    expect(find.text(loc.registerButton), findsNothing);
  });

  // FL-02: пароль не подставляется в форму — его вводит сам пользователь.
  testWidgets('поле пароля при открытии экрана пустое', (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(const ProviderScope(
      child: MaterialApp(
        locale: Locale('ru', 'RU'),
        localizationsDelegates: [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: [Locale('ru', 'RU'), Locale('en', 'US')],
        home: LoginScreen(),
      ),
    ));
    await tester.pump();

    final passwordField = tester.widget<TextField>(
      find.byWidgetPredicate((w) => w is TextField && w.obscureText),
    );
    expect(passwordField.controller?.text, isEmpty);
  });
}
