import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/announcement_provider.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/screens/main/home/news_card.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/services/api/announcement_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

import 'helpers/app_screens.dart' show loadFonts;

class _News extends AnnouncementService {
  _News(this.items);
  final List<Announcement> items;

  @override
  Future<List<Announcement>> getAnnouncements() async => items;
}

Announcement _item(int number, String content) => Announcement(
    id: '$number',
    title: 'Новость $number',
    content: content,
    createdAt: '2026-12-01');

const _short = 'Собрание в пятницу в актовом зале.';
final _long = 'Подробности события в гимназии. ' * 30;

Future<void> _pump(WidgetTester tester, List<Announcement> items,
    {double width = 390}) async {
  tester.view.physicalSize = Size(width, 3000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      announcementServiceProvider.overrideWithValue(_News(items)),
      currentUserProvider.overrideWithValue(User(
          id: 'student',
          email: 'student@example.org',
          firstName: 'Иван',
          lastName: 'Иванов',
          role: UserRole.STUDENT,
          isActive: true)),
    ],
    child: const MaterialApp(home: HomeScreen()),
  ));
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(seconds: 1));
  await tester.pump(const Duration(milliseconds: 400));
}

/// Нажатие на текст новости у левого или правого края экрана.
Future<void> _tapSide(WidgetTester tester, String title,
    {required bool right}) async {
  final width = tester.view.physicalSize.width;
  final y = tester.getCenter(find.text(title)).dy;
  await tester.tapAt(Offset(right ? width - 50 : 50, y));
  await _settle(tester);
}

void main() {
  late Directory tempDir;

  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting('ru');
    tempDir = await Directory.systemTemp.createTemp('hive_news_test_');
    Hive.init(tempDir.path);
    await OfflineCacheService().init();
  });

  tearDownAll(() async {
    await Hive.close();
    if (tempDir.existsSync()) await tempDir.delete(recursive: true);
  });

  testWidgets('FL-59: текст новости показан как пришёл с сервера', (tester) async {
    const content = 'Запись в лагерь откроется позже...';
    await _pump(tester, [
      Announcement(id: '1', title: 'Летний лагерь', content: content, createdAt: '2026-12-01'),
    ]);

    expect(find.text(content), findsOneWidget);
  });

  testWidgets('short news has no expand button', (tester) async {
    await _pump(tester, [_item(1, _short)]);

    expect(find.text(_short), findsOneWidget);
    expect(find.text('Читать полностью'), findsNothing);
    expect(find.text('Свернуть'), findsNothing);
    expect(find.text('Открыть'), findsOneWidget);
  });

  testWidgets('long news expands and collapses', (tester) async {
    await _pump(tester, [_item(1, _long)]);
    final collapsed = tester.getSize(find.text(_long)).height;

    await tester.tap(find.text('Читать полностью'));
    await _settle(tester);
    expect(tester.getSize(find.text(_long)).height, greaterThan(collapsed));

    await tester.tap(find.text('Свернуть'));
    await _settle(tester);
    expect(tester.getSize(find.text(_long)).height, collapsed);
    expect(find.text('Читать полностью'), findsOneWidget);
  });

  for (final (width, scale, button) in [
    (800.0, 1.0, false),
    (320.0, 1.0, true),
    (320.0, 2.0, true),
  ]) {
    testWidgets('the same text at $width dp, font x$scale: button=$button',
        (tester) async {
      tester.view.physicalSize = Size(width, 1600);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final items = [
        _item(1, 'Подробности события. ' * 12),
        _item(2, _short),
      ];
      await tester.pumpWidget(ProviderScope(
        overrides: [
          announcementProvider.overrideWith((ref) =>
              AnnouncementNotifier(_News(items))..setAnnouncements(items)),
        ],
        child: const MaterialApp(
            home: Scaffold(body: SingleChildScrollView(child: NewsCard()))),
      ));
      await _settle(tester);

      expect(find.text('Читать полностью'),
          button ? findsOneWidget : findsNothing);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('tap on the right and left side turns the news', (tester) async {
    await _pump(tester, [for (var i = 1; i <= 3; i++) _item(i, _short)]);

    await _tapSide(tester, 'Новость 1', right: false);
    expect(find.text('Новость 1'), findsOneWidget);

    await _tapSide(tester, 'Новость 1', right: true);
    expect(find.text('Новость 2'), findsOneWidget);
    expect(find.text('2/3'), findsOneWidget);

    await _tapSide(tester, 'Новость 2', right: true);
    await _tapSide(tester, 'Новость 3', right: true);
    expect(find.text('Новость 3'), findsOneWidget);

    await _tapSide(tester, 'Новость 3', right: false);
    expect(find.text('Новость 2'), findsOneWidget);
  });

  testWidgets('the next news opens collapsed', (tester) async {
    await _pump(tester, [_item(1, _long), _item(2, _long)]);
    await tester.tap(find.text('Читать полностью'));
    await _settle(tester);

    await _tapSide(tester, 'Новость 1', right: true);

    expect(find.text('Новость 2'), findsOneWidget);
    expect(find.text('Читать полностью'), findsOneWidget);
    expect(find.text('Свернуть'), findsNothing);
  });

  testWidgets('horizontal swipe turns the news, vertical one does not',
      (tester) async {
    await _pump(tester, [_item(1, _short), _item(2, _short)]);

    await tester.fling(find.text('Новость 1'), const Offset(0, -150), 1000);
    await _settle(tester);
    expect(find.text('Новость 1'), findsOneWidget);

    await tester.fling(find.text('Новость 1'), const Offset(-150, 0), 1000);
    await _settle(tester);
    expect(find.text('Новость 2'), findsOneWidget);
  });

  testWidgets('a single news has no paging controls', (tester) async {
    await _pump(tester, [_item(1, _short)]);

    expect(find.text('1/1'), findsNothing);
    expect(find.byTooltip('Следующая новость'), findsNothing);
  });

  testWidgets('"Open" shows the news instead of turning it', (tester) async {
    await _pump(tester, [_item(1, _short), _item(2, _short)]);

    await tester.tap(find.text('Открыть'));
    await _settle(tester);

    expect(find.byType(BottomSheet), findsOneWidget);
    expect(find.text('1/2'), findsOneWidget);
  });

  testWidgets('a refreshed list keeps the news being read', (tester) async {
    final notifier = AnnouncementNotifier(_News(const []))
      ..setAnnouncements([_item(1, _long), _item(2, _long)]);
    await tester.pumpWidget(ProviderScope(
      overrides: [announcementProvider.overrideWith((ref) => notifier)],
      child: const MaterialApp(
          home: Scaffold(body: SingleChildScrollView(child: NewsCard()))),
    ));
    await _settle(tester);
    await tester.tap(find.text('Читать полностью'));
    await _settle(tester);

    notifier.setAnnouncements(
        [_item(3, _long), _item(1, _long), _item(2, _long)]);
    await _settle(tester);
    expect(find.text('Новость 1'), findsOneWidget);
    expect(find.text('2/3'), findsOneWidget);
    expect(find.text('Свернуть'), findsOneWidget);

    notifier.setAnnouncements([_item(3, _long), _item(2, _long)]);
    await _settle(tester);
    expect(find.text('Новость 3'), findsOneWidget);
    expect(find.text('Читать полностью'), findsOneWidget);
  });
}
