import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/providers/deadline_provider.dart';
import 'package:primakov_app/screens/main/boarding_screen.dart';
import 'package:primakov_app/screens/main/deadline_screen.dart';
import 'package:primakov_app/screens/main/settings_screen.dart';
import 'package:primakov_app/main.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/deadline_service.dart';
import 'package:primakov_app/services/api/user_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

Map<String, Object?> _deadline(String status) => {
      'id': 'dl1',
      'title': 'Реферат',
      'description': '',
      'dueDate': '2026-12-30T22:30:00.000Z',
      'userId': 'u1',
      'status': status,
      'createdAt': '2026-12-20T10:00:00.000Z',
    };

/// Надпись внутри [button] нарисована целиком, а не срезана по высоте.
void _expectLabelFits(WidgetTester tester, String label) {
  final text = find.descendant(of: find.byWidgetPredicate((w) => w is ButtonStyleButton), matching: find.text(label));
  final paragraph = tester.renderObject<RenderParagraph>(find.descendant(of: text, matching: find.byType(RichText)));
  expect(paragraph.size.height, greaterThanOrEqualTo(paragraph.getMaxIntrinsicHeight(paragraph.size.width)), reason: label);
  final button = find.ancestor(of: text, matching: find.byWidgetPredicate((w) => w is ButtonStyleButton));
  expect(tester.getSize(button).height, greaterThanOrEqualTo(48), reason: label);
}

void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('FL-05: SUPERADMIN получает права администратора', () {
    Map<String, Object?> user(String role) => {'id': 'u1', 'email': 'a@example.org', 'firstName': 'Анна', 'lastName': 'Петрова', 'role': role, 'isActive': true};

    test('из ответа API', () {
      expect(User.fromJson(user('SUPERADMIN')).role, UserRole.ADMIN);
      expect(User.fromJson(user('GUEST')).role, UserRole.STUDENT);
    });

    for (final (cached, role) in [('SUPERADMIN', UserRole.ADMIN), ('ADMIN', UserRole.ADMIN), ('STAFF', UserRole.STAFF), ('GUEST', UserRole.STUDENT)]) {
      testWidgets('из кэша без связи: $cached', (tester) async {
        SharedPreferences.setMockInitialValues({'auth_token': 'token', 'user_id': 'u1', 'user_role': cached});
        ApiStub.install(offline);
        final auth = AuthNotifier(AuthService(), UserService());
        addTearDown(auth.dispose);
        await tester.pump(const Duration(seconds: 1));
        expect(auth.state.userRole, role);
        expect(auth.state.isAdmin, role == UserRole.ADMIN);
      });
    }
  });

  group('FL-12: срок дедлайна', () {
    test('уходит на сервер в UTC', () async {
      final stub = ApiStub.install((_) => jsonReply(200, {'status': 'success', 'data': _deadline('PENDING')}));
      final local = DateTime(2026, 12, 30, 18, 45);
      await DeadlineService().createDeadline(Deadline(
          id: '', title: 'Реферат', description: '', dueDate: local.toIso8601String(), userId: 'u1', status: DeadlineStatus.PENDING, createdAt: ''));
      final sent = (stub.requests.single.data as Map)['dueDate'] as String;
      expect(sent, endsWith('Z'));
      expect(DateTime.parse(sent), local.toUtc());
    });

    testWidgets('показан по местному времени', (tester) async {
      final time = DateFormat('HH:mm').format(DateTime.utc(2026, 12, 30, 22, 30).toLocal());
      await pumpApp(tester, const DeadlineScreen(),
          reply: (_) => jsonReply(200, {'status': 'success', 'data': [_deadline('PENDING')]}));
      expect(find.textContaining(time), findsOneWidget);
    });
  });

  test('FL-13: на сервер уходит целевой статус', () async {
    final stub = ApiStub.install((_) => jsonReply(200, {'status': 'success', 'data': _deadline('COMPLETED')}));
    final notifier = DeadlineNotifier(DeadlineService())..setDeadlines([Deadline.fromJson(_deadline('PENDING'))]);
    addTearDown(notifier.dispose);

    await notifier.completeDeadline('dl1');
    await notifier.completeDeadline('dl1');

    expect(stub.requests.map((r) => r.path), everyElement('/deadlines/dl1/complete'));
    expect(stub.requests.map((r) => r.data), [
      {'status': 'COMPLETED'},
      {'status': 'PENDING'},
    ]);
  });

  for (final scale in [1.0, 1.5, 2.0]) {
    testWidgets('FL-60: главная на 320 dp, шрифт ×$scale', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      for (final role in ['STUDENT', 'TEACHER', 'STAFF']) {
        await pumpApp(tester, const MainNavigator(), role: role, width: 320);
        expect(tester.takeException(), isNull, reason: role);
        await tester.pumpWidget(const SizedBox());
      }
    });
  }

  for (final scale in [1.0, 2.0]) {
    testWidgets('FL-62: надписи кнопок целиком, шрифт ×$scale', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

      await pumpApp(tester, const SettingsScreen());
      await tester.scrollUntilVisible(find.text('Выйти из аккаунта'), 200, scrollable: find.byType(Scrollable).first);
      _expectLabelFits(tester, 'Выйти из аккаунта');
      await tester.pumpWidget(const SizedBox());

      await pumpApp(tester, const BoardingScreen());
      _expectLabelFits(tester, 'Самоотметка');
      final open = find.text('Оформить');
      await tester.scrollUntilVisible(open, 200, scrollable: find.byType(Scrollable).first);
      await tester.tap(open);
      await tester.pumpAndSettle();
      _expectLabelFits(tester, 'Подать заявление на выезд');
      expect(tester.takeException(), isNull);
    });
  }
}
