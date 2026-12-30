import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/screens/main/deadline_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

Map<String, Object?> _deadline({String id = 'dl1', String title = 'Реферат', String? dueDate, String? subject}) => {
      'id': id,
      'title': title,
      'description': '',
      'dueDate': dueDate,
      'userId': 'u1',
      'status': 'PENDING',
      'subject': subject,
      'createdAt': '2026-12-20T10:00:00.000Z',
    };

StubReply _server({List<Object> existing = const [], StubReply? onPost}) => (o) {
      if (o.method != 'POST') return jsonReply(200, {'status': 'success', 'data': existing});
      if (onPost != null) return onPost(o);
      final body = o.data as Map;
      return jsonReply(201, {
        'status': 'success',
        'data': _deadline(id: 'new', title: body['title'] as String, dueDate: body['dueDate'] as String?, subject: body['subject'] as String?),
      });
    };

/// Экран дедлайнов с открытой формой добавления.
Future<ApiStub> _openForm(WidgetTester tester, StubReply reply, {String lang = 'ru', double width = 390, bool dark = false}) async {
  await pumpApp(tester, const DeadlineScreen(), reply: reply, lang: lang, width: width, dark: dark);
  final stub = ApiStub.install(reply);
  await tester.tap(find.byIcon(LucideIcons.plus));
  await tester.pumpAndSettle();
  return stub;
}

Finder _field(String hint) => find.widgetWithText(TextFormField, hint);

Future<void> _save(WidgetTester tester, [String label = 'Сохранить']) async {
  await tester.ensureVisible(find.text(label));
  await tester.tap(find.text(label));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
  await tester.pump(const Duration(milliseconds: 500));
}

void main() {
  setUpAll(() async {
    await loadFonts();
    await initializeDateFormatting();
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('FL-66: форма дедлайна', () {
    testWidgets('сохраняет дедлайн с одним названием и показывает его в «Без срока»', (tester) async {
      final stub = await _openForm(tester, _server());

      await tester.enterText(_field('Что нужно сделать'), '  Купить тетради ');
      await _save(tester);

      final post = stub.requests.singleWhere((r) => r.method == 'POST');
      expect(post.data, {'title': 'Купить тетради'});
      expect(find.text('Новый дедлайн'), findsNothing);
      expect(find.text('Купить тетради'), findsOneWidget);
      expect(find.text('Без срока'), findsWidgets);
    });

    testWidgets('без названия не отправляет и пишет ошибку под полем', (tester) async {
      final stub = await _openForm(tester, _server());

      await tester.enterText(_field('Что нужно сделать'), '   ');
      await _save(tester);

      expect(find.text('Введите название'), findsOneWidget);
      expect(stub.requests.where((r) => r.method == 'POST'), isEmpty);
    });

    testWidgets('после выбора даты время — 23:59, срок уходит в UTC; дату можно убрать', (tester) async {
      final stub = await _openForm(tester, _server());
      await tester.enterText(_field('Что нужно сделать'), 'Эссе');

      await tester.tap(find.byIcon(LucideIcons.calendarDays));
      await tester.pumpAndSettle();
      await tester.tap(find.text('ОК'));
      await tester.pumpAndSettle();
      expect(find.text('23:59'), findsOneWidget);

      await _save(tester);
      final now = DateTime.now();
      final sent = (stub.requests.singleWhere((r) => r.method == 'POST').data as Map)['dueDate'] as String;
      expect(sent, endsWith('Z'));
      expect(DateTime.parse(sent), DateTime(now.year, now.month, now.day, 23, 59).toUtc());

      await tester.tap(find.byIcon(LucideIcons.plus));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(LucideIcons.calendarDays));
      await tester.pumpAndSettle();
      await tester.tap(find.text('ОК'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Убрать дату'));
      await tester.pumpAndSettle();
      // На карточке списка под формой время остаётся
      expect(find.descendant(of: find.byType(BottomSheet), matching: find.text('23:59')), findsNothing);
    });

    testWidgets('предмет подсказывается по первым буквам и сбрасывается', (tester) async {
      final stub = await _openForm(tester, _server(existing: [_deadline(subject: 'Общая биология')]));
      await tester.enterText(_field('Что нужно сделать'), 'Конспект');

      await tester.enterText(_field('Без предмета'), 'общ');
      await tester.pumpAndSettle();
      expect(find.widgetWithText(InkWell, 'Обществознание'), findsOneWidget);
      expect(find.widgetWithText(InkWell, 'Физика'), findsNothing);
      // Предмет из своих дедлайнов тоже в подсказках
      await tester.tap(find.widgetWithText(InkWell, 'Общая биология'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(InkWell, 'Обществознание'), findsNothing);

      await tester.tap(find.widgetWithText(TextFormField, 'Общая биология'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Без предмета'));
      await tester.pumpAndSettle();
      await _save(tester);

      expect((stub.requests.singleWhere((r) => r.method == 'POST').data as Map).containsKey('subject'), isFalse);
    });

    testWidgets('ошибка сервера видна в самой форме, введённое не теряется', (tester) async {
      await _openForm(tester, _server(onPost: (_) => errorReply(500, 'Failed to create deadline')));
      await tester.enterText(_field('Что нужно сделать'), 'Эссе');

      await _save(tester);

      expect(find.text('Не удалось сохранить. Проверьте связь и попробуйте ещё раз.').hitTestable(), findsOneWidget);
      expect(find.text('Эссе'), findsOneWidget);
    });

    testWidgets('закрытая во время запроса форма не закрывает экран под ней', (tester) async {
      await _openForm(tester, _server());
      await tester.enterText(_field('Что нужно сделать'), 'Эссе');

      await tester.ensureVisible(find.text('Сохранить'));
      await tester.tap(find.text('Сохранить'));
      await tester.tap(find.byIcon(LucideIcons.x).first);
      await tester.pumpAndSettle();

      expect(find.byType(BottomSheet), findsNothing);
      expect(find.byType(DeadlineScreen), findsOneWidget);
    });

    testWidgets('альбомная ориентация с клавиатурой: форма прокручивается, ошибка названия видна', (tester) async {
      await _openForm(tester, _server());
      tester.view.physicalSize = const Size(800, 360);
      tester.view.viewInsets = const FakeViewPadding(bottom: 200);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      await tester.ensureVisible(find.text('Сохранить'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Сохранить'));
      await tester.pumpAndSettle();
      expect(find.text('Введите название').hitTestable(), findsOneWidget);
    });

    testWidgets('на английском, на 320 и на планшете, в тёмной теме ничего не обрезано', (tester) async {
      for (final (width, lang, save) in [(320.0, 'en', 'Save'), (320.0, 'ru', 'Сохранить'), (1024.0, 'ru', 'Сохранить')]) {
        await _openForm(tester, _server(), width: width, lang: lang, dark: width == 320);
        expect(find.text(save), findsOneWidget);
        expect(find.textContaining('CURATOR'), findsNothing);
        expect(tester.takeException(), isNull, reason: '$width $lang');
        for (final guideline in [labeledTapTargetGuideline, androidTapTargetGuideline]) {
          final result = await guideline.evaluate(tester);
          expect(result.passed, isTrue, reason: '$width $lang ${result.reason}');
        }
        await tester.pumpWidget(const SizedBox());
      }
    });
  });

  group('FL-66: список', () {
    test('дедлайн без срока читается из ответа', () {
      expect(Deadline.fromJson(_deadline()).dueAt, isNull);
    });

    testWidgets('без срока — отдельной группой после датированных; длинный предмет помещается', (tester) async {
      final soon = DateTime.now().toUtc().toIso8601String();
      await pumpApp(tester, const DeadlineScreen(),
          width: 320,
          reply: _server(existing: [
            _deadline(title: 'Со сроком', dueDate: soon, subject: 'Вероятность и статистика, углублённый курс'),
            _deadline(id: 'dl2', title: 'Когда-нибудь'),
          ]));

      expect(tester.takeException(), isNull);
      await tester.scrollUntilVisible(find.text('Когда-нибудь'), 200, scrollable: find.byType(Scrollable).last);
      expect(find.text('Когда-нибудь'), findsOneWidget);
      expect(find.text('Без срока'), findsWidgets);
    });
  });
}
