import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/screens/main/home/news_card.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

/// Главная на планшете раскладывает блоки плитками на всю ширину (FL-70).
void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  Finder card(String text) =>
      find.ancestor(of: find.text(text), matching: find.byType(InkWell)).first;
  final news = find.byType(NewsCard);

  testWidgets('на телефоне одна колонка в прежнем порядке', (tester) async {
    await pumpApp(tester, const HomeScreen(), boarding: true);
    final schedule = tester.getRect(card('Мое расписание'));
    final deadlines = tester.getRect(card('Дедлайны'));

    expect(schedule.width, closeTo(390 - 32, 3));
    expect(deadlines.top, greaterThan(schedule.bottom));
    expect(tester.getRect(find.text('Самоотметка')).top, greaterThan(deadlines.bottom));
    expect(tester.getRect(news).top, greaterThan(tester.getRect(find.text('Самоотметка')).bottom));
  });

  for (final width in [720.0, 768.0, 1024.0]) {
    testWidgets('$width: две колонки до краёв, чек-ин слева, новости справа', (tester) async {
      await pumpApp(tester, const HomeScreen(), width: width, boarding: true);
      final schedule = tester.getRect(card('Мое расписание'));
      final right = tester.getRect(news);

      expect(schedule.left, closeTo(16, 2));
      expect(right.right, closeTo(width - 16, 2));
      expect(right.left, greaterThan(schedule.right));
      expect(right.width, closeTo(schedule.width, 3));
      expect(tester.getRect(find.text('Самоотметка')).right, lessThan(right.left));
      expect(right.top, lessThan(schedule.top));
    });
  }

  for (final width in [1100.0, 1440.0]) {
    testWidgets('$width: три колонки до краёв', (tester) async {
      await pumpApp(tester, const HomeScreen(), width: width, boarding: true);
      final checkIn = tester.getRect(find.text('Самоотметка'));
      final schedule = tester.getRect(card('Мое расписание'));
      final right = tester.getRect(news);

      expect(checkIn.left, lessThan(schedule.left));
      expect(schedule.left, greaterThan(width / 3 - 16));
      expect(right.left, greaterThan(schedule.right));
      expect(right.right, closeTo(width - 16, 2));
      expect(right.top, closeTo(schedule.top, 2));
    });
  }

  for (final role in ['STUDENT', 'TEACHER', 'STAFF']) {
    for (final lang in ['ru', 'en']) {
      for (final width in [720.0, 1100.0]) {
        testWidgets('без переполнений при крупном шрифте: $role $lang $width', (tester) async {
          tester.platformDispatcher.textScaleFactorTestValue = 1.5;
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
          await pumpApp(tester, const HomeScreen(), role: role, lang: lang, width: width, boarding: true);
          expect(tester.takeException(), isNull);
          expect(news, findsOneWidget);
        });
      }
    }
  }

  testWidgets('диктор читает колонку целиком, а не строками через весь экран', (tester) async {
    final handle = tester.ensureSemantics();
    await pumpApp(tester, const HomeScreen(), width: 768, boarding: true);
    final labels = tester.semantics.simulatedAccessibilityTraversal().map((n) => n.label).toList();
    int at(String text) => labels.indexWhere((l) => l.contains(text));

    expect(at('Самоотметка'), greaterThanOrEqualTo(0));
    expect(at('Столовая'), greaterThan(at('Самоотметка')));
    expect(at('Новости гимназии'), greaterThan(at('Столовая')));
    handle.dispose();
  });

  for (final width in [768.0, 1280.0]) {
    testWidgets('$width: у сотрудника нет дедлайнов, оценок и чек-ина', (tester) async {
      await pumpApp(tester, const HomeScreen(), role: 'STAFF', width: width);
      expect(find.text('Столовая'), findsOneWidget);
      expect(find.text('Дедлайны'), findsNothing);
      expect(find.text('Калькулятор'), findsNothing);
      expect(find.text('Самоотметка'), findsNothing);
    });
  }

  testWidgets('истории: сверху справа в двух колонках, слева в трёх', (tester) async {
    Future<Rect> story(double width) async {
      await pumpApp(tester, const HomeScreen(), width: width, reply: (o) => jsonReply(200, {
            'status': 'success',
            'data': o.path == '/stories'
                ? [
                    {'id': 's1', 'title': 'Турнир', 'description': 'Текст', 'viewed': false, 'createdAt': '2026-12-20T10:00:00.000Z', 'expiresAt': '2099-12-20T10:00:00.000Z'}
                  ]
                : <Object>[],
          }));
      return tester.getRect(find.text('Турнир'));
    }

    final two = await story(800);
    expect(two.left, greaterThan(400));
    expect(two.bottom, lessThan(tester.getRect(news).top));

    await tester.pumpWidget(const SizedBox());
    final three = await story(1280);
    expect(three.right, lessThan(1280 / 3));
  });

  testWidgets('поворот планшета не сбрасывает открытую новость', (tester) async {
    await pumpApp(tester, const HomeScreen(), width: 800, reply: (o) => jsonReply(200, {
          'status': 'success',
          'data': o.path == '/announcements'
              ? [
                  for (final n in ['Первая', 'Вторая'])
                    {'id': n, 'title': n, 'content': 'Текст', 'category': 'EVENTS', 'createdAt': '2026-12-20T10:00:00.000Z'}
                ]
              : <Object>[],
        }));
    await tester.tapAt(tester.getRect(news).center + const Offset(80, 0));
    await tester.pumpAndSettle();
    final opened = find.text('Первая').evaluate().isEmpty ? 'Вторая' : 'Первая';
    expect(find.text('2/2'), findsOneWidget);

    tester.view.physicalSize = const Size(1280, 800);
    await tester.pump();
    await tester.pump();
    expect(find.text(opened), findsOneWidget);
    expect(find.text('2/2'), findsOneWidget);
  });
}
