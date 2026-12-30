import 'dart:async';
import 'dart:io';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/screens/main/grades_screen.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/grades_provider.dart';
import 'package:primakov_app/services/api/grades_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

class MockSuccessGradesService extends GradesService {
  final List<SubjectGradeSummary> mockSummaries;
  MockSuccessGradesService(this.mockSummaries);

  @override
  Future<List<SubjectGradeSummary>> getMyGrades({String? period}) async {
    return mockSummaries;
  }
}

class MockFailingGradesService extends GradesService {
  @override
  Future<List<SubjectGradeSummary>> getMyGrades({String? period}) async {
    throw Exception('No internet connection');
  }
}

class SessionGrades extends GradesService {
  final lateA = Completer<List<SubjectGradeSummary>>();
  int calls = 0;
  bool emptyOnRetry = false;
  @override
  Future<List<SubjectGradeSummary>> getMyGrades({String? period}) async {
    if (++calls == 1) return lateA.future;
    if (emptyOnRetry) return [];
    throw Exception('offline');
  }
}

class _SwitchableGrades extends MockSuccessGradesService {
  _SwitchableGrades(super.mockSummaries);
  bool isOffline = false;

  @override
  Future<List<SubjectGradeSummary>> getMyGrades({String? period}) =>
      isOffline ? Future.error(Exception('offline')) : super.getMyGrades();
}

void main() {
  late Directory tempDir;
  late OfflineCacheService cacheService;

  final sampleGrades = [
    GradeItem(
      id: 'g-1',
      studentId: 'std-1',
      subjectId: 'algebra',
      subjectName: 'Алгебра',
      value: 5,
      weight: 1.0,
      date: '2026-10-01T10:00:00Z',
      period: '1 триместр',
      topic: 'Устный опрос',
    ),
    GradeItem(
      id: 'g-2',
      studentId: 'std-1',
      subjectId: 'algebra',
      subjectName: 'Алгебра',
      value: 4,
      weight: 1.0,
      date: '2026-10-05T10:00:00Z',
      period: '1 триместр',
      topic: 'Самостоятельная работа',
    ),
    GradeItem(
      id: 'g-3',
      studentId: 'std-1',
      subjectId: 'algebra',
      subjectName: 'Алгебра',
      value: 5,
      weight: 2.0,
      date: '2026-10-15T10:00:00Z',
      period: '1 триместр',
      topic: 'Контрольная работа',
    ),
  ];

  final sampleSummary = SubjectGradeSummary(
    subjectName: 'Алгебра',
    grades: sampleGrades,
    averageScore: 4.75,
    periodMark: 5,
  );

  setUpAll(() async {
    tempDir = await Directory.systemTemp.createTemp('hive_grades_test_');
    Hive.init(tempDir.path);
  });

  tearDownAll(() async {
    await Hive.close();
    if (tempDir.existsSync()) {
      await tempDir.delete(recursive: true);
    }
  });

  setUp(() async {
    cacheService = OfflineCacheService();
    await cacheService.init();
    await cacheService.clearAll();
  });

  group('Grades Models & Calculations', () {
    test(
        'SubjectGradeSummary correctly computes weighted average and formats properly',
        () {
      expect(sampleSummary.averageScore, 4.75);
      expect(sampleSummary.periodMark, 5);
      expect(sampleSummary.grades.length, 3);

      final json = sampleSummary.toJson();
      expect(json['subjectName'], 'Алгебра');
      expect(json['averageScore'], 4.75);
      expect(json['periodMark'], 5);

      final fromJson = SubjectGradeSummary.fromJson(json);
      expect(fromJson.subjectName, 'Алгебра');
      expect(fromJson.averageScore, 4.75);
      expect(fromJson.grades.length, 3);
    });

    test('GradeItem JSON serialization works seamlessly', () {
      final grade = sampleGrades[0];
      final json = grade.toJson();
      expect(json['id'], 'g-1');
      expect(json['value'], 5);
      expect(json['weight'], 1.0);

      final restored = GradeItem.fromJson(json);
      expect(restored.id, 'g-1');
      expect(restored.value, 5);
      expect(restored.weight, 1.0);
    });
  });

  group('GPA Simulator Calculation Logic', () {
    test(
        'Simulating additional grades correctly computes projected weighted GPA',
        () {
      // Current: 5(w1), 4(w1), 5(w2) -> total points = 5 + 4 + 10 = 19, total weight = 4, avg = 4.75
      // Suppose student adds hypothetical 4 (w2, exam):
      // new points = 19 + 8 = 27, new weight = 4 + 2 = 6, new avg = 27 / 6 = 4.50
      final simulator = GpaSimulator(summary: sampleSummary);
      expect(simulator.currentScore, 4.75);

      simulator.addHypotheticalGrade(value: 4, weight: 2.0);
      expect(simulator.simulatedScore, 4.50);
      expect(simulator.willAchieveTarget(5.0), isFalse);
      expect(simulator.willAchieveTarget(4.5), isTrue);

      // Add another 5 (w2)
      // total points = 27 + 10 = 37, total weight = 6 + 2 = 8, new avg = 37 / 8 = 4.625 -> 4.63
      simulator.addHypotheticalGrade(value: 5, weight: 2.0);
      expect(simulator.simulatedScore, 4.63);

      // Reset
      simulator.reset();
      expect(simulator.simulatedScore, 4.75);
      expect(simulator.hypotheticalGrades.isEmpty, isTrue);
    });
  });

  group('GradesNotifier with Offline Hive Cache', () {
    test('Fetches from network and saves to Hive cache', () async {
      final mockService = MockSuccessGradesService([sampleSummary]);
      final notifier = GradesNotifier(mockService, cacheService, 'A');

      await notifier.loadGrades(period: '1 триместр');

      expect(notifier.state.hasValue, isTrue);
      expect(notifier.state.value?.length, 1);
      expect(notifier.state.value?[0].subjectName, 'Алгебра');

      expect(notifier.overallGpa, 4.75);

      // Check Hive cache was populated
      final cached = await cacheService.getCachedGrades('A', '1 триместр');
      expect(cached, isNotNull);
      expect(cached?.length, 1);
      expect(cached?[0].subjectName, 'Алгебра');
    });

    test('Loads from Hive cache when network fails', () async {
      // First save to cache
      await cacheService.saveCachedGrades('A', '1 триместр', [sampleSummary]);

      final mockService = MockFailingGradesService();
      final notifier = GradesNotifier(mockService, cacheService, 'A');

      await notifier.loadGrades(period: '1 триместр');

      expect(notifier.state.hasValue, isTrue);
      expect(notifier.state.value?.length, 1);
      expect(notifier.state.value?[0].subjectName, 'Алгебра');
      expect(notifier.isServedFromCache, isTrue);
    });

    test('обновление не прячет показанные оценки и помечает их при сбое',
        () async {
      final service = _SwitchableGrades([sampleSummary]);
      final notifier = GradesNotifier(service, cacheService, 'A');
      await notifier.loadGrades();
      final states = <AsyncValue<List<SubjectGradeSummary>>>[];
      notifier.addListener(states.add, fireImmediately: false);

      service.isOffline = true;
      await notifier.loadGrades();

      expect(states.every((state) => state.hasValue), isTrue);
      expect(notifier.isServedFromCache, isTrue);
      expect(notifier.lastUpdated, isNotNull);

      service.isOffline = false;
      await notifier.loadGrades();
      expect(notifier.isServedFromCache, isFalse);
    });

    test('G1 empty response replaces earlier grades in every period', () async {
      final notifier =
          GradesNotifier(MockSuccessGradesService([]), cacheService, 'A');
      for (final period in ['1 триместр', '2 триместр', '3 триместр', 'Итог']) {
        await cacheService.saveCachedGrades('A', period, [sampleSummary]);
        await notifier.loadGrades(period: period);
        expect(notifier.state.requireValue, isEmpty);
        expect(notifier.overallGpa, 0);
        expect(await cacheService.getCachedGrades('A', period), isEmpty);
      }
    });

    test('G1 offline ignores legacy records', () async {
      await Hive.box(OfflineCacheService.gradesBoxName)
          .put('1 триместр', jsonEncode([sampleSummary.toJson()]));
      final notifier =
          GradesNotifier(MockFailingGradesService(), cacheService, 'A');
      await notifier.loadGrades();
      expect(notifier.state.hasError, isTrue);
      expect(notifier.isServedFromCache, isFalse);
    });

    testWidgets('G1 offline retry leads to an empty journal', (tester) async {
      final service = SessionGrades()..emptyOnRetry = true;
      await tester.pumpWidget(ProviderScope(overrides: [
        gradesProvider.overrideWith(
          (ref) => GradesNotifier(service, null, 'A')..loadGrades(),
        ),
      ], child: const MaterialApp(home: GradesScreen())));
      await tester.pump();
      service.lateA.completeError(Exception('offline'));
      await tester.pumpAndSettle();
      final retry = find.text('Повторить попытку');
      expect(retry, findsOneWidget);
      await tester.ensureVisible(retry);
      await tester.tap(retry);
      await tester.pumpAndSettle();
      expect(service.calls, 2);
      expect(find.text('Пока нет оценок'), findsOneWidget);
      expect(find.text('Хорошист'), findsNothing);
      expect(find.text('+0.14 нед.'), findsNothing);
      expect(tester.widget<IconButton>(find.byType(IconButton).first).onPressed,
          isNull);
    });

    testWidgets('G2 logout, B offline, delayed A response', (tester) async {
      final owner = StateProvider<String?>((ref) => 'A');
      final service = SessionGrades();
      await tester.runAsync(() async {
        await cacheService.saveCachedGrades('A', '1 триместр', [sampleSummary]);
        await cacheService.saveCachedGrades('B', '1 триместр', [
          SubjectGradeSummary(
              subjectName: 'Геометрия', grades: [], averageScore: 3.5),
        ]);
      });
      final container = ProviderContainer(overrides: [
        userIdProvider.overrideWith((ref) => ref.watch(owner)),
        tokenProvider.overrideWithValue('test'),
        gradesServiceProvider.overrideWithValue(service),
        offlineCacheServiceProvider.overrideWithValue(cacheService),
      ]);
      addTearDown(container.dispose);
      await tester.pumpWidget(UncontrolledProviderScope(
          container: container,
          child: const MaterialApp(home: GradesScreen())));
      await tester.pumpAndSettle();
      expect(find.text('Алгебра'), findsOneWidget);
      container.read(owner.notifier).state = null;
      await tester.pump();
      expect(find.text('Алгебра'), findsNothing);
      container.read(owner.notifier).state = 'B';
      await tester.pump();
      expect(find.text('Алгебра'), findsNothing);
      await tester.pumpAndSettle();
      expect(find.text('Геометрия'), findsOneWidget);
      expect(service.calls, 2);
      service.lateA.complete([sampleSummary]);
      await tester.pumpAndSettle();
      expect(find.text('Алгебра'), findsNothing);
      expect(find.text('Геометрия'), findsOneWidget);
    });
  });
}
