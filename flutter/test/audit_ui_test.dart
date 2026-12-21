import 'package:clock/clock.dart';
import 'package:primakov_app/config/app_theme.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/screens/main/schedule_screen.dart';
import 'package:primakov_app/providers/story_provider.dart';
import 'package:primakov_app/services/api/story_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/screens/auth/login_screen.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/user_provider.dart';
import 'package:primakov_app/screens/main/people_directory_screen.dart';
import 'package:primakov_app/screens/main/services_screen.dart';
import 'package:primakov_app/screens/main/story_viewer_screen.dart';
import 'package:primakov_app/widgets/notification_bell_icon.dart';

class RecordingStories extends StoryService {
  final viewed = <String>[];
  @override
  Future<void> markStoryAsViewed(String storyId) async {
    viewed.add(storyId);
  }
}

Widget app(Widget screen, [String lang = 'en']) => ProviderScope(
        child: MaterialApp(
      locale: Locale(lang),
      localizationsDelegates: const [
        AppLocalizations.delegate,
        ...GlobalMaterialLocalizations.delegates
      ],
      supportedLocales: const [Locale('ru'), Locale('en')],
      home: screen,
    ));

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  for (final dark in [false, true]) {
    testWidgets('U4 permanent field labels and contrast dark=$dark',
        (tester) async {
      tester.view.physicalSize = const Size(320, 840);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ProviderScope(
          child: MaterialApp(
        theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
        home: const LoginScreen(),
      )));
      await tester.pumpAndSettle();
      void check(Color text, Color fill) {
        final a = text.computeLuminance() + .05;
        final b = fill.computeLuminance() + .05;
        expect(a > b ? a / b : b / a, greaterThanOrEqualTo(4.5));
      }

      for (final index in [0, 1]) {
        final finder = find.byType(TextField).at(index);
        final decoration = tester.widget<TextField>(finder).decoration!;
        await tester.enterText(finder, 'sample');
        await tester.pumpAndSettle();
        expect(decoration.labelText, isNotEmpty);
        expect(decoration.floatingLabelBehavior, FloatingLabelBehavior.always);
        expect(find.text(decoration.labelText!), findsOneWidget);
        check(decoration.labelStyle!.color!, decoration.fillColor!);
        check(decoration.floatingLabelStyle!.color!, decoration.fillColor!);
      }
      final style =
          tester.widget<ElevatedButton>(find.byType(ElevatedButton)).style!;
      check(style.foregroundColor!.resolve({})!,
          style.backgroundColor!.resolve({})!);
    });
  }
  for (final lang in ['ru', 'en']) {
    testWidgets('F6 empty login and password recovery $lang', (tester) async {
      await tester.pumpWidget(app(const LoginScreen(), lang));
      await tester.pumpAndSettle();
      expect(
          tester
              .widget<TextField>(find.byType(TextField).first)
              .controller!
              .text,
          isEmpty);
      final link = find.text(AppLocalizations(Locale(lang)).forgotPassword);
      await tester.ensureVisible(link);
      await tester.tap(link);
      await tester.pumpAndSettle();
      expect(
          find.descendant(
              of: find.byType(SnackBar),
              matching: find.textContaining(lang == 'ru'
                  ? 'за временным паролем'
                  : 'temporary password')),
          findsOneWidget);
    });
  }
  testWidgets('F7 services switch languages at 320dp', (tester) async {
    tester.view.physicalSize = const Size(320, 840);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(app(const ServicesScreen(), 'ru'));
    await tester.pumpAndSettle();
    expect(find.text('Заявки'), findsOneWidget);
    await tester.pumpWidget(app(const ServicesScreen()));
    await tester.pumpAndSettle();
    expect(find.text('Requests'), findsOneWidget);
    expect(find.text('Заявки'), findsNothing);
  });
  testWidgets('F7 and P2A service search at 320dp, long result and error',
      (tester) async {
    tester.view.physicalSize = const Size(320, 840);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final calls = <String?>[];
    const name = 'A very long family name that wraps over several lines';
    await tester.pumpWidget(ProviderScope(overrides: [
      directorySearchProvider.overrideWith((ref, params) async {
        calls.add(params.query);
        if (params.query == 'error') throw Exception('network unavailable');
        if (params.query == 'none') return <User>[];
        return [
          User(
              id: '1',
              firstName: 'Ann',
              lastName: name,
              role: UserRole.STUDENT,
              isActive: true,
              email: 'ann@example.com')
        ];
      })
    ], child: app(const ServicesScreen())));
    await tester.pumpAndSettle();
    for (final word in ['a', 'an', 'ann']) {
      await tester.enterText(find.byType(TextField), word);
      await tester.pump(const Duration(milliseconds: 80));
    }
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(find.text('$name Ann'), findsOneWidget);
    expect(calls, ['ann']);
    await tester.enterText(find.byType(TextField), 'none');
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(find.textContaining('No results for'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'error');
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(find.text('Could not load directory'), findsOneWidget);
  });
  testWidgets('F7 schedule dates follow the locale at 320dp', (tester) async {
    tester.view.physicalSize = const Size(320, 840);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await initializeDateFormatting('ru');
    await withClock(Clock.fixed(DateTime(2027, 1, 4)), () async {
      await tester.pumpWidget(app(const ScheduleScreen(), 'ru'));
      await tester.pumpAndSettle();
      expect(find.text('ПОНЕДЕЛЬНИК, 4 ЯНВАРЯ'), findsOneWidget);
      await tester.pumpWidget(app(const ScheduleScreen()));
      await tester.pumpAndSettle();
      expect(find.text('MONDAY, 4 JANUARY'), findsOneWidget);
      expect(find.byTooltip('Notifications'), findsOneWidget);
    });
  });
  testWidgets('F7 notification bell uses English tooltip', (tester) async {
    var pressed = false;
    await tester.pumpWidget(app(
        Scaffold(body: NotificationBellIcon(onPressed: () => pressed = true))));
    await tester.pump();
    expect(find.byTooltip('Notifications'), findsOneWidget);
    await tester.tap(find.byTooltip('Notifications'));
    expect(pressed, isTrue);
  });
  testWidgets('F8 story commands and persistent pause', (tester) async {
    final service = RecordingStories();
    await tester.pumpWidget(ProviderScope(
        overrides: [storyServiceProvider.overrideWithValue(service)],
        child: app(StoryViewerScreen(stories: [
          for (final name in ['One', 'Two'])
            Story(id: name, title: name, description: 'Details', viewedBy: []),
        ]))));
    await tester.pump();
    final title = tester.widget<Text>(find.text('One'));
    await tester.pump(const Duration(milliseconds: 150));
    expect(tester.widget<Text>(find.text('One')), same(title));
    await tester.tap(find.byTooltip('Pause'));
    await tester.pump(const Duration(seconds: 8));
    expect(find.text('One'), findsOneWidget);
    await tester.tap(find.byTooltip('Next story'));
    await tester.pumpAndSettle();
    expect(find.text('Two'), findsOneWidget);
    await tester.tap(find.byTooltip('Previous story'));
    await tester.pumpAndSettle();
    expect(find.text('One'), findsOneWidget);
    await tester.tap(find.byTooltip('Resume'));
    await tester.pump(const Duration(seconds: 7));
    await tester.pumpAndSettle();
    expect(find.text('Two'), findsOneWidget);
    expect(service.viewed, ['One', 'Two', 'One', 'Two']);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('P2A debounce and release directory keys', (tester) async {
    final requests = <String?>[];
    final released = <String?>[];
    await tester.pumpWidget(ProviderScope(overrides: [
      directorySearchProvider.overrideWith((ref, params) async {
        requests.add(params.query);
        ref.onDispose(() => released.add(params.query));
        return <User>[];
      })
    ], child: const MaterialApp(home: PeopleDirectoryScreen())));
    await tester.pump();
    for (final word in ['a', 'an', 'ann']) {
      await tester.enterText(find.byType(TextField), word);
      await tester.pump(const Duration(milliseconds: 80));
    }
    expect(requests, [null]);
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(requests, [null, 'ann']);
    expect(released, [null]);
  });
}
