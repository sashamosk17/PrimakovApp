import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/widgets/appear.dart';

void main() {
  Future<void> show(WidgetTester tester, {bool isCalm = false, VoidCallback? onTap}) => tester.pumpWidget(MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(disableAnimations: isCalm),
          child: Center(
            child: Appear(delay: const Duration(milliseconds: 100), child: TextButton(onPressed: onTap ?? () {}, child: const Text('Карточка'))),
          ),
        ),
      ));

  testWidgets('карточка проступает без прозрачного слоя и потом ничего не рисует', (tester) async {
    await show(tester);
    await tester.pump(const Duration(milliseconds: 200));
    final paint = find.descendant(of: find.byType(Appear), matching: find.byType(CustomPaint)).first;
    expect(paint, paints..rect());
    expect(find.descendant(of: find.byType(Appear), matching: find.byWidgetPredicate((w) => w is Opacity || w is FadeTransition)), findsNothing);
    await tester.pumpAndSettle();
    expect(tester.hasRunningAnimations, isFalse);
    expect(tester.widget<SlideTransition>(find.descendant(of: find.byType(Appear), matching: find.byType(SlideTransition)).first).position.value, Offset.zero);
  });

  testWidgets('нажатие проходит сквозь пелену', (tester) async {
    var taps = 0;
    await show(tester, onTap: () => taps++);
    await tester.pump(const Duration(milliseconds: 150));
    await tester.tap(find.text('Карточка'));
    expect(taps, 1);
    await tester.pumpAndSettle();
  });

  testWidgets('без анимаций карточка на месте сразу', (tester) async {
    await show(tester, isCalm: true);
    await tester.pump();
    expect(tester.hasRunningAnimations, isFalse);
  });
}
