import 'package:clock/clock.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/screens/canteen_menu_screen.dart';
import 'package:scrollable_positioned_list/scrollable_positioned_list.dart';

import 'helpers/api_stub.dart';
import 'helpers/app_screens.dart';

const _composition =
    'Свёкла, капуста, картофель, морковь, лук, томатная паста, говядина, '
    'чеснок, укроп, сметана, лавровый лист, соль, сахар, перец чёрный молотый';

Map<String, Object?> _dish(String id, {Map<String, Object?> extra = const {}}) =>
    {'id': id, 'name': 'Блюдо $id', 'calories': 180, 'weight': 350, ...extra};

/// Меню дня: [dishes] блюд в каждом приёме пищи, кроме перекуса — там одно.
StubReply _menu({
  int dishes = 5,
  Map<String, Object?> extra = const {},
  Set<String> without = const {},
}) =>
    (options) => jsonReply(200, {
          'status': 'success',
          'data': [
            for (final meal in ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'])
              if (!without.contains(meal)) {
                'id': meal,
                'date': '2026-12-24',
                'mealType': meal,
                'items': [
                  for (var i = 0; i < (meal == 'SNACK' ? 1 : dishes); i++)
                    _dish('$meal-$i', extra: extra),
                ],
              },
          ],
        });

/// Открывает экран в [hour] часов по Москве.
Future<void> _open(
  WidgetTester tester, {
  int hour = 9,
  double width = 390,
  String lang = 'ru',
  StubReply? reply,
}) =>
    withClock(
      Clock.fixed(DateTime.utc(2026, 12, 24, hour - 3)),
      () => pumpApp(tester, const CanteenMenuScreen(),
          width: width, lang: lang, reply: reply ?? _menu()),
    );

void _expectSelected(WidgetTester tester, String meal) {
  for (final name in ['Завтрак', 'Обед', 'Ужин', 'Перекус']) {
    expect(
      tester.getSemantics(find.bySemanticsLabel(name).first),
      isSemantics(isButton: true, isSelected: name == meal),
      reason: name,
    );
  }
}

Finder get _list => find.byType(ScrollablePositionedList);

void main() {
  group('вкладка приёма пищи', () {
    testWidgets('в самом низу списка горит «Перекус»', (tester) async {
      await _open(tester);
      _expectSelected(tester, 'Завтрак');

      await tester.fling(_list, const Offset(0, -4000), 8000);
      await tester.pumpAndSettle();

      expect(find.text('Блюдо SNACK-0'), findsOneWidget);
      _expectSelected(tester, 'Перекус');
    });

    testWidgets('при возврате вверх снова горит «Завтрак»', (tester) async {
      await _open(tester);
      await tester.fling(_list, const Offset(0, -4000), 8000);
      await tester.pumpAndSettle();
      await tester.fling(_list, const Offset(0, 4000), 8000);
      await tester.pumpAndSettle();

      _expectSelected(tester, 'Завтрак');
    });

    testWidgets('нажатая вкладка не сбивается, хотя секция не дошла до верха',
        (tester) async {
      await _open(tester, reply: _menu(dishes: 2));
      await tester.tap(find.bySemanticsLabel('Ужин').first);
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 1));

      _expectSelected(tester, 'Ужин');
      expect(find.text('Блюдо DINNER-0'), findsOneWidget);
    });

    testWidgets('меню целиком на экране: горит время суток, а не «Перекус»',
        (tester) async {
      await _open(tester, hour: 13, reply: _menu(dishes: 1));
      tester.view.physicalSize = const Size(390, 2000);
      await tester.pumpAndSettle();

      _expectSelected(tester, 'Обед');
    });

    testWidgets('днём экран открывается на обеде', (tester) async {
      await _open(tester, hour: 13);

      _expectSelected(tester, 'Обед');
      expect(find.text('Блюдо LUNCH-0').hitTestable(), findsOneWidget);
      expect(find.text('Блюдо BREAKFAST-0').hitTestable(), findsNothing);
    });
  });

  testWidgets('на этот приём пищи меню нет — горит ближайший следующий',
      (tester) async {
    await _open(tester, reply: _menu(without: {'BREAKFAST'}));

    _expectSelected(tester, 'Обед');
    expect(find.text('Блюдо LUNCH-0').hitTestable(), findsOneWidget);
  });

  testWidgets('следующих приёмов пищи нет — горит последний из имеющихся',
      (tester) async {
    await _open(tester,
        hour: 18, reply: _menu(without: {'DINNER', 'SNACK'}));

    _expectSelected(tester, 'Обед');
  });

  testWidgets('вечером под коротким меню нет пустоты, видны и нижние секции',
      (tester) async {
    await _open(tester, hour: 18, reply: _menu(dishes: 2));
    await tester.pumpAndSettle();

    _expectSelected(tester, 'Ужин');
    expect(tester.getRect(find.text('Блюдо SNACK-0')).bottom, greaterThan(700));
  });

  testWidgets('на английском — перевод блюда, без перевода — русский текст',
      (tester) async {
    const extra = {
      'nameEn': 'Borscht',
      'description': 'Свёкла',
      'descriptionEn': 'Beetroot',
    };
    await _open(tester, lang: 'en', reply: _menu(extra: extra));
    expect(find.text('Borscht'), findsWidgets);
    expect(find.text('Beetroot'), findsWidgets);
    expect(find.text('180 kcal'), findsWidgets);
    expect(find.text('350 g'), findsWidgets);

    await _open(tester, reply: _menu(extra: extra));
    expect(find.text('Borscht'), findsNothing);
    expect(find.text('Свёкла'), findsWidgets);
  });

  testWidgets('перевода блюда нет — на английском русское название',
      (tester) async {
    await _open(tester, lang: 'en', reply: _menu());
    expect(find.text('Блюдо BREAKFAST-0'), findsOneWidget);
  });

  group('состав блюда', () {
    const extra = {
      'description': _composition,
      'protein': 8.5,
      'fat': 6,
      'carbs': 12,
      'allergens': ['молоко', 'глютен'],
    };

    testWidgets('на планшете — полный состав, БЖУ и аллергены', (tester) async {
      await _open(tester, width: 820, reply: _menu(extra: extra));

      final text = tester.widget<Text>(find.text('Состав: $_composition').first);
      expect(text.maxLines, isNull);
      expect(find.text('Белки 8.5 г · Жиры 6 г · Углеводы 12 г'), findsWidgets);
      expect(find.text('Аллергены: молоко, глютен'), findsWidgets);
    });

    testWidgets('на телефоне — кратко, без БЖУ и аллергенов', (tester) async {
      await _open(tester, reply: _menu(extra: extra));

      expect(tester.widget<Text>(find.text(_composition).first).maxLines, 2);
      expect(find.textContaining('Белки'), findsNothing);
      expect(find.textContaining('Аллергены'), findsNothing);
    });

    testWidgets('на английском подписи переведены', (tester) async {
      await _open(tester, width: 820, lang: 'en', reply: _menu(extra: extra));

      expect(find.text('Ingredients: $_composition'), findsWidgets);
      expect(find.text('Protein 8.5 g · Fat 6 g · Carbs 12 g'), findsWidgets);
    });

    testWidgets('данных нет — строк нет', (tester) async {
      await _open(tester, width: 820, reply: _menu(extra: {'description': ' '}));

      expect(find.textContaining('Состав'), findsNothing);
      expect(find.textContaining('Белки'), findsNothing);
      expect(find.textContaining('Аллергены'), findsNothing);
    });
  });
}
