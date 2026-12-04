import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/api_models.dart';

// Сервер скрывает личные контакты других пользователей (VIS-01):
// модель должна разбирать ответ без phone / telegram / birthDate / vkId и без email.
void main() {
  test('User.fromJson разбирает публичную карточку без личных полей и email', () {
    final user = User.fromJson({
      'id': 'user-2',
      'firstName': 'Мария',
      'lastName': 'Соколова',
      'role': 'STUDENT',
      'isActive': true,
      'groupName': '10-А',
    });

    expect(user.id, 'user-2');
    expect(user.email, '');
    expect(user.groupName, '10-А');
    expect(user.phone, isNull);
    expect(user.telegram, isNull);
    expect(user.birthDate, isNull);
  });
}
