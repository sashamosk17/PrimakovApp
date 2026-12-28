import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/app_colors.dart';
import 'package:primakov_app/config/app_theme.dart';

void main() {
  for (final theme in {'светлой': AppTheme.lightTheme, 'тёмной': AppTheme.darkTheme}.entries) {
    testWidgets('полоса прокрутки меню в ${theme.key} теме оформлена по макету', (tester) async {
      await tester.pumpWidget(MaterialApp(
        theme: theme.value,
        home: Scaffold(
          body: DropdownButton<int>(
            menuMaxHeight: 200,
            items: [for (var i = 0; i < 20; i++) DropdownMenuItem(value: i, child: Text('пункт $i'))],
            onChanged: (_) {},
          ),
        ),
      ));
      await tester.tap(find.byType(DropdownButton<int>));
      await tester.pumpAndSettle();

      final bar = ScrollbarTheme.of(tester.element(find.byType(Scrollbar).last));
      final dark = theme.value.brightness == Brightness.dark;
      expect(bar.thickness?.resolve({}), 6);
      expect(bar.radius, const Radius.circular(3));
      expect(bar.crossAxisMargin, 2);
      expect(bar.thumbColor?.resolve({}), dark ? AppColors.darkOutline : AppColors.outline);
      expect(bar.thumbColor?.resolve({WidgetState.dragged}), dark ? AppColors.darkOnSurfaceVariant : AppColors.onSurfaceVariant);
    });
  }
}
