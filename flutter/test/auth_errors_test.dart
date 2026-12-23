import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/screens/auth/login_screen.dart';
import 'package:primakov_app/screens/main/change_password_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';

/// Причина отказа понятна, текст исключения не показывается.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  void expectNoRawError() {
    for (final raw in ['Exception', 'Socket', 'Please', 'incorrect', 'Bad']) {
      expect(find.textContaining(raw), findsNothing);
    }
  }

  group('вход', () {
    Future<void> login(WidgetTester tester, StubReply reply, {String lang = 'ru'}) async {
      ApiStub.install(reply);
      await pumpScreen(tester, const LoginScreen(), lang: lang);
      await tester.enterText(find.byType(TextField).at(0), 'a@primakov.school');
      await tester.enterText(find.byType(TextField).at(1), 'Password12');
      await tester.tap(find.byType(ElevatedButton));
      await tester.pumpAndSettle();
      expectNoRawError();
    }

    testWidgets('429: сколько ждать — из Retry-After, округление вверх', (tester) async {
      await login(tester, (_) => errorReply(429, 'Slow down', headers: {'retry-after': ['841']}));
      expect(find.text('Вход временно закрыт: слишком много попыток. Повторите через 15 мин.'), findsOneWidget);
    });

    testWidgets('429 без заголовка: минуты из ответа сервера, EN', (tester) async {
      await login(tester, (_) => errorReply(429, 'Too many login attempts. Please try again in 5 minutes.'), lang: 'en');
      expect(find.text('Sign-in is temporarily closed: too many attempts. Try again in 5 min.'), findsOneWidget);
    });

    testWidgets('429 без срока не выдумывает минуты', (tester) async {
      await login(tester, (_) => errorReply(429, 'Too many requests. Please try again later.'));
      expect(find.text('Вход временно закрыт: слишком много попыток. Повторите позже.'), findsOneWidget);
    });

    testWidgets('неверный пароль и нет связи — разные сообщения', (tester) async {
      await login(tester, (_) => errorReply(401, 'Invalid credentials'));
      expect(find.text('Неверный email или пароль.'), findsOneWidget);
    });

    testWidgets('нет связи', (tester) async {
      await login(tester, offline);
      expect(find.text('Нет соединения с сервером. Проверьте интернет и повторите.'), findsOneWidget);
    });
  });

  group('смена пароля', () {
    Future<ApiStub> change(WidgetTester tester, StubReply reply, {String next = 'NewPassword1', String lang = 'ru'}) async {
      final stub = ApiStub.install(reply);
      await pumpScreen(tester, const ChangePasswordScreen(), lang: lang);
      await tester.enterText(find.byKey(const Key('currentPasswordField')), 'OldPassword1');
      await tester.enterText(find.byKey(const Key('newPasswordField')), next);
      await tester.enterText(find.byKey(const Key('confirmPasswordField')), next);
      await tester.tap(find.byKey(const Key('changePasswordSubmit')));
      await tester.pumpAndSettle();
      expectNoRawError();
      return stub;
    }

    testWidgets('неверный текущий пароль', (tester) async {
      await change(tester, (_) => errorReply(400, 'Current password is incorrect'));
      expect(find.text('Текущий пароль введён неверно.'), findsOneWidget);
    });

    testWidgets('новый совпадает с текущим: запрос не уходит', (tester) async {
      final stub = await change(tester, (_) => errorReply(400, 'x'), next: 'OldPassword1');
      expect(find.text('Новый пароль должен отличаться от текущего.'), findsOneWidget);
      expect(stub.requests, isEmpty);
    });

    testWidgets('429', (tester) async {
      await change(tester, (_) => errorReply(429, 'Too many', headers: {'retry-after': ['60']}), lang: 'en');
      expect(find.text('Too many attempts. Try again in 1 min.'), findsOneWidget);
    });

    testWidgets('нет связи', (tester) async {
      await change(tester, offline);
      expect(find.text('Нет соединения с сервером. Проверьте интернет и повторите.'), findsOneWidget);
    });

    testWidgets('остальное', (tester) async {
      await change(tester, (_) => errorReply(500, 'Bad things'));
      expect(find.text('Не удалось сменить пароль.'), findsOneWidget);
    });
  });
}
