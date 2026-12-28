import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:hive/hive.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/screens/main/lesson_detail_screen.dart';
import 'package:primakov_app/screens/main/notification_center_screen.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:primakov_app/screens/main/user_profile_detail_screen.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/user_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';

User _user(String role) => User.fromJson({
      'id': 'u1',
      'email': 'u1@primakov.school',
      'firstName': 'Ольга',
      'lastName': 'Смирнова',
      'role': role,
      // Для сотрудника флаг пансиона не должен открывать виджет ученика
      'isBoarding': true,
    });

class _FakeUserService extends UserService {
  @override
  Future<User> getCurrentUser() async => _user('STAFF');
}

void main() {
  setUpAll(initializeDateFormatting);

  late Directory tempDir;

  setUpAll(() async {
    tempDir = await Directory.systemTemp.createTemp('hive_staff_test_');
    Hive.init(tempDir.path);
    await OfflineCacheService().init();
  });

  tearDownAll(() async {
    await Hive.close();
    if (tempDir.existsSync()) await tempDir.delete(recursive: true);
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> pumpScreen(WidgetTester tester, String role, Widget screen, {List<Override> overrides = const []}) async {
    tester.view.physicalSize = const Size(1080, 4800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(ProviderScope(
      overrides: [currentUserProvider.overrideWithValue(_user(role)), ...overrides],
      child: MaterialApp(home: screen),
    ));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
  }

  test('User.fromJson parses the STAFF role instead of falling back to STUDENT', () {
    expect(_user('STAFF').role.name, 'STAFF');
    expect(_user('STAFF').toJson()['role'], 'STAFF');
  });

  test('a restored session takes the role from the fresh profile', () async {
    // Приложение до BE-74 сохранило сотрудника как STUDENT
    SharedPreferences.setMockInitialValues({
      'auth_token': 't',
      'user_id': 'u1',
      'user_role': 'STUDENT',
    });
    final notifier = AuthNotifier(AuthService(), _FakeUserService());
    addTearDown(notifier.dispose);
    await pumpEventQueue();

    expect(notifier.debugState.userRole, UserRole.STAFF);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('user_role'), 'STAFF');
  });

  testWidgets('deadline alerts are not offered to staff', (tester) async {
    Map<String, Object?> item(String type, String title) => {
          'id': type,
          'type': type,
          'title': title,
          'body': '',
          'priority': 'normal',
          'hoursRemaining': null,
          'receivedAt': '2026-12-20T10:00:00.000Z',
          'payload': {'type': type},
          'isRead': false,
        };
    ApiStub.install((_) => jsonReply(200, {
          'status': 'success',
          'data': {
            'notifications': [item('SCHEDULE_CHANGE', 'Замена'), item('DEADLINE_ALERT', 'Срок задания')],
            'unreadCount': 2,
          },
        }));
    await pumpScreen(tester, 'STAFF', const NotificationCenterScreen(),
        overrides: [sessionClientProvider.overrideWithValue(ApiConfig.createDio())]);

    expect(find.text('Замена'), findsOneWidget);
    expect(find.text('Срок задания'), findsNothing);
    expect(find.text('Дедлайны 24ч'), findsNothing);
  });

  group('HomeScreen', () {
    testWidgets('shows grades, deadlines and boarding cards to a student', (tester) async {
      await pumpScreen(tester, 'STUDENT', const HomeScreen());

      expect(find.text('Успеваемость и GPA'), findsOneWidget);
      expect(find.text('Дедлайны'), findsOneWidget);
      expect(find.text('Самоотметка'), findsOneWidget);
    });

    testWidgets('hides student cards from staff', (tester) async {
      await pumpScreen(tester, 'STAFF', const HomeScreen());

      expect(find.text('Успеваемость и GPA'), findsNothing);
      expect(find.text('Дедлайны'), findsNothing);
      expect(find.text('Самоотметка'), findsNothing);
      expect(find.textContaining('Сотрудник'), findsOneWidget);
    });

    testWidgets('hides the boarding check-in from ADMIN', (tester) async {
      await pumpScreen(tester, 'ADMIN', const HomeScreen());

      expect(find.text('Самоотметка'), findsNothing);
      expect(find.text('Успеваемость и GPA'), findsOneWidget);
    });

    // FL-33: своих оценок у учителя нет
    testWidgets('hides personal grades but keeps deadlines for a teacher', (tester) async {
      await pumpScreen(tester, 'TEACHER', const HomeScreen());

      expect(find.text('Самоотметка'), findsNothing);
      expect(find.text('Успеваемость и GPA'), findsNothing);
      expect(find.text('Дедлайны'), findsOneWidget);
    });
  });

  group('ServicesScreen', () {
    testWidgets('shows grades and boarding tiles to a student', (tester) async {
      await pumpScreen(tester, 'STUDENT', const ServicesScreen());

      expect(find.text('Успеваемость'), findsOneWidget);
      expect(find.text('Пансион'), findsOneWidget);
    });

    testWidgets('hides grades and boarding tiles from staff', (tester) async {
      await pumpScreen(tester, 'STAFF', const ServicesScreen());

      expect(find.text('Успеваемость'), findsNothing);
      expect(find.text('Пансион'), findsNothing);
      expect(find.text('Заявки'), findsOneWidget);
    });

    testWidgets('hides only the boarding tile from ADMIN', (tester) async {
      await pumpScreen(tester, 'ADMIN', const ServicesScreen());

      expect(find.text('Пансион'), findsNothing);
      expect(find.text('Успеваемость'), findsOneWidget);
      expect(find.text('Рейтинги'), findsOneWidget);
    });

    testWidgets('hides grades and boarding tiles from a teacher', (tester) async {
      await pumpScreen(tester, 'TEACHER', const ServicesScreen());

      expect(find.text('Пансион'), findsNothing);
      expect(find.text('Успеваемость'), findsNothing);
      expect(find.text('Заявки'), findsOneWidget);
    });

    // FL-33: отзыв оставляет ученик, список читает администрация
    for (final (role, shown) in [('STUDENT', true), ('TEACHER', false), ('STAFF', false)]) {
      testWidgets('ratings tile for $role: $shown', (tester) async {
        await pumpScreen(tester, role, const ServicesScreen());

        expect(find.text('Рейтинги'), shown ? findsOneWidget : findsNothing);
      });
    }
  });

  // BE-295, BE-296: анкеты заполняет ученик, свои результаты видит учитель
  for (final (role, forms, results) in [('STUDENT', true, false), ('TEACHER', false, true), ('STAFF', false, false), ('ADMIN', false, false)]) {
    testWidgets('survey tiles for $role', (tester) async {
      await pumpScreen(tester, role, const ServicesScreen());

      expect(find.text('Анкеты', skipOffstage: false), forms ? findsOneWidget : findsNothing);
      expect(find.text('Мои результаты', skipOffstage: false), results ? findsOneWidget : findsNothing);
    });
  }

  for (final (role, shown) in [('STUDENT', true), ('TEACHER', false), ('STAFF', false), ('ADMIN', false)]) {
    testWidgets('rating a teacher from a lesson is offered to $role: $shown', (tester) async {
      final lesson = Lesson.fromJson({
        'id': 'l1',
        'subject': 'Физика',
        'startTime': '09:00',
        'endTime': '09:45',
        'room': '210',
        'floor': 2,
        'teacherId': 't1',
        'teacherName': 'Анна Петрова',
      });
      await pumpScreen(tester, role, LessonDetailScreen(lesson: lesson));

      expect(find.text('Анна Петрова'), findsOneWidget);
      expect(find.text('Оценить учителя'), shown ? findsOneWidget : findsNothing);
    });
  }

  testWidgets('a staff profile is not labelled as a student', (tester) async {
    await pumpScreen(tester, 'STUDENT', UserProfileDetailScreen(initialUser: _user('STAFF')));

    expect(find.text('Сотрудник'), findsOneWidget);
    expect(find.text('Учащийся'), findsNothing);
  });
}
