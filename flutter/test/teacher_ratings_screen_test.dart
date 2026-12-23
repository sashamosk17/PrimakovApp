import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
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
  final List<String> listRequests = [];
  final List<String> submissions = [];

  @override
  Future<List<Rating>> getTeacherRatings(String teacherId) async {
    listRequests.add(teacherId);
    return [];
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
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<_FakeRatingService> selectTeacher(
    WidgetTester tester,
    UserRole role,
  ) async {
    final ratings = _FakeRatingService();
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(ProviderScope(
      overrides: [
        authProvider.overrideWith((ref) => _FakeAuthNotifier(role)),
        ratingServiceProvider.overrideWithValue(ratings),
        teachersProvider.overrideWith(
          (ref) async => [
            Teacher(
              id: 't1',
              firstName: 'Анна',
              lastName: 'Петрова',
              fullName: 'Анна Петрова',
            ),
          ],
        ),
      ],
      child: const MaterialApp(home: TeacherRatingsScreen()),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.byType(DropdownButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Анна Петрова').last);
    await tester.pumpAndSettle();
    return ratings;
  }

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

    await tester.enterText(find.byType(TextField), 'Отличные уроки');
    await tester.tap(find.text('Отправить оценку'));
    await tester.pumpAndSettle();

    expect(ratings.submissions, ['t1']);
    expect(ratings.listRequests, isEmpty);
  });
}
