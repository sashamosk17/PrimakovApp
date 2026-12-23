import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:primakov_app/screens/main/people_directory_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';

Map<String, Object> _person(int i, {bool hasAvatar = true}) => {
      'id': 'u$i',
      'firstName': 'Имя$i',
      'lastName': 'Фамилия$i',
      'role': 'STUDENT',
      'hasAvatar': hasAvatar,
    };

/// FL-34: список отдаёт только признак фото, сама картинка загружается для видимых строк.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  final photo = img.encodePng(img.Image(width: 4, height: 4));

  Future<ApiStub> open(WidgetTester tester, List<Map<String, Object>> users, {int avatarStatus = 200}) async {
    final stub = ApiStub.install((o) {
      if (!o.path.endsWith('/avatar')) {
        return jsonReply(200, {
          'status': 'success',
          'data': {'users': users}
        });
      }
      return ResponseBody.fromBytes(avatarStatus == 200 ? photo : [], avatarStatus, headers: {
        Headers.contentTypeHeader: ['image/png'],
      });
    });
    await pumpScreen(tester, const PeopleDirectoryScreen());
    await tester.pumpAndSettle(const Duration(milliseconds: 200));
    return stub;
  }

  List<String> avatars(ApiStub stub) =>
      stub.requests.map((r) => r.path).where((p) => p.endsWith('/avatar')).toList();

  testWidgets('фото есть — картинка, нет — инициалы без запроса', (tester) async {
    final stub = await open(tester, [_person(1), _person(2, hasAvatar: false)]);

    expect(avatars(stub), ['/users/u1/avatar']);
    expect(find.byType(Image), findsOneWidget);
    expect(find.text('ИФ'), findsOneWidget);
  });

  testWidgets('ошибка загрузки оставляет инициалы', (tester) async {
    await open(tester, [_person(1)], avatarStatus: 404);

    expect(find.byType(Image), findsNothing);
    expect(find.text('ИФ'), findsOneWidget);
  });

  testWidgets('за минуту не больше 40 фото: лимит сервера остаётся экранам', (tester) async {
    final stub = await open(tester, [for (var i = 0; i < 100; i++) _person(i)]);
    for (var i = 0; i < 12; i++) {
      await tester.drag(find.byType(ListView).last, const Offset(0, -600));
      await tester.pumpAndSettle(const Duration(milliseconds: 200));
    }
    expect(avatars(stub).length, 40);
  });

  testWidgets('после 429 фото не запрашиваются', (tester) async {
    final stub = await open(tester, [for (var i = 0; i < 100; i++) _person(i)], avatarStatus: 429);
    final before = avatars(stub).length;
    await tester.drag(find.byType(ListView).last, const Offset(0, -1500));
    await tester.pumpAndSettle(const Duration(milliseconds: 200));
    expect(avatars(stub).length, before);
  });

  testWidgets('грузятся только видимые строки, повторно — из памяти', (tester) async {
    final stub = await open(tester, [for (var i = 0; i < 100; i++) _person(i)]);
    expect(avatars(stub).length, lessThan(25));

    await tester.drag(find.byType(ListView).last, const Offset(0, -2500));
    await tester.pumpAndSettle(const Duration(milliseconds: 200));
    await tester.drag(find.byType(ListView).last, const Offset(0, 2500));
    await tester.pumpAndSettle(const Duration(milliseconds: 200));

    expect(avatars(stub).where((p) => p == '/users/u0/avatar').length, 1);
  });
}
