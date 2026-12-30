import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/screens/main/edit_profile_screen.dart';
import 'package:primakov_app/screens/main/profile/public_profile_card.dart';
import 'package:primakov_app/screens/main/user_profile_detail_screen.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/user_service.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';

const _phone = '+7 (999) 222-33-44';
const _telegram = '@maria';

Map<String, Object?> _maria([Map<String, Object?> extra = const {}]) => {
      'id': 'u2', 'email': 'maria@primakov.school', 'firstName': 'Мария', 'lastName': 'Соколова', 'role': 'STUDENT',
      'phone': _phone, 'telegram': _telegram, 'birthDate': '2010-07-25', ...extra,
    };

class _SignedIn extends AuthNotifier {
  _SignedIn(User user) : super(AuthService(), UserService()) {
    state = AuthState(userId: user.id, token: 't', userRole: user.role, currentUser: user);
  }
}

/// Сервер: сохраняет присланные поля, профиль отдаёт как есть.
StubReply _server(Map<String, Object?> user, {bool saveFails = false}) => (RequestOptions o) {
      if (o.method == 'PUT') {
        if (saveFails) return errorReply(500, 'x');
        return jsonReply(200, {'status': 'success', 'data': {...user, ...o.data as Map<String, dynamic>}});
      }
      return jsonReply(200, {'status': 'success', 'data': {...user, 'todayLessons': <Object>[]}});
    };

Future<ApiStub> _pump(WidgetTester tester, Widget screen, Map<String, Object?> me, StubReply reply) async {
  final stub = ApiStub.install(reply);
  await pumpScreen(tester, screen,
      size: const Size(420, 2400), overrides: [authProvider.overrideWith((ref) => _SignedIn(User.fromJson(me)))]);
  await tester.pumpAndSettle();
  return stub;
}

Widget _card({VoidCallback? onError}) => Scaffold(
      body: Consumer(
        builder: (_, ref, __) =>
            PublicProfileCard(user: ref.watch(currentUserProvider), onPreview: () {}, onError: onError ?? () {}),
      ),
    );

SwitchListTile _tile(WidgetTester tester, String title) =>
    tester.widget<SwitchListTile>(find.widgetWithText(SwitchListTile, title));

void main() {
  setUpAll(initializeDateFormatting);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('переключатели (BE-307)', () {
    testWidgets('выключены по умолчанию; на сервер уходит только выбранный', (tester) async {
      final stub = await _pump(tester, _card(), _maria(), _server(_maria()));
      expect(_tile(tester, 'Показывать телефон').value, isFalse);
      expect(_tile(tester, 'Показывать Telegram').value, isFalse);

      await tester.tap(find.text('Показывать телефон'));
      await tester.pumpAndSettle();

      expect(stub.requests.single.data, {'showPhone': true});
      expect(_tile(tester, 'Показывать телефон').value, isTrue);
      expect(_tile(tester, 'Показывать Telegram').value, isFalse);
    });

    testWidgets('сервер не сохранил: значение прежнее, сообщено об ошибке', (tester) async {
      var errors = 0;
      await _pump(tester, _card(onError: () => errors++), _maria(), _server(_maria(), saveFails: true));

      await tester.tap(find.text('Показывать Telegram'));
      await tester.pumpAndSettle();

      expect(errors, 1);
      expect(_tile(tester, 'Показывать Telegram').value, isFalse);
      expect(_tile(tester, 'Показывать Telegram').onChanged, isNotNull);
    });

    testWidgets('пустой контакт открыть нельзя, а закрыть можно', (tester) async {
      final me = _maria({'phone': null, 'telegram': '', 'showTelegram': true});
      await _pump(tester, _card(), me, _server(me));

      expect(_tile(tester, 'Показывать телефон').onChanged, isNull);
      expect(_tile(tester, 'Показывать Telegram').onChanged, isNotNull);
    });
  });

  group('карточка человека', () {
    final viewer = {'id': 'u1', 'email': 'u1@primakov.school', 'firstName': 'Иван', 'lastName': 'Петров', 'role': 'STUDENT'};

    testWidgets('сервер больше не присылает телефон: старый из списка не показан', (tester) async {
      await _pump(tester, UserProfileDetailScreen(initialUser: User.fromJson(_maria())), viewer,
          _server({..._maria(), 'phone': null}));

      expect(find.text(_phone), findsNothing);
      expect(find.text('Звонок'), findsNothing);
      expect(find.text(_telegram), findsOneWidget);
    });

    testWidgets('свой профиль показан глазами других', (tester) async {
      final me = _maria({'showTelegram': true});
      await _pump(tester, UserProfileDetailScreen(initialUser: User.fromJson(me)), me, _server(me));

      expect(find.text('Так ваш профиль видят другие'), findsOneWidget);
      expect(find.text(_phone), findsNothing);
      expect(find.text('Дата рождения'), findsNothing);
      expect(find.text(_telegram), findsOneWidget);
    });
  });

  testWidgets('стёртый телефон уходит на сервер пустым, а не остаётся прежним', (tester) async {
    final stub = await _pump(tester, const EditProfileScreen(), _maria(), _server(_maria()));

    await tester.enterText(find.widgetWithText(TextFormField, _phone), '');
    await tester.pump();
    await tester.tap(find.text('Сохранить изменения'));
    await tester.pumpAndSettle();

    expect(stub.requests.single.data, containsPair('phone', ''));
  });
}
