import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/providers/quote_provider.dart';
import 'package:primakov_app/providers/school_day_provider.dart';
import 'package:primakov_app/screens/main/home/quote_card.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/services/api/quote_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart' show loadFonts;

class _Quotes extends QuoteService {
  _Quotes(this.reply) : super(Dio());
  Future<Quote?> Function() reply;
  int calls = 0;

  @override
  Future<Quote?> getToday() {
    calls++;
    return reply();
  }
}

Quote _quote(String text, {String? author}) =>
    Quote(id: text, text: text, author: author);

Future<void> _settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(seconds: 1));
}

void main() {
  late Directory tempDir;

  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting('ru');
    tempDir = await Directory.systemTemp.createTemp('hive_quote_test_');
    Hive.init(tempDir.path);
    await OfflineCacheService().init();
  });

  tearDownAll(() async {
    await Hive.close();
    if (tempDir.existsSync()) await tempDir.delete(recursive: true);
  });

  Future<void> pumpCard(WidgetTester tester, _Quotes quotes,
          {String lang = 'ru', List<Override> overrides = const []}) =>
      pumpScreen(tester, const Scaffold(body: QuoteCard()),
          lang: lang,
          overrides: [
            quoteServiceProvider.overrideWithValue(quotes),
            ...overrides
          ]);

  for (final (lang, title) in [('ru', 'МЫСЛЬ ДНЯ'), ('en', 'QUOTE OF THE DAY')]) {
    testWidgets('shows the quote and its author ($lang)', (tester) async {
      await pumpCard(tester,
          _Quotes(() async => _quote('Век живи — век учись.', author: 'Пословица')),
          lang: lang);
      await _settle(tester);

      expect(find.text(title), findsOneWidget);
      expect(find.text('Век живи — век учись.'), findsOneWidget);
      expect(find.text('— Пословица'), findsOneWidget);
    });
  }

  for (final (lang, text, author) in [
    ('en', 'Live and learn.', '— Proverb'),
    ('ru', 'Век живи — век учись.', '— Пословица'),
  ]) {
    testWidgets('shows the text of the interface language ($lang)', (tester) async {
      await pumpCard(
          tester,
          _Quotes(() async => Quote(
              id: 'q',
              text: 'Век живи — век учись.',
              textEn: 'Live and learn.',
              author: 'Пословица',
              authorEn: 'Proverb')),
          lang: lang);
      await _settle(tester);

      expect(find.text(text), findsOneWidget);
      expect(find.text(author), findsOneWidget);
    });
  }

  testWidgets('without a translation the English screen keeps Russian', (tester) async {
    await pumpCard(tester, _Quotes(() async => _quote('Только по-русски', author: 'Автор')),
        lang: 'en');
    await _settle(tester);

    expect(find.text('Только по-русски'), findsOneWidget);
    expect(find.text('— Автор'), findsOneWidget);
  });

  testWidgets('without an author there is no dash', (tester) async {
    await pumpCard(tester, _Quotes(() async => _quote('Текст')));
    await _settle(tester);

    expect(find.text('Текст'), findsOneWidget);
    expect(find.textContaining('—'), findsNothing);
  });

  testWidgets('empty list and a failed request hide the card', (tester) async {
    for (final reply in <Future<Quote?> Function()>[
      () async => null,
      () async => throw Exception('offline'),
    ]) {
      await pumpCard(tester, _Quotes(reply));
      await _settle(tester);
      expect(find.text('МЫСЛЬ ДНЯ'), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('a new school day loads a new quote', (tester) async {
    final day = StateProvider((ref) => '2026-10-05');
    final quotes = _Quotes(() async => _quote('Вчерашняя'));
    await pumpCard(tester, quotes, overrides: [
      schoolDayProvider.overrideWith((ref) => ref.watch(day)),
    ]);
    await _settle(tester);
    expect(find.text('Вчерашняя'), findsOneWidget);

    quotes.reply = () async => _quote('Сегодняшняя');
    ProviderScope.containerOf(tester.element(find.byType(QuoteCard)))
        .read(day.notifier)
        .state = '2026-10-06';
    await _settle(tester);

    expect(find.text('Сегодняшняя'), findsOneWidget);
    expect(find.text('Вчерашняя'), findsNothing);
  });

  testWidgets('pull to refresh asks for the quote, a failure keeps the old one',
      (tester) async {
    final quotes = _Quotes(() async => _quote('Цитата с сервера'));
    await pumpScreen(tester, const HomeScreen(), size: const Size(390, 3000), overrides: [
      quoteServiceProvider.overrideWithValue(quotes),
      currentUserProvider.overrideWithValue(User(
          id: 'student',
          email: 'student@example.org',
          firstName: 'Иван',
          lastName: 'Иванов',
          role: UserRole.STUDENT,
          isActive: true)),
    ]);
    await _settle(tester);
    expect(find.text('Цитата с сервера'), findsOneWidget);
    expect(find.textContaining('Учиться побеждать'), findsNothing);
    final before = quotes.calls;

    quotes.reply = () async => throw Exception('offline');
    tester
        .widget<RefreshIndicator>(find.byType(RefreshIndicator))
        .onRefresh();
    await _settle(tester);

    expect(quotes.calls, before + 1);
    expect(find.text('Цитата с сервера'), findsOneWidget);
  });

  group('QuoteService', () {
    QuoteService service(StubReply reply) =>
        QuoteService(Dio()..httpClientAdapter = ApiStub(reply));

    test('reads today quote, author may be absent', () async {
      final quote = await service((options) {
        expect(options.path, '/quotes/today');
        return jsonReply(200, {
          'status': 'success',
          'data': {'id': 'q1', 'text': 'Текст', 'textEn': 'Text', 'author': null}
        });
      }).getToday();
      expect((quote!.id, quote.text, quote.textEn, quote.author), ('q1', 'Текст', 'Text', null));
    });

    test('empty list is null, a server error is thrown', () async {
      expect(
          await service((_) => jsonReply(200, {'status': 'success', 'data': null}))
              .getToday(),
          isNull);
      await expectLater(
          service((_) => errorReply(500, 'x')).getToday(), throwsException);
    });
  });
}
