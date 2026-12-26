import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/screens/main/lesson_detail_screen.dart';
import 'package:primakov_app/screens/main/user_profile_detail_screen.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

/// FL-53: на экране урока только нужное, а с него — к кабинету и преподавателю.
void main() {
  setUpAll(loadFonts);

  const lessonJson = {
    'id': 'l1',
    'subject': 'Физика',
    'startTime': '09:00',
    'endTime': '09:45',
    'room': '205',
    'floor': 2,
    'roomId': 'c205',
    'teacherId': 't1',
    'teacherName': 'Анна Петрова',
    'hasHomework': true,
    'homeworkDescription': 'Параграф 12',
  };

  /// Вторник; «сегодня» в тестах — понедельник, 1 марта.
  final lessonDay = DateTime(2027, 3, 2);
  final monday = DateTime.utc(2027, 3, 1, 9);

  late List<RequestOptions> requests;
  late Set<String> broken;
  setUp(() {
    requests = [];
    broken = {};
  });

  ResponseBody reply(RequestOptions o) {
    requests.add(o);
    final date = o.queryParameters['date'] as String?;
    if (o.path == '/users/t1/profile' && broken.contains(date ?? 'profile')) return errorReply(500, 'сбой');
    return jsonReply(200, {
      'status': 'success',
      'data': switch (o.path) {
        '/users/t1/profile' => {
            'id': 't1',
            'email': 'petrova@primakov.school',
            'firstName': 'Анна',
            'lastName': 'Петрова',
            'role': 'TEACHER',
            'todayLessons': [
              {...lessonJson, 'room': date == null ? '101' : '3${date.substring(8)}'}
            ],
          },
        '/rooms/c205/schedule' => {
            'scope': 'own',
            'days': [
              {
                'date': '2027-03-02',
                'hasSchedule': true,
                'lessons': [
                  {'subject': 'Физика', 'startTime': '09:00', 'endTime': '09:45', 'groupName': '10-А'}
                ],
              }
            ],
          },
        '/users/teachers' => [
            {'id': 't1', 'firstName': 'Анна', 'lastName': 'Петрова', 'fullName': 'Петрова Анна'}
          ],
        _ => <Object>[],
      },
    });
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> open(WidgetTester tester, {Map<String, Object?> change = const {}, String role = 'STUDENT', String lang = 'ru'}) =>
      pumpApp(tester, LessonDetailScreen(lesson: Lesson.fromJson({...lessonJson, ...change}), date: lessonDay), role: role, lang: lang, reply: reply);

  testWidgets('видны время, день, кабинет, преподаватель и само задание, без кнопок-обманок', (tester) async {
    await open(tester);
    expect(find.text('Физика'), findsOneWidget);
    expect(find.textContaining('09:00–09:45'), findsOneWidget);
    expect(find.textContaining('2 марта'), findsOneWidget);
    expect(find.text('Кабинет 205'), findsOneWidget);
    expect(find.text('2 этаж'), findsOneWidget);
    expect(find.text('Анна Петрова'), findsOneWidget);
    expect(find.text('Параграф 12'), findsOneWidget);
    expect(find.text('Напомнить за 10 минут'), findsNothing);
    expect(find.text('Есть домашнее задание'), findsNothing);
  });

  testWidgets('нажатие на номер кабинета никуда не ведёт', (tester) async {
    await open(tester);
    await tester.tap(find.text('Кабинет 205'), warnIfMissed: false);
    await settle(tester);
    expect(find.byType(LessonDetailScreen), findsOneWidget);
  });

  testWidgets('без задания — одна строка; сотруднику про задание не говорят ничего', (tester) async {
    await open(tester, change: {'hasHomework': false, 'homeworkDescription': null});
    expect(find.text('ДЗ не задано'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await open(tester, change: {'hasHomework': null, 'homeworkDescription': null}, role: 'STAFF');
    expect(find.text('ДЗ не задано'), findsNothing);
    expect(find.text('Домашнее задание'), findsNothing);
  });

  testWidgets('расписание кабинета открывается на дне урока', (tester) async {
    await withClock(Clock.fixed(monday), () async {
      await open(tester);
      await tester.tap(find.text('Расписание кабинета'));
      await settle(tester);
      expect(find.text('Вторник, 2 марта'), findsOneWidget);
      expect(find.text('10-А'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await settle(tester);
      expect(find.byType(LessonDetailScreen), findsOneWidget);
    });
  });

  testWidgets('кабинета нет на плане: вместо маршрута и расписания — пояснение', (tester) async {
    await open(tester, change: {'roomId': null});
    expect(find.text('Маршрут до кабинета'), findsNothing);
    expect(find.text('Расписание кабинета'), findsNothing);
    expect(find.text('Кабинета пока нет на карте'), findsOneWidget);
  });

  testWidgets('преподаватель: профиль с уроками дня урока, дни листаются, «Сегодня» возвращает', (tester) async {
    await withClock(Clock.fixed(monday), () async {
      await open(tester);
      await tester.tap(find.text('Анна Петрова'));
      await settle(tester);
      expect(find.byType(UserProfileDetailScreen), findsOneWidget);
      expect(find.text('Профиль преподавателя'), findsOneWidget);
      expect(find.text('Петрова Анна'), findsOneWidget);
      expect(find.text('petrova@primakov.school'), findsOneWidget);
      expect(find.textContaining('Каб. 302'), findsOneWidget);

      await tester.ensureVisible(find.byTooltip('Следующий день'));
      await tester.tap(find.byTooltip('Следующий день'));
      await settle(tester);
      expect(find.textContaining('Каб. 303'), findsOneWidget);
      expect(find.text('Среда, 3 марта'), findsOneWidget);

      await tester.tap(find.text('Сегодня'));
      await settle(tester);
      expect(find.textContaining('Каб. 101'), findsOneWidget);
      expect(find.text('Сегодня'), findsNothing);
    });
  });

  testWidgets('уроки дня не загрузились: ошибка и повтор', (tester) async {
    await withClock(Clock.fixed(monday), () async {
      broken = {'2027-03-02'};
      await open(tester);
      await tester.tap(find.text('Анна Петрова'));
      await settle(tester);
      expect(find.textContaining('Каб.'), findsNothing);
      broken = {};
      await tester.ensureVisible(find.text('Повторить'));
      await tester.tap(find.text('Повторить'));
      await settle(tester);
      expect(find.textContaining('Каб. 302'), findsOneWidget);
    });
  });

  testWidgets('профиль не загрузился, а уроки дня пришли: контакты можно запросить снова', (tester) async {
    await withClock(Clock.fixed(monday), () async {
      broken = {'profile'};
      await open(tester);
      await tester.tap(find.text('Анна Петрова'));
      await settle(tester);
      expect(find.textContaining('Каб. 302'), findsOneWidget);
      expect(find.text('petrova@primakov.school'), findsNothing);
      broken = {};
      await tester.ensureVisible(find.text('Повторить'));
      await tester.tap(find.text('Повторить'));
      await settle(tester);
      expect(find.text('petrova@primakov.school'), findsOneWidget);
    });
  });

  testWidgets('профиль открыт заново: данные запрошены заново, а не взяты из памяти', (tester) async {
    await open(tester);
    for (var i = 1; i <= 2; i++) {
      await tester.tap(find.text('Анна Петрова'));
      await settle(tester);
      expect(requests.where((o) => o.path == '/users/t1/profile' && o.queryParameters.isEmpty), hasLength(i));
      await tester.binding.handlePopRoute();
      await settle(tester);
    }
  });

  testWidgets('чужое расписание ученику закрыто: листать дни не предлагается', (tester) async {
    final classmate = User(id: 'u9', email: 'u9@primakov.school', firstName: 'Пётр', lastName: 'Иванов', role: UserRole.STUDENT, isActive: true);
    await pumpApp(tester, UserProfileDetailScreen(initialUser: classmate), reply: reply);
    expect(find.byTooltip('Следующий день'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    await pumpApp(tester, UserProfileDetailScreen(initialUser: classmate), role: 'TEACHER', reply: reply);
    expect(find.byTooltip('Следующий день'), findsOneWidget);
  });

  testWidgets('учётка преподавателя удалена: профиль не открывается', (tester) async {
    await open(tester, change: {'teacherId': '', 'teacherName': null});
    expect(find.text('Преподаватель не указан'), findsOneWidget);
    await tester.tap(find.text('Преподаватель не указан'), warnIfMissed: false);
    await settle(tester);
    expect(find.byType(LessonDetailScreen), findsOneWidget);
    expect(find.text('Оценить учителя'), findsNothing);
  });

  testWidgets('отзыв из урока: учитель уже выбран', (tester) async {
    await open(tester);
    await tester.ensureVisible(find.text('Оценить учителя'));
    await tester.tap(find.text('Оценить учителя'));
    await settle(tester);
    expect(find.text('Петрова Анна'), findsOneWidget);
    expect(find.text('Комментарий:'), findsOneWidget);
  });

  testWidgets('английский интерфейс', (tester) async {
    await open(tester, lang: 'en');
    expect(find.text('Room 205'), findsOneWidget);
    expect(find.text('Route to the room'), findsOneWidget);
    expect(find.text('Room schedule'), findsOneWidget);
  });
}
