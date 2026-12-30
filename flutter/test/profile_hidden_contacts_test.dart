import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/user_provider.dart';
import 'package:primakov_app/screens/main/user_profile_detail_screen.dart';

// VIS-01: сервер не отдаёт чужие контакты — экран не должен подставлять выдуманные значения.
void main() {
  testWidgets('профиль без контактов не показывает выдуманные телефон, Telegram и дату рождения', (tester) async {
    tester.view.physicalSize = const Size(1080, 4000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final classmate = User(
      id: 'user-2',
      email: 'maria.sokolova@primakov.school',
      firstName: 'Мария',
      lastName: 'Соколова',
      role: UserRole.STUDENT,
      isActive: true,
      groupName: '10-А',
    );

    await tester.pumpWidget(ProviderScope(
      overrides: [
        userProfileProvider('user-2').overrideWith(
          (ref) async => UserProfileData(user: classmate, todayLessons: const []),
        ),
      ],
      child: MaterialApp(
        locale: const Locale('ru', 'RU'),
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('ru', 'RU'), Locale('en', 'US')],
        home: UserProfileDetailScreen(initialUser: classmate),
      ),
    ));
    await tester.pumpAndSettle();

    expect(find.textContaining('+7 (999)'), findsNothing);
    expect(find.textContaining('@maria.sokolova'), findsNothing);
    expect(find.textContaining('12.04.2010'), findsNothing);
    expect(find.text('Дата рождения'), findsNothing);
    for (final label in ['Телефон', 'Telegram', 'Звонок', 'Не указан']) {
      expect(find.text(label), findsNothing);
    }
  });
}
