import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/screens/main/change_password_screen.dart';
import 'package:primakov_app/utils/password_policy.dart';

// ACC-01: учётку выдаёт гимназия с временным паролем — при первом входе его нужно сменить.
void main() {
  group('passwordPolicyViolation — те же правила, что на сервере', () {
    test('надёжный пароль проходит', () {
      expect(passwordPolicyViolation('Primakov2026'), isNull);
    });

    test('нарушения возвращают ключ локализации', () {
      expect(passwordPolicyViolation('Short1Aa'), 'passwordTooShort');
      expect(passwordPolicyViolation('lowercase123'), 'passwordNeedsUppercase');
      expect(passwordPolicyViolation('UPPERCASE123'), 'passwordNeedsLowercase');
      expect(passwordPolicyViolation('NoDigitsHere'), 'passwordNeedsDigit');
      expect(passwordPolicyViolation('Aa1${'x' * 70}'), 'passwordTooLong');
    });
  });

  group('User.mustChangePassword', () {
    test('читается из ответа API', () {
      final user = User.fromJson({'id': 'u1', 'role': 'STUDENT', 'mustChangePassword': true});
      expect(user.mustChangePassword, isTrue);
    });

    test('по умолчанию false — старый сервер поле не присылает', () {
      final user = User.fromJson({'id': 'u1', 'role': 'STUDENT'});
      expect(user.mustChangePassword, isFalse);
      expect(user.copyWith(firstName: 'Иван').mustChangePassword, isFalse);
    });
  });

  group('Экран обязательной смены пароля', () {
    setUp(() => SharedPreferences.setMockInitialValues({}));

    Future<void> pumpForced(WidgetTester tester, {String? temporaryPassword}) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ProviderScope(
        child: MaterialApp(
          locale: const Locale('ru', 'RU'),
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: const [Locale('ru', 'RU'), Locale('en', 'US')],
          home: ChangePasswordScreen(forced: true, temporaryPassword: temporaryPassword),
        ),
      ));
      await tester.pump();
    }

    final loc = AppLocalizations(const Locale('ru', 'RU'));

    testWidgets('объясняет причину, не даёт уйти назад и предлагает выйти', (tester) async {
      await pumpForced(tester, temporaryPassword: 'TempPass2026');

      expect(find.text(loc.forcedPasswordChangeTitle), findsOneWidget);
      expect(find.text(loc.forcedPasswordChangeHint), findsOneWidget);
      expect(find.byType(BackButton), findsNothing);
      expect(find.text(loc.logout), findsOneWidget);
    });

    testWidgets('временный пароль из входа повторно не спрашивается', (tester) async {
      await pumpForced(tester, temporaryPassword: 'TempPass2026');
      expect(find.text(loc.currentPassword), findsNothing);
    });

    testWidgets('после перезапуска приложения текущий пароль спрашивается', (tester) async {
      await pumpForced(tester);
      expect(find.text(loc.currentPassword), findsOneWidget);
    });

    testWidgets('слабый новый пароль не отправляется — показана подсказка', (tester) async {
      await pumpForced(tester, temporaryPassword: 'TempPass2026');

      await tester.enterText(find.byKey(const Key('newPasswordField')), 'weakpass');
      await tester.enterText(find.byKey(const Key('confirmPasswordField')), 'weakpass');
      await tester.tap(find.byKey(const Key('changePasswordSubmit')));
      await tester.pump();

      expect(find.text(loc.passwordTooShort), findsOneWidget);
    });
  });
}
