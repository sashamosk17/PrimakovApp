import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/screens/main/notification_center_screen.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:primakov_app/screens/main/user_profile_detail_screen.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/user_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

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

  Future<void> pumpScreen(WidgetTester tester, String role, Widget screen) async {
    tester.view.physicalSize = const Size(1080, 4800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(ProviderScope(
      overrides: [currentUserProvider.overrideWithValue(_user(role))],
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
    await pumpScreen(tester, 'STAFF', const NotificationCenterScreen());

    expect(find.text('Изменение в расписании'), findsOneWidget);
    expect(find.text('Срочно! Дедлайн через 2 часа'), findsNothing);
    expect(find.text('Дедлайны 24ч'), findsNothing);
  });

  group('HomeScreen', () {
    testWidgets('shows grades, deadlines and boarding cards to a student', (tester) async {
      await pumpScreen(tester, 'STUDENT', const HomeScreen());

      expect(find.text('Успеваемость и GPA'), findsOneWidget);
      expect(find.text('Дедлайны'), findsOneWidget);
      expect(find.text('Я в кампусе'), findsOneWidget);
    });

    testWidgets('hides student cards from staff', (tester) async {
      await pumpScreen(tester, 'STAFF', const HomeScreen());

      expect(find.text('Успеваемость и GPA'), findsNothing);
      expect(find.text('Дедлайны'), findsNothing);
      expect(find.text('Я в кампусе'), findsNothing);
      expect(find.textContaining('Сотрудник'), findsOneWidget);
    });

    for (final role in ['TEACHER', 'ADMIN']) {
      testWidgets('hides the boarding check-in from $role', (tester) async {
        await pumpScreen(tester, role, const HomeScreen());

        expect(find.text('Я в кампусе'), findsNothing);
        expect(find.text('Успеваемость и GPA'), findsOneWidget);
      });
    }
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

    for (final role in ['TEACHER', 'ADMIN']) {
      testWidgets('hides only the boarding tile from $role', (tester) async {
        await pumpScreen(tester, role, const ServicesScreen());

        expect(find.text('Пансион'), findsNothing);
        expect(find.text('Успеваемость'), findsOneWidget);
      });
    }
  });

  testWidgets('a staff profile is not labelled as a student', (tester) async {
    await pumpScreen(tester, 'STUDENT', UserProfileDetailScreen(initialUser: _user('STAFF')));

    expect(find.text('Сотрудник'), findsOneWidget);
    expect(find.text('Учащийся'), findsNothing);
  });
}
