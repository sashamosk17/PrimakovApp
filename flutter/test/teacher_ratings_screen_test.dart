import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/providers/rating_provider.dart';
import 'package:primakov_app/providers/user_provider.dart';
import 'package:primakov_app/screens/teacher_ratings_screen.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/rating_service.dart';
import 'package:primakov_app/services/api/user_service.dart';

class _FakeAuthNotifier extends AuthNotifier {
  _FakeAuthNotifier(UserRole role) : super(AuthService(), UserService()) {
    state = AuthState(userRole: role);
  }
}

class _FakeRatingService implements RatingService {
  _FakeRatingService([this.rates = const []]);

  final List<int> rates;
  bool failList = false;
  final List<String> listRequests = [];
  final List<String> submissions = [];

  @override
  Future<List<Rating>> getTeacherRatings(String teacherId) async {
    listRequests.add(teacherId);
    if (failList) throw Exception('offline');
    return [
      for (final (i, rate) in rates.indexed)
        Rating.fromJson({
          'id': 'r$i',
          'teacherId': teacherId,
          'rate': rate,
          'comment': 'Отзыв $i',
          'createdAt': '2026-01-15T10:00:00.000Z',
        }),
    ];
  }

  @override
  Future<Rating> rateTeacher(
    String teacherId,
    double rate,
    String comment,
  ) async {
    submissions.add(teacherId);
    return Rating.fromJson({
      'id': 'r1',
      'teacherId': teacherId,
      'rate': rate,
      'comment': comment,
      'createdAt': '2026-01-15T10:00:00.000Z',
    });
  }
}

// GET /api/ratings открыт только администрации (BE-05): остальным ролям запрос
// списка всегда отвечает 403.
void main() {
  setUpAll(() async {
    await initializeDateFormatting('ru');
    await initializeDateFormatting('en');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<_FakeRatingService> openScreen(
    WidgetTester tester,
    UserRole role, {
    List<int> rates = const [],
    Locale locale = const Locale('ru'),
    bool failList = false,
  }) async {
    final ratings = _FakeRatingService(rates)..failList = failList;
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(ProviderScope(
      overrides: [
        authProvider.overrideWith((ref) => _FakeAuthNotifier(role)),
        ratingServiceProvider.overrideWithValue(ratings),
        teachersProvider.overrideWith(
          (ref) async => [
            Teacher(id: 't1', firstName: 'Анна', lastName: 'Петрова', fullName: 'Петрова Анна'),
            Teacher(id: 't2', firstName: 'Семён', lastName: 'Королёв', fullName: 'Королёв Семён Петрович'),
            Teacher(id: 't3', firstName: 'Ольга', lastName: 'Быстрова', fullName: 'Быстрова Ольга Игоревна'),
          ],
        ),
      ],
      child: MaterialApp(
        locale: locale,
        supportedLocales: const [Locale('ru'), Locale('en')],
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        home: const TeacherRatingsScreen(),
      ),
    ));
    await tester.pumpAndSettle();

    return ratings;
  }

  Future<void> search(WidgetTester tester, String query) async {
    await tester.enterText(find.byType(TextField).first, query);
    await tester.pumpAndSettle();
  }

  Future<_FakeRatingService> selectTeacher(
    WidgetTester tester,
    UserRole role, {
    List<int> rates = const [],
    Locale locale = const Locale('ru'),
    bool failList = false,
  }) async {
    final ratings = await openScreen(tester, role, rates: rates, locale: locale, failList: failList);
    await search(tester, 'петрова');
    await tester.tap(find.text('Петрова Анна'));
    await tester.pumpAndSettle();
    return ratings;
  }

  testWidgets('учитель находится по фамилии, имени и отчеству без учёта регистра и ё', (tester) async {
    await openScreen(tester, UserRole.STUDENT);

    for (final query in ['КОРОЛЕ', 'семен', 'Королёв С', 'семён королев', ' петрови ']) {
      await search(tester, query);
      expect(find.text('Королёв Семён Петрович'), findsOneWidget, reason: query);
      expect(find.text('Быстрова Ольга Игоревна'), findsNothing, reason: query);
    }
  });

  testWidgets('совпадение по фамилии стоит выше совпадения по отчеству', (tester) async {
    await openScreen(tester, UserRole.STUDENT);
    await search(tester, 'петр');

    expect(tester.getTopLeft(find.text('Петрова Анна')).dy, lessThan(tester.getTopLeft(find.text('Королёв Семён Петрович')).dy));
  });

  testWidgets('если никто не найден, экран говорит об этом', (tester) async {
    await openScreen(tester, UserRole.STUDENT);
    await search(tester, 'ъъъ');

    expect(find.text('Никого не нашли'), findsOneWidget);
    expect(find.text('Отправить оценку'), findsNothing);
  });

  testWidgets('правка имени снимает выбор: оценка не уйдёт прежнему учителю', (tester) async {
    await selectTeacher(tester, UserRole.STUDENT);
    expect(find.text('Отправить оценку'), findsOneWidget);

    await search(tester, 'Быст');

    expect(find.text('Отправить оценку'), findsNothing);
  });

  testWidgets('крестик очищает выбор и снова показывает весь список', (tester) async {
    await selectTeacher(tester, UserRole.STUDENT);
    await tester.tap(find.byTooltip('Очистить'));
    await tester.pumpAndSettle();

    expect(find.text('Отправить оценку'), findsNothing);
    expect(find.text('Быстрова Ольга Игоревна'), findsOneWidget);
    expect(find.text('Королёв Семён Петрович'), findsOneWidget);
  });

  testWidgets('выбранные звёзды залиты, остальные — только контур', (tester) async {
    await selectTeacher(tester, UserRole.STUDENT);
    await tester.tap(find.byTooltip('Оценка 4 из 5'));
    await tester.pump();

    expect(find.byIcon(Icons.star_rounded), findsNWidgets(4));
    expect(find.byIcon(Icons.star_outline_rounded), findsOneWidget);
  });

  testWidgets('администратор получает список отзывов', (tester) async {
    final ratings = await selectTeacher(tester, UserRole.ADMIN);

    expect(ratings.listRequests, ['t1']);
    expect(find.text('Пока нет отзывов'), findsOneWidget);
  });

  testWidgets('учитель не запрашивает список отзывов', (tester) async {
    final ratings = await selectTeacher(tester, UserRole.TEACHER);

    expect(ratings.listRequests, isEmpty);
  });

  testWidgets('ученик не запрашивает список ни при выборе, ни после отправки',
      (tester) async {
    final ratings = await selectTeacher(tester, UserRole.STUDENT);

    // FL-18: автора видит администрация, полной анонимности экран не обещает
    expect(find.textContaining('анонимно'), findsNothing);
    expect(find.text('Учителя и другие ученики не увидят, кто написал отзыв'), findsOneWidget);

    await tester.enterText(find.byType(TextField).last, 'Отличные уроки');
    await tester.tap(find.text('Отправить оценку'));
    await tester.pumpAndSettle();

    expect(ratings.submissions, ['t1']);
    expect(ratings.listRequests, isEmpty);
  });

  testWidgets('администратор видит среднюю из 5 и число оценок', (tester) async {
    await selectTeacher(tester, UserRole.ADMIN, rates: [5, 4]);

    expect(find.text('4,5'), findsOneWidget);
    expect(find.text('из 5'), findsOneWidget);
    expect(find.text('По 2 оценкам'), findsOneWidget);
    expect(find.text('5 из 5'), findsOneWidget);
  });

  testWidgets('одна оценка названа в единственном числе, на английском тоже',
      (tester) async {
    await selectTeacher(tester, UserRole.ADMIN,
        rates: [4], locale: const Locale('en'));

    expect(find.text('4.0'), findsOneWidget);
    expect(find.text('out of 5'), findsOneWidget);
    expect(find.text('From 1 rating'), findsOneWidget);
    expect(find.text('Teacher ratings'), findsOneWidget);
  });

  testWidgets('ученику объяснена шкала и кто видит среднюю', (tester) async {
    await selectTeacher(tester, UserRole.STUDENT);

    expect(find.text('5 из 5'), findsOneWidget);
    expect(find.text('1 — плохо, 5 — отлично'), findsOneWidget);
    expect(find.text('Среднюю оценку и число ответов видит только администрация'),
        findsOneWidget);
    expect(find.text('Средняя оценка'), findsNothing);

    await tester.tap(find.byTooltip('Оценка 3 из 5'));
    await tester.pump();

    expect(find.text('3 из 5'), findsOneWidget);
  });

  testWidgets('сбой загрузки отзывов не выдаётся за их отсутствие',
      (tester) async {
    final ratings =
        await selectTeacher(tester, UserRole.ADMIN, failList: true);

    expect(find.text('Не удалось загрузить отзывы'), findsOneWidget);
    expect(find.text('Пока нет отзывов'), findsNothing);

    ratings.failList = false;
    await tester.tap(find.text('Повторить'));
    await tester.pumpAndSettle();

    expect(find.text('Пока нет отзывов'), findsOneWidget);
  });
}
