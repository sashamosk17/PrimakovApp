import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/user_service.dart';
import 'package:primakov_app/utils/password_policy.dart';

/// Сервер недоступен: профиль с сервера не приходит.
class _OfflineUserService extends UserService {
  @override
  Future<User> getCurrentUser() async => throw Exception('offline');
}

Future<AuthNotifier> _restoredNotifier(Map<String, Object> prefs) async {
  SharedPreferences.setMockInitialValues(prefs);
  final notifier = AuthNotifier(AuthService(), _OfflineUserService());
  await Future<void>.delayed(const Duration(milliseconds: 50));
  return notifier;
}

const _savedSession = <String, Object>{
  'auth_token': 'token',
  'user_id': 'u1',
  'user_role': 'STUDENT',
  'user_name': 'Иван Петров',
  'user_email': 'ivan@primakov.school',
};

// Ревью ACC-01: обязательная смена пароля не должна обходиться перезапуском приложения.
void main() {
  test('длина пароля считается в байтах UTF-8, как у bcrypt на сервере', () {
    expect(passwordPolicyViolation('Aa1${'ж' * 40}'), 'passwordTooLong'); // 43 символа, 83 байта
  });

  test('после перезапуска без сети флаг обязательной смены берётся из кэша', () async {
    final notifier = await _restoredNotifier({..._savedSession, 'user_must_change_password': true});

    expect(notifier.state.isAuthenticated, isTrue);
    expect(notifier.state.mustChangePassword, isTrue);
  });

  test('без флага в кэше обычный пользователь не попадает на экран смены', () async {
    final notifier = await _restoredNotifier(_savedSession);

    expect(notifier.state.mustChangePassword, isFalse);
  });

  test('ответ 403 PASSWORD_CHANGE_REQUIRED переводит сессию в режим обязательной смены', () async {
    final notifier = await _restoredNotifier(_savedSession);

    await notifier.markPasswordChangeRequired();

    expect(notifier.state.mustChangePassword, isTrue);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool('user_must_change_password'), isTrue);
  });
}
