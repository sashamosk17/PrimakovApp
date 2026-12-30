import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:primakov_app/screens/main/boarding_screen.dart';
import 'package:primakov_app/screens/main/profile_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/api_stub.dart';

/// FL-28: сбой сервера не показывает текст исключения, а предлагает повторить.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('пансион', (tester) async {
    ApiStub.install((_) => errorReply(500, 'pg: relation missing'));
    await pumpScreen(tester, const BoardingScreen(), lang: 'en');
    await tester.pumpAndSettle();

    expect(find.textContaining('Exception'), findsNothing);
    // Заявки и история отметок загружаются отдельно, у каждой свой повтор (BE-306)
    expect(find.text('Could not load data. Check your connection and try again.'), findsNWidgets(2));
    expect(find.text('Retry'), findsNWidgets(2));
  });

  testWidgets('активные сессии', (tester) async {
    ApiStub.install((_) => errorReply(500, 'pg: relation missing'));
    await pumpScreen(
        tester,
        Scaffold(
          body: ActiveSessionsContent(theme: ThemeData(), onRevokeSuccess: (_) {}, onError: () {}),
        ));
    await tester.pumpAndSettle();

    expect(find.textContaining('Exception'), findsNothing);
    expect(find.text('Не удалось загрузить данные. Проверьте подключение и повторите.'), findsOneWidget);
  });
}
