import 'package:primakov_app/providers/announcement_provider.dart';
import 'package:primakov_app/services/api/announcement_service.dart';
import 'dart:async';
import 'helpers/app_screens.dart' show loadFonts;
import 'package:primakov_app/providers/boarding_provider.dart';
import 'package:primakov_app/screens/main/boarding_screen.dart';
import 'package:primakov_app/services/api/boarding_service.dart';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive/hive.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

class WaitingBoarding extends BoardingService {
  final check = Completer<BoardingCheckInItem>();
  int calls = 0;
  @override
  Future<BoardingStatusResponse> getMyStatus() async =>
      BoardingStatusResponse(recentCheckIns: []);
  @override
  Future<BoardingCheckInItem> checkIn(
      {String? notes, double? latitude, double? longitude}) {
    calls++;
    return check.future;
  }
}

void main() {
  // Тестовый шрифт вдвое шире настоящего: с ним проверка переполнения ничего не говорит
  setUpAll(loadFonts);

  for (final home in [true, false]) {
    testWidgets('F4 double check-in and failed request on home=$home',
        (tester) async {
      final boarding = WaitingBoarding();
      final user = User(
          id: 'student',
          email: 'student@example.org',
          firstName: 'Иван',
          lastName: 'Иванов',
          role: UserRole.STUDENT,
          isActive: true,
          isBoarding: true);
      await tester.pumpWidget(ProviderScope(
          overrides: [
            currentUserProvider.overrideWithValue(user),
            boardingServiceProvider.overrideWithValue(boarding)
          ],
          child: MaterialApp(
              home: home ? const HomeScreen() : const BoardingScreen())));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      final button = find.text('Самоотметка');
      await tester.ensureVisible(button);
      await tester.pump();
      await tester.tap(button);
      await tester.tap(button);
      await tester.pump();
      expect(boarding.calls, 1);
      if (home) await tester.pumpWidget(const SizedBox());
      boarding.check.completeError(Exception('offline'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      if (!home) expect(find.textContaining('не сохранена'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  late Directory tempDir;

  setUpAll(() async {
    tempDir = await Directory.systemTemp.createTemp('hive_home_test_');
    Hive.init(tempDir.path);
    final cache = OfflineCacheService();
    await cache.init();
  });

  tearDownAll(() async {
    await Hive.close();
    if (tempDir.existsSync()) {
      await tempDir.delete(recursive: true);
    }
  });

  testWidgets('HomeScreen renders without throwing',
      (WidgetTester tester) async {
    final mockUser = User(
      id: 'test-user-1',
      email: 'test@primakov.school',
      firstName: 'Иван',
      lastName: 'Иванов',
      role: UserRole.STUDENT,
      isActive: true,
      groupName: '10А',
      house: 'NORTH',
      isBoarding: true,
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserProvider.overrideWithValue(mockUser),
        ],
        child: const MaterialApp(
          home: HomeScreen(),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.byType(HomeScreen), findsOneWidget);
    expect(find.textContaining('4.76'), findsNothing);
    expect(find.textContaining('1 450'), findsNothing);
    expect(find.textContaining('Паста'), findsNothing);
    expect(find.textContaining(': — •'), findsOneWidget);
  });

  testWidgets(
      'Academic Records & GPA card renders without horizontal overflow on narrow viewport',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() => tester.view.resetPhysicalSize());

    final mockUser = User(
      id: 'test-user-1',
      email: 'test@primakov.school',
      firstName: 'Иван',
      lastName: 'Иванов',
      role: UserRole.STUDENT,
      isActive: true,
      groupName: '10А',
      house: 'NORTH',
      isBoarding: true,
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserProvider.overrideWithValue(mockUser),
        ],
        child: const MaterialApp(
          home: HomeScreen(),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'News card is interactive, displays full title and allows toggling expand/collapse',
      (WidgetTester tester) async {
    final mockUser = User(
      id: 'test-user-1',
      email: 'test@primakov.school',
      firstName: 'Иван',
      lastName: 'Иванов',
      role: UserRole.STUDENT,
      isActive: true,
      groupName: '10А',
      house: 'NORTH',
      isBoarding: true,
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          announcementServiceProvider.overrideWithValue(NewsFixture()),
          currentUserProvider.overrideWithValue(mockUser),
        ],
        child: const MaterialApp(
          home: HomeScreen(),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    // Verify News section is displayed
    expect(find.text('Новости гимназии'), findsOneWidget);
    expect(find.text('Читать полностью'), findsOneWidget);

    // Tap to expand
    await tester.tap(find.text('Читать полностью'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));

    // After expand, label changes to 'Свернуть'
    expect(find.text('Свернуть'), findsOneWidget);

    // Tap to collapse
    await tester.tap(find.text('Свернуть'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));

    expect(find.text('Читать полностью'), findsOneWidget);
  });
}

class NewsFixture extends AnnouncementService {
  @override
  Future<List<Announcement>> getAnnouncements() async => [
    Announcement(id:'1', title:'Школьное собрание', content:'Подробности события. ' * 25, createdAt:'2026-12-01')
  ];
}
