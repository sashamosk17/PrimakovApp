import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/config/app_theme.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/main.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/models/grades.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/screens/announcements_screen.dart';
import 'package:primakov_app/screens/auth/login_screen.dart';
import 'package:primakov_app/screens/canteen_menu_screen.dart';
import 'package:primakov_app/screens/main/boarding_screen.dart';
import 'package:primakov_app/screens/main/change_password_screen.dart';
import 'package:primakov_app/screens/main/deadline_screen.dart';
import 'package:primakov_app/screens/main/grades_screen.dart';
import 'package:primakov_app/screens/main/house_cup_screen.dart';
import 'package:primakov_app/screens/main/lesson_detail_screen.dart';
import 'package:primakov_app/screens/main/notification_center_screen.dart';
import 'package:primakov_app/screens/main/people_directory_screen.dart';
import 'package:primakov_app/screens/main/profile_screen.dart';
import 'package:primakov_app/screens/main/schedule_screen.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:primakov_app/screens/requests/requests_screen.dart';
import 'package:primakov_app/screens/statistics/teaching_statistics_screen.dart';
import 'package:primakov_app/screens/survey/survey_results_screen.dart';
import 'package:primakov_app/screens/survey/surveys_screen.dart';
import 'package:primakov_app/screens/teacher_ratings_screen.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/user_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

import 'api_stub.dart';

const _lesson = {
  'id': 'l1',
  'subject': 'Вероятность и статистика, углублённый курс',
  'startTime': '09:00',
  'endTime': '09:45',
  'room': '210',
  'floor': 2,
  'teacherId': 't1',
  'teacherName': 'Анна Петрова',
  'hasHomework': true,
  'homeworkDescription': 'Параграф 12',
};

Object _data(String path) {
  if (path.startsWith('/schedule')) {
    return {
      'id': 's1',
      'groupId': 'u1',
      'date': '2026-12-24',
      'lessons': [
        for (var i = 0; i < 4; i++) {..._lesson, 'id': 'l$i'}
      ],
    };
  }
  if (path.startsWith('/canteen')) {
    return [
      for (final meal in ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER'])
        {
          'id': meal,
          'date': '2026-12-24',
          'mealType': meal,
          'items': [
            {'id': 'd$meal', 'name': 'Каша овсяная с ягодами', 'description': 'С мёдом', 'calories': 250, 'weight': 200, 'price': 120, 'isVegetarian': true}
          ],
        }
    ];
  }
  if (path == '/users/teachers') {
    return [
      {'id': 't1', 'firstName': 'Анна', 'lastName': 'Петрова', 'fullName': 'Петрова Анна'}
    ];
  }
  if (path == '/users/directory') {
    return {
      'users': [
        {'id': 'u2', 'firstName': 'Пётр', 'lastName': 'Иванов', 'role': 'STUDENT', 'groupName': '10-А'},
        {'id': 't1', 'firstName': 'Анна', 'lastName': 'Петрова', 'role': 'TEACHER'},
      ]
    };
  }
  if (path == '/requests') {
    return [
      {'id': 'r1', 'title': 'Не работает проектор', 'description': 'Кабинет 210', 'type': 'IT', 'priority': 'HIGH', 'status': 'PENDING', 'creatorId': 'u1', 'roomId': 'c1', 'createdAt': '2026-12-20T10:00:00.000Z', 'updatedAt': '2026-12-20T10:00:00.000Z'},
      {'id': 'r2', 'title': 'Сломан стул', 'description': '', 'type': 'MAINTENANCE', 'priority': 'LOW', 'status': 'IN_PROGRESS', 'creatorId': 'u1', 'notes': 'Мастер придёт завтра', 'createdAt': '2026-12-19T10:00:00.000Z', 'updatedAt': '2026-12-20T10:00:00.000Z'},
      {'id': 'r3', 'title': 'Убрать класс', 'description': '', 'type': 'CLEANING', 'priority': 'LOW', 'status': 'COMPLETED', 'creatorId': 'u1', 'createdAt': '2026-12-19T10:00:00.000Z', 'updatedAt': '2026-12-20T10:00:00.000Z'},
      {'id': 'r4', 'title': 'Лишняя заявка', 'description': '', 'type': 'IT', 'priority': 'LOW', 'status': 'CANCELLED', 'creatorId': 'u1', 'createdAt': '2026-12-19T10:00:00.000Z', 'updatedAt': '2026-12-20T10:00:00.000Z'},
    ];
  }
  if (path == '/rooms') {
    return [
      {'id': 'c1', 'number': '210', 'name': 'Физика', 'building': 'A', 'floor': 2, 'capacity': 24}
    ];
  }
  if (path == '/announcements') {
    return [
      {'id': 'a1', 'title': 'Олимпиада по физике', 'content': 'Регистрация открыта', 'category': 'EVENTS', 'createdAt': '2026-12-20T10:00:00.000Z'}
    ];
  }
  if (path.startsWith('/grades')) {
    return [
      {
        'subjectName': 'Физика',
        'averageScore': 4.5,
        'grades': [
          {'id': 'g1', 'value': 5, 'score': 5, 'weight': 1, 'date': '2026-12-20', 'type': 'TEST'}
        ],
      }
    ];
  }
  if (path.startsWith('/deadlines')) {
    return [
      {'id': 'dl1', 'title': 'Реферат по истории', 'description': 'Сдать', 'dueDate': '2026-12-30T10:00:00.000Z', 'userId': 'u1', 'status': 'PENDING', 'subject': 'История', 'createdAt': '2026-12-20T10:00:00.000Z'}
    ];
  }
  if (path == '/surveys/open') {
    return [
      {
        'id': 's1', 'title': 'Декабрь 2026', 'endsOn': '2026-12-30', 'questions': <Object>[],
        'teachers': [
          {'id': 't1', 'name': 'Петрова Анна', 'subjects': ['Физика'], 'isCompleted': true},
          {'id': 't2', 'name': 'Соколова Мария', 'subjects': ['Алгебра', 'Геометрия'], 'isCompleted': false},
        ],
      },
      {
        'id': 's2', 'title': 'Оценка преподавания', 'endsOn': '2027-01-13', 'subject': 'Геометрия', 'questions': <Object>[],
        'teachers': [{'id': 't2', 'name': 'Соколова Мария', 'subjects': ['Геометрия'], 'isCompleted': false}],
      },
    ];
  }
  if (path == '/statistics/teaching') {
    return {
      'options': {'groups': ['9Б', '10А'], 'subjects': ['Алгебра', 'Геометрия']},
      'rows': [
        {'groupId': '9Б', 'subject': 'Геометрия', 'lessons': 22, 'withHomework': 19},
        {'groupId': '10А', 'subject': 'Алгебра', 'lessons': 24, 'withHomework': 22},
      ],
    };
  }
  if (path == '/surveys/my-results') {
    return [
      {
        'id': 's1', 'title': 'Осень 2026', 'startsOn': '2026-10-12', 'endsOn': '2026-10-25',
        'questions': [{'id': 'q2', 'kind': 'TEXT', 'text': 'Что было полезно?'}],
        'teachers': [
          {
            'forms': 24, 'isWithheld': false,
            'questions': [{'id': 'q1', 'text': 'Ясность объяснения', 'rated': 22, 'unsure': 2, 'average': 4.6}],
            'comments': [{'questionId': 'q2', 'text': 'Разбор ошибок'}],
          }
        ],
      }
    ];
  }
  if (path == '/boarding/my-leave-requests') {
    return [
      for (final status in ['PENDING', 'EXPIRED', 'REJECTED', 'APPROVED'])
        {'id': status, 'departureDate': '2026-12-25T17:30', 'returnDate': '2026-12-27T21:00', 'transportType': 'SHUTTLE', 'status': status, 'createdAt': '2026-12-20T10:00:00.000Z'}
    ];
  }
  if (path.startsWith('/boarding')) return {'recentCheckIns': <Object>[]};
  if (path.startsWith('/houses') || path.startsWith('/house')) return {'standings': <Object>[], 'recentTransactions': <Object>[]};
  if (path == '/users/me') return _user('STUDENT').toJson();
  if (path == '/campus/indoor') return {'buildings': <Object>[], 'spaces': <Object>[]};
  return <Object>[];
}

User _user(String role, {bool boarding = false}) => User.fromJson({
      'id': 'u1',
      'email': 'u1@primakov.school',
      'firstName': 'Ольга',
      'lastName': 'Смирнова',
      'role': role,
      'groupName': '10-А',
      'isBoarding': boarding,
    });

class _SignedIn extends AuthNotifier {
  _SignedIn(String role) : super(AuthService(), UserService()) {
    state = AuthState(userId: 'u1', token: 't', userRole: _user(role).role, currentUser: _user(role));
  }
}

/// Без Hive: его записи из теста виджетов не завершаются.
class _NoCache extends OfflineCacheService {
  @override
  Future<void> saveSchedule(String groupId, String date, Schedule schedule) async {}
  @override
  Future<Schedule?> getSchedule(String groupId, String date) async => null;
  @override
  Future<void> saveMenuForDate(String date, List<CanteenMenu> menus) async {}
  @override
  Future<List<CanteenMenu>?> getMenuForDate(String date) async => null;
  @override
  Future<void> saveCachedGrades(String userId, String period, List<SubjectGradeSummary> summaries) async {}
  @override
  Future<List<SubjectGradeSummary>?> getCachedGrades(String userId, String period) async => null;
  @override
  Future<void> saveIndoor(String scope, String key, Map<String, dynamic> data) async {}
  @override
  Future<Map<String, dynamic>?> getIndoor(String scope, String key) async => null;
  @override
  Future<void> keepIndoor(String scope, Set<String> keep) async {}
  @override
  DateTime? getScheduleLastUpdated(String groupId, String date) => null;
  @override
  DateTime? getCanteenLastUpdated([String? date]) => null;
  @override
  DateTime? getGradesLastUpdated(String userId, String period) => null;
}

/// Ответ сервера на любой запрос экранов.
ApiStub installServer() => ApiStub.install((o) => jsonReply(200, {'status': 'success', 'data': _data(o.path)}));

final screens = <String, Widget Function()>{
  'вход': () => const LoginScreen(),
  'смена пароля': () => const ChangePasswordScreen(),
  'главная': () => const MainNavigator(),
  'расписание': () => const ScheduleScreen(),
  'урок': () => LessonDetailScreen(lesson: Lesson.fromJson(_lesson)),
  'сервисы': () => const ServicesScreen(),
  'профиль': () => const ProfileScreen(),
  'столовая': () => const CanteenMenuScreen(),
  'рейтинги': () => const TeacherRatingsScreen(),
  'справочник': () => const PeopleDirectoryScreen(),
  'новая заявка': () => const RequestsScreen(),
  'мои заявки': () => const RequestsScreen(openList: true),
  'объявления': () => const AnnouncementsScreen(),
  'карта': () => const CampusMapScreen(),
  'успеваемость': () => const GradesScreen(),
  'кубок': () => const HouseCupScreen(),
  'пансион': () => const BoardingScreen(),
  'анкеты': () => const SurveysScreen(),
  'результаты анкет': () => const SurveyResultsScreen(),
  'показатели учителя': () => const TeachingStatisticsScreen(),
  'дедлайны': () => const DeadlineScreen(),
  'уведомления': () => const NotificationCenterScreen(),
};

Future<void> loadFonts() async {
  for (final family in ['Manrope', 'Inter']) {
    final loader = FontLoader(family);
    for (final file in Directory('assets/fonts/$family').listSync().whereType<File>().where((f) => f.path.endsWith('.ttf'))) {
      loader.addFont(file.readAsBytes().then((b) => ByteData.view(b.buffer)));
    }
    await loader.load();
  }
}

Future<void> pumpApp(WidgetTester tester, Widget screen, {String role = 'STUDENT', String lang = 'ru', double width = 390, bool dark = false, bool signedIn = true, bool boarding = false, StubReply? reply}) async {
  reply == null ? installServer() : ApiStub.install(reply);
  tester.view.physicalSize = Size(width, 844);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      if (signedIn) authProvider.overrideWith((ref) => _SignedIn(role)),
      currentUserProvider.overrideWithValue(_user(role, boarding: boarding)),
      offlineCacheServiceProvider.overrideWithValue(_NoCache()),
      sessionClientProvider.overrideWithValue(ApiConfig.createDio()),
    ],
    child: MaterialApp(
      theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
      locale: Locale(lang),
      localizationsDelegates: localizationsDelegates,
      supportedLocales: const [Locale('ru'), Locale('en')],
      home: screen,
    ),
  ));
  for (var i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}
