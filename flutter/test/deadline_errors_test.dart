import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/screens/main/deadline_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

ResponseBody _list(List<Object> items) => jsonReply(200, {'status': 'success', 'data': items});

const _deadline = {
  'id': 'dl1',
  'title': 'Реферат',
  'description': '',
  'dueDate': null,
  'userId': 'u1',
  'status': 'PENDING',
  'createdAt': '2026-12-20T10:00:00.000Z',
};

/// FL-67: сбои на экране «Дедлайны» видны и поправимы.
void main() {
  setUpAll(initializeDateFormatting);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  bool isList(RequestOptions request) => request.path == '/deadlines';

  Finder checkbox() => find.bySemanticsLabel('Выполнено: Реферат');

  double cardOpacity(WidgetTester tester) => tester
      .widgetList<FadeTransition>(find.ancestor(of: find.text('Реферат'), matching: find.byType(FadeTransition)))
      .fold(1, (value, fade) => value * fade.opacity.value);

  testWidgets('список не загрузился: ошибка и «Повторить» вместо «нет дедлайнов»', (tester) async {
    var broken = true;
    await pumpApp(tester, const DeadlineScreen(),
        reply: (request) => isList(request) && broken ? errorReply(500, 'pg: relation') : _list(isList(request) ? [_deadline] : []));

    expect(find.text('Нет активных дедлайнов'), findsNothing);
    expect(find.textContaining('Не удалось загрузить'), findsOneWidget);

    broken = false;
    await tester.tap(find.text('Повторить'));
    await tester.pumpAndSettle();
    expect(find.text('Реферат'), findsOneWidget);
    expect(find.text('Повторить'), findsNothing);
  });

  testWidgets('на вкладке «Выполненные» при сбое тоже ошибка', (tester) async {
    await pumpApp(tester, const DeadlineScreen(), lang: 'en', reply: (request) => isList(request) ? errorReply(500, 'x') : _list([]));
    await tester.tap(find.text('Выполненные'));
    await tester.pumpAndSettle();
    expect(find.text('Нет выполненных дедлайнов'), findsNothing);
    expect(find.text('Retry'), findsOneWidget);
  });

  testWidgets('без сбоя пустой список остаётся пустым', (tester) async {
    await pumpApp(tester, const DeadlineScreen(), reply: (_) => _list([]));
    expect(find.text('Нет активных дедлайнов'), findsOneWidget);
    expect(find.text('Повторить'), findsNothing);
  });

  testWidgets('обновление не удалось: список остаётся, сбой показан', (tester) async {
    var broken = false;
    await pumpApp(tester, const DeadlineScreen(),
        reply: (request) => isList(request) && broken ? errorReply(500, 'x') : _list(isList(request) ? [_deadline] : []));
    broken = true;
    await tester.fling(find.text('Реферат'), const Offset(0, 400), 1000);
    await tester.pumpAndSettle();
    expect(find.text('Реферат'), findsOneWidget);
    expect(find.textContaining('Не удалось загрузить'), findsOneWidget);
  });

  testWidgets('отметка не сохранилась: сообщение и карточка на месте', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpApp(tester, const DeadlineScreen(),
        reply: (request) => isList(request) ? _list([_deadline]) : request.path.endsWith('/complete') ? errorReply(500, 'x') : _list([]));

    await tester.tap(checkbox());
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }

    expect(tester.takeException(), isNull);
    expect(find.textContaining('Отметка не сохранилась'), findsOneWidget);
    expect(cardOpacity(tester), 1);
    // Список загружен: сбой отметки не превращается в ошибку загрузки
    expect(find.text('Повторить'), findsNothing);
    semantics.dispose();
  });

  testWidgets('удачная отметка убирает карточку, повторное нажатие не отправляет второй запрос', (tester) async {
    final semantics = tester.ensureSemantics();
    var sent = 0;
    await pumpApp(tester, const DeadlineScreen(), reply: (request) {
      if (request.path.endsWith('/complete')) sent++;
      return _list(isList(request) ? [_deadline] : []);
    });

    final target = checkbox();
    await tester.tap(target);
    await tester.pump(const Duration(milliseconds: 50));
    await tester.tap(target);
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));

    expect(sent, 1);
    expect(find.text('Реферат'), findsNothing);
    expect(find.textContaining('Отметка не сохранилась'), findsNothing);
    await tester.pump(const Duration(seconds: 10));
    semantics.dispose();
  });
}
