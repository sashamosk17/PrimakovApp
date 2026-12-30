import 'package:clock/clock.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/screens/main/profile/personal_data_card.dart';
import 'package:primakov_app/screens/main/profile_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

Map<String, Object?> _deadline(String id, String title, String status, String? due) => {
      'id': id, 'title': title, 'description': '', 'dueDate': due, 'userId': 'u1', 'status': status,
      'createdAt': '2026-12-01T10:00:00.000Z',
    };

final _deadlines = [
  _deadline('1', 'Давно пора', 'PENDING', '2001-01-01T10:00:00.000Z'),
  _deadline('2', 'Дальний проект', 'PENDING', '2099-05-20T10:00:00.000Z'),
  _deadline('3', 'Реферат по истории', 'PENDING', '2099-03-10T10:00:00.000Z'),
  _deadline('4', 'Когда-нибудь', 'PENDING', null),
  _deadline('5', 'Готово', 'COMPLETED', '2001-01-01T10:00:00.000Z'),
];

StubReply _server({bool deadlinesFail = false, bool saveFails = false, String role = 'STUDENT'}) => (RequestOptions o) {
      if (o.path.startsWith('/deadlines')) {
        return deadlinesFail ? errorReply(500, 'x') : jsonReply(200, {'status': 'success', 'data': _deadlines});
      }
      if (o.path == '/users/me/notifications') {
        if (o.method == 'PUT') {
          return saveFails ? errorReply(500, 'x') : jsonReply(200, {'status': 'success', 'data': o.data as Object});
        }
        return jsonReply(200, {'status': 'success', 'data': <String, Object>{}});
      }
      if (o.path == '/users/me') {
        return jsonReply(200, {
          'status': 'success',
          'data': {'id': 'u1', 'email': 'u1@primakov.school', 'firstName': 'Ольга', 'lastName': 'Смирнова', 'role': role},
        });
      }
      return jsonReply(200, {'status': 'success', 'data': <Object>[]});
    };

Finder _numberOf(String label) =>
    find.descendant(of: find.ancestor(of: find.text(label), matching: find.byType(Column)).first, matching: find.byType(Text));

String _count(WidgetTester tester, String label) => tester.widget<Text>(_numberOf(label).first).data!;

Future<void> _openNotifications(WidgetTester tester) async {
  await tester.ensureVisible(find.text('Уведомления'));
  await tester.tap(find.text('Уведомления'));
  await tester.pumpAndSettle();
}

Switch _switchOf(WidgetTester tester, String title) => tester.widget<Switch>(
    find.descendant(of: find.widgetWithText(SwitchListTile, title), matching: find.byType(Switch)));

void main() {
  setUpAll(() async {
    await initializeDateFormatting();
    await loadFonts();
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('ученик видит сводку дедлайнов, а среднего балла и посещаемости нет (FL-76)', (tester) async {
    await pumpApp(tester, const ProfileScreen(), reply: _server());

    expect(_count(tester, 'К сдаче'), '3');
    expect(_count(tester, 'Просрочено'), '1');
    expect(_count(tester, 'Сдано'), '1');
    expect(find.text('Реферат по истории'), findsOneWidget);
    expect(find.text('Ближайший срок — 10 марта'), findsOneWidget);
    expect(find.textContaining(RegExp('средний балл|посещаемость', caseSensitive: false)), findsNothing);
  });

  testWidgets('дедлайны не загрузились: прочерки и повтор, а не нули', (tester) async {
    await pumpApp(tester, const ProfileScreen(), reply: _server(deadlinesFail: true));

    for (final label in ['К сдаче', 'Просрочено', 'Сдано']) {
      expect(_count(tester, label), '—');
    }
    expect(find.text('Повторить'), findsOneWidget);
  });

  testWidgets('у учителя сводки дедлайнов нет', (tester) async {
    await pumpApp(tester, const ProfileScreen(), role: 'TEACHER', reply: _server(role: 'TEACHER'));

    expect(find.text('К сдаче'), findsNothing);
    expect(find.text('Личные данные'), findsOneWidget);
  });

  testWidgets('незаполненные личные данные не подменяются выдуманными', (tester) async {
    await pumpApp(tester, const ProfileScreen(), reply: _server());

    expect(find.text('Не указано'), findsNWidgets(3));
    expect(find.text('u1@primakov.school'), findsOneWidget);
  });

  test('дата рождения с возрастом', () {
    withClock(Clock.fixed(DateTime.utc(2026, 12, 30, 9)), () {
      expect(birthDateWithAge('2010-10-10', 'ru'), '10 октября 2010 · 16 лет');
      expect(birthDateWithAge('2005-12-30T00:00:00.000Z', 'ru'), '30 декабря 2005 · 21 год');
      expect(birthDateWithAge('2004-12-31', 'ru'), '31 декабря 2004 · 21 год');
      expect(birthDateWithAge('2015-12-31', 'ru'), '31 декабря 2015 · 10 лет');
      expect(birthDateWithAge('2003-01-02', 'en'), '2 January 2003 · 23 y.o.');
      expect(birthDateWithAge('неизвестно', 'ru'), 'неизвестно');
      expect(birthDateWithAge(null, 'ru'), isNull);
    });
  });

  group('уведомления', () {
    testWidgets('общий переключатель отключает темы, сервер получает новые настройки', (tester) async {
      await pumpApp(tester, const ProfileScreen(), reply: _server());
      final stub = ApiStub.install(_server());
      await _openNotifications(tester);

      await tester.tap(find.text('Push-уведомления'));
      await tester.pumpAndSettle();

      final sent = stub.requests.singleWhere((r) => r.method == 'PUT');
      expect(sent.data, containsPair('pushEnabled', false));
      expect(_switchOf(tester, 'Push-уведомления').value, isFalse);
      expect(_switchOf(tester, 'Объявления').onChanged, isNull);
      expect(find.text('Выключены'), findsOneWidget);
    });

    testWidgets('сервер не принял: переключатель возвращается, показана ошибка', (tester) async {
      await pumpApp(tester, const ProfileScreen(), reply: _server(saveFails: true));
      await _openNotifications(tester);

      await tester.tap(find.text('Объявления'));
      await tester.pumpAndSettle();

      expect(_switchOf(tester, 'Объявления').value, isTrue);
      expect(find.textContaining('Не удалось сохранить'), findsOneWidget);
    });
  });

  for (final (width, scale, dark, lang) in [
    (320.0, 1.0, false, 'ru'),
    (320.0, 2.0, true, 'ru'),
    (320.0, 2.0, false, 'en'),
    (1024.0, 1.0, true, 'ru'),
  ]) {
    testWidgets('профиль и настройки уведомлений помещаются: $width px, шрифт $scale, $lang', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await pumpApp(tester, const ProfileScreen(), width: width, dark: dark, lang: lang, reply: _server());
      expect(tester.takeException(), isNull);

      expect(tester.getSize(find.byType(PersonalDataCard)).width, lessThanOrEqualTo(640));
      final title = find.text(lang == 'ru' ? 'Уведомления' : 'Notifications');
      await tester.ensureVisible(title);
      await tester.tap(title);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
