import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/screens/main/lesson_detail_screen.dart';
import 'package:primakov_app/screens/main/people_directory_screen.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

/// BE-304: преподавателя везде называют «Фамилия Имя Отчество».
void main() {
  const elena = {'id': 't1', 'firstName': 'Елена', 'lastName': 'Соколова', 'middleName': 'Андреевна', 'role': 'TEACHER'};
  const fullName = 'Соколова Елена Андреевна';

  test('отчество читается, переживает кэш и правку, без него имя короче', () {
    final user = User.fromJson(elena);

    expect(user.formalName, fullName);
    expect(User.fromJson(user.toJson()).formalName, fullName);
    expect(user.copyWith(firstName: 'Анна').formalName, 'Соколова Анна Андреевна');
    expect(User.fromJson({...elena, 'middleName': null}).formalName, 'Соколова Елена');
  });

  testWidgets('справочник показывает ФИО', (tester) async {
    await pumpApp(tester, const PeopleDirectoryScreen(),
        reply: (o) => jsonReply(200, {'status': 'success', 'data': {'users': [elena]}}));
    await tester.pumpAndSettle();

    expect(find.text(fullName), findsOneWidget);
  });

  testWidgets('из урока открывается профиль с ФИО ещё до ответа сервера', (tester) async {
    final lesson = Lesson.fromJson({
      'id': 'l1', 'subject': 'Алгебра', 'teacherId': 't1', 'teacherName': fullName,
      'startTime': '09:00', 'endTime': '09:45', 'room': '305', 'floor': 3,
    });
    await pumpApp(tester, LessonDetailScreen(lesson: lesson, date: DateTime(2027, 3, 2)),
        reply: (o) => errorReply(500, 'сбой'));
    await tester.pumpAndSettle();
    await tester.tap(find.text(fullName));
    await tester.pumpAndSettle();

    expect(find.text('Профиль преподавателя'), findsOneWidget);
    expect(find.text(fullName), findsWidgets);
  });
}
