import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:primakov_app/config/app_colors.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/providers/story_provider.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/screens/main/story_viewer_screen.dart';
import 'package:primakov_app/services/api/story_service.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';
import 'package:primakov_app/services/story_music.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/app_screens.dart' show loadFonts;

class FakeStories extends StoryService {
  FakeStories([this.stories = const []]);
  final List<Story> stories;
  final viewed = <String>[];
  final likes = <String>[];

  /// Ответ на лайк: тест может задержать его или вернуть ошибку.
  Future<void> Function()? onLike;

  @override
  Future<List<Story>> getAllStories() async => stories;

  @override
  Future<void> markStoryAsViewed(String storyId) async => viewed.add(storyId);

  @override
  Future<void> setStoryLike(String storyId, {required bool liked}) async {
    likes.add('$storyId:$liked');
    await onLike?.call();
  }
}

class FakeMusic implements StoryMusic {
  String? url;
  bool playing = false;
  bool disposed = false;

  @override
  void update(String? url, {required bool playing}) {
    this.url = url;
    this.playing = playing;
  }

  @override
  void dispose() {
    disposed = true;
    playing = false;
  }

  String? get heard => playing ? url : null;
}

const trackOne = 'https://primakov.school/one.mp3';
const trackTwo = 'https://primakov.school/two.mp3';

Story story(String id, {bool viewed = false, String? musicUrl}) => Story(
    id: id, title: id, description: 'Подробности $id', viewed: viewed, musicUrl: musicUrl);

/// Плеер открыт поверх пустого экрана «main», чтобы было видно, что он закрылся.
Future<FakeStories> openViewer(WidgetTester tester,
    {int initialIndex = 0,
    bool screenReader = false,
    FakeMusic? music,
    List<String?> tracks = const [null, null]}) async {
  final stories = [
    story('One', musicUrl: tracks[0]),
    story('Two', musicUrl: tracks[1]),
  ];
  final service = FakeStories(stories);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      storyServiceProvider.overrideWithValue(service),
      if (music != null) storyMusicProvider.overrideWithValue(() => music),
      storyProvider.overrideWith((ref) => StoryNotifier(service)..setStories(stories)),
    ],
    child: MaterialApp(
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(accessibleNavigation: screenReader),
        child: child!,
      ),
      home: const Scaffold(body: Text('main')),
    ),
  ));
  tester.state<NavigatorState>(find.byType(Navigator)).push(MaterialPageRoute(
      builder: (_) => StoryViewerScreen(
          stories: stories, initialIndex: initialIndex)));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 400));
  return service;
}

/// Переход занимает 300 мс; pumpAndSettle не годится: он не ждёт таймер истории.
Future<void> settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
  await tester.pump();
}

void main() {
  setUpAll(loadFonts);

  group('Просмотрено', () {
    test('берётся из viewed, а у старого сервера — из viewedBy', () {
      Story parse(Map<String, dynamic> extra) => Story.fromJson(
          {'id': '1', 'title': 't', 'description': 'd', ...extra});
      expect(parse({'viewed': true, 'viewedBy': []}).viewed, isTrue);
      expect(parse({'viewed': false, 'viewedBy': ['x']}).viewed, isFalse);
      expect(parse({'viewedBy': ['me']}).viewed, isTrue);
      expect(parse({}).viewed, isFalse);
    });

    test('отметка меняет только свою историю и сохраняет её поля', () async {
      final service = FakeStories();
      final notifier = StoryNotifier(service)
        ..setStories([
          Story(id: 'a', title: 'A', description: 'd', linkUrl: 'https://x.ru', linkText: 'x'),
          story('b'),
        ]);
      await notifier.markAsViewed('a');
      final items = notifier.state.items;
      expect(items.map((s) => s.viewed), [true, false]);
      expect(items.first.linkUrl, 'https://x.ru');
      expect(items.first.linkText, 'x');
      expect(service.viewed, ['a']);
    });
  });

  group('Лайк', () {
    test('берётся из liked, у старого сервера его нет', () {
      Story parse(Map<String, dynamic> extra) => Story.fromJson(
          {'id': '1', 'title': 't', 'description': 'd', ...extra});
      expect(parse({'liked': true}).liked, isTrue);
      expect(parse({}).liked, isFalse);
    });

    test('виден сразу и не сбрасывается отметкой о просмотре', () async {
      final service = FakeStories();
      final notifier = StoryNotifier(service)..setStories([story('a'), story('b')]);
      final sent = notifier.setLiked('a', true);
      expect(notifier.state.items.map((s) => s.liked), [true, false]);
      expect(await sent, isTrue);
      await notifier.markAsViewed('a');
      expect(notifier.state.items.first.liked, isTrue);
      expect(service.likes, ['a:true']);
    });

    test('при отказе возвращается прежнее состояние', () async {
      final service = FakeStories()..onLike = () async => throw Exception('нет сети');
      final notifier = StoryNotifier(service)..setStories([story('a')]);
      expect(await notifier.setLiked('a', true), isFalse);
      expect(notifier.state.items.single.liked, isFalse);
      service.onLike = null;
      expect(await notifier.setLiked('a', true), isTrue, reason: 'после отказа можно повторить');
    });

    test('быстрые нажатия: запросы идут по одному, побеждает последнее', () async {
      final gate = Completer<void>();
      final service = FakeStories()..onLike = () => gate.future;
      final notifier = StoryNotifier(service)..setStories([story('a')]);
      final first = notifier.setLiked('a', true);
      final second = notifier.setLiked('a', false);
      expect(service.likes, ['a:true']);
      gate.complete();
      expect(await Future.wait([first, second]), [true, true]);
      expect(service.likes, ['a:true', 'a:false']);
      expect(notifier.state.items.single.liked, isFalse);
    });

    test('обновление ленты не стирает лайк, который ещё отправляется', () async {
      final gate = Completer<void>();
      final service = FakeStories([story('a')])..onLike = () => gate.future;
      final notifier = StoryNotifier(service)..setStories([story('a')]);
      final sent = notifier.setLiked('a', true);
      await notifier.fetchStories();
      expect(notifier.state.items.single.liked, isTrue);
      gate.complete();
      await sent;
      expect(service.likes, ['a:true']);
    });

    testWidgets('кнопка ставит и снимает лайк, не листая историю', (tester) async {
      final service = await openViewer(tester);
      await tester.tap(find.byTooltip('Нравится'));
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      expect(find.byTooltip('Больше не нравится'), findsOneWidget);
      await tester.tap(find.byTooltip('Больше не нравится'));
      await settle(tester);
      expect(find.byTooltip('Нравится'), findsOneWidget);
      expect(service.likes, ['One:true', 'One:false']);
    });

    testWidgets('у каждой истории свой лайк', (tester) async {
      await openViewer(tester);
      await tester.tap(find.byTooltip('Нравится'));
      await settle(tester);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
      expect(find.byTooltip('Нравится'), findsOneWidget);
    });

    testWidgets('об отказе говорит сообщение, лайк снимается', (tester) async {
      final service = await openViewer(tester);
      service.onLike = () async => throw Exception('нет сети');
      await tester.tap(find.byTooltip('Нравится'));
      await settle(tester);
      expect(find.text('Не удалось сохранить отметку. Попробуйте ещё раз.'), findsOneWidget);
      expect(find.byTooltip('Нравится'), findsOneWidget);
    });

    testWidgets('об отказе видно и после закрытия плеера', (tester) async {
      final gate = Completer<void>();
      final service = await openViewer(tester);
      service.onLike = () => gate.future;
      await tester.tap(find.byTooltip('Нравится'));
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await settle(tester);
      expect(find.byType(StoryViewerScreen), findsNothing);
      gate.completeError(Exception('нет сети'));
      await settle(tester);
      expect(find.text('Не удалось сохранить отметку. Попробуйте ещё раз.'), findsOneWidget);
    });

    testWidgets('кнопка — не меньше 48 dp', (tester) async {
      await openViewer(tester);
      final size = tester.getSize(find.byTooltip('Нравится'));
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));
    });
  });

  group('Музыка', () {
    setUp(() => SharedPreferences.setMockInitialValues({}));

    test('берётся из musicUrl и не теряется при отметках', () {
      final parsed = Story.fromJson(
          {'id': '1', 'title': 't', 'description': 'd', 'musicUrl': trackOne});
      expect(parsed.copyWith(viewed: true, liked: true).musicUrl, trackOne);
      expect(Story.fromJson({'id': '1', 'title': 't', 'description': 'd'}).musicUrl, isNull);
    });

    testWidgets('звучит трек открытой истории, при переходе — следующий', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, trackTwo]);
      expect(music.heard, trackOne);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await settle(tester);
      expect(music.heard, trackTwo);
    });

    testWidgets('у истории без музыки тихо и нет кнопки звука', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, null]);
      expect(find.byTooltip('Выключить звук'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await settle(tester);
      expect(music.heard, isNull);
      expect(find.byTooltip('Выключить звук'), findsNothing);
    });

    testWidgets('адрес не по https не открывается', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: ['http://primakov.school/a.mp3', null]);
      expect(music.heard, isNull);
      expect(find.byTooltip('Выключить звук'), findsNothing);
    });

    testWidgets('удержание останавливает музыку, отпускание продолжает', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, null]);
      final finger = await tester.startGesture(const Offset(700, 300));
      await tester.pump(const Duration(seconds: 1));
      expect(music.heard, isNull);
      await finger.up();
      await tester.pump();
      expect(music.heard, trackOne);
    });

    testWidgets('закрытие сразу останавливает музыку и освобождает плеер', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, null]);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      expect(music.heard, isNull);
      await settle(tester);
      expect(music.disposed, isTrue);
    });

    testWidgets('системная «назад» тоже останавливает музыку сразу', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, null]);
      await tester.binding.handlePopRoute();
      expect(music.heard, isNull);
      await settle(tester);
    });

    testWidgets('в фоне музыка молчит и история стоит', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, null]);
      for (final state in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      expect(music.heard, isNull);
      await tester.pump(const Duration(seconds: 20));
      for (final state in [AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      expect(music.heard, trackOne);
    });

    testWidgets('кнопка выключает звук, не листая историю, и выбор запоминается', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, trackTwo]);
      final button = find.byTooltip('Выключить звук');
      expect(tester.getSize(button).shortestSide, greaterThanOrEqualTo(48));
      await tester.tap(button);
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      expect(music.url, isNull, reason: 'плеер освобождён, иначе чужая музыка не вернётся');
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await settle(tester);
      expect(music.heard, isNull);

      await tester.pumpWidget(const SizedBox());
      await openViewer(tester, music: music, tracks: [trackOne, null]);
      expect(music.heard, isNull);
      await tester.tap(find.byTooltip('Включить звук'));
      await settle(tester);
      expect(music.heard, trackOne);
    });

    testWidgets('с музыкой история идёт 15 секунд, без звука — 6', (tester) async {
      await openViewer(tester, music: FakeMusic(), tracks: [trackOne, trackTwo]);
      await tester.pump(const Duration(seconds: 12));
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
      await tester.tap(find.byTooltip('Выключить звук'));
      await tester.pump(const Duration(seconds: 7));
      await settle(tester);
      expect(find.byType(StoryViewerScreen), findsNothing);
    });

    testWidgets('с экранным диктором музыка не звучит', (tester) async {
      final music = FakeMusic();
      await openViewer(tester, music: music, tracks: [trackOne, null], screenReader: true);
      expect(music.heard, isNull);
      expect(find.byTooltip('Выключить звук'), findsNothing);
    });

    testWidgets('сбой плеера не мешает истории', (tester) async {
      // Без подмены: в тестах у плеера нет платформы, и каждый его вызов падает
      await openViewer(tester, tracks: [trackOne, null]);
      expect(tester.takeException(), isNull);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('Плеер', () {
    testWidgets('меню «назад, стоп, вперёд» нет', (tester) async {
      await openViewer(tester);
      expect(find.byIcon(Icons.skip_previous), findsNothing);
      expect(find.byIcon(Icons.pause), findsNothing);
      expect(find.byIcon(Icons.skip_next), findsNothing);
    });

    testWidgets('свайп листает в обе стороны', (tester) async {
      await openViewer(tester);
      await tester.fling(find.byType(PageView), const Offset(-300, 0), 1000);
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
      await tester.fling(find.byType(PageView), const Offset(300, 0), 1000);
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
    });

    testWidgets('свайп работает и поверх карточки с текстом', (tester) async {
      await openViewer(tester);
      await tester.fling(find.text('Подробности One'), const Offset(-300, 0), 1000);
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
    });

    testWidgets('короткий сдвиг возвращает историю на место', (tester) async {
      await openViewer(tester);
      await tester.timedDrag(find.byType(PageView), const Offset(-80, 0),
          const Duration(milliseconds: 800));
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
    });

    testWidgets('свайп вперёд на последней истории закрывает плеер', (tester) async {
      await openViewer(tester, initialIndex: 1);
      await tester.fling(find.byType(PageView), const Offset(-300, 0), 1000);
      await settle(tester);
      expect(find.byType(StoryViewerScreen), findsNothing);
      expect(find.text('main'), findsOneWidget);
    });

    testWidgets('свайп назад на первой истории ничего не закрывает', (tester) async {
      await openViewer(tester);
      await tester.fling(find.byType(PageView), const Offset(300, 0), 1000);
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
    });

    testWidgets('нажатие слева — назад, в остальном месте — вперёд', (tester) async {
      await openViewer(tester);
      await tester.tapAt(const Offset(400, 300));
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
      await tester.tapAt(const Offset(40, 300));
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
    });

    testWidgets('удержание останавливает историю, отпускание продолжает', (tester) async {
      await openViewer(tester);
      final finger = await tester.startGesture(const Offset(700, 300));
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 10));
      expect(find.text('One'), findsOneWidget);
      await finger.up();
      await settle(tester);
      expect(find.text('One'), findsOneWidget, reason: 'отпускание — не нажатие');
      await tester.pump(const Duration(seconds: 7));
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
    });

    testWidgets('второй палец не снимает паузу', (tester) async {
      await openViewer(tester);
      final first = await tester.startGesture(const Offset(700, 300), pointer: 11);
      await tester.pump(const Duration(seconds: 1));
      final second = await tester.startGesture(const Offset(600, 300), pointer: 12);
      await second.up();
      await tester.pump(const Duration(seconds: 10));
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      await first.up();
      await settle(tester);
    });

    testWidgets('после удержания можно листать тем же пальцем', (tester) async {
      await openViewer(tester);
      final finger = await tester.startGesture(const Offset(700, 300));
      await tester.pump(const Duration(seconds: 1));
      for (var i = 0; i < 10; i++) {
        await finger.moveBy(const Offset(-60, 0));
        await tester.pump(const Duration(milliseconds: 16));
      }
      await finger.up();
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
    });

    testWidgets('история, которую вытянули и вернули, не просмотрена', (tester) async {
      final service = await openViewer(tester);
      final finger = await tester.startGesture(const Offset(700, 300));
      for (final step in [-60.0, 60.0]) {
        for (var i = 0; i < 9; i++) {
          await finger.moveBy(Offset(step, 0));
          await tester.pump(const Duration(milliseconds: 100));
        }
      }
      await tester.pump(const Duration(seconds: 1));
      await finger.up();
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      expect(service.viewed, ['One']);
    });

    testWidgets('резкий возврат на последней истории не закрывает плеер', (tester) async {
      await openViewer(tester, initialIndex: 1);
      final finger = await tester.startGesture(const Offset(700, 300));
      var time = Duration.zero;
      for (final step in [-60.0, -60.0, -60.0, -60.0, -60.0, -60.0, 40.0, 40.0, 40.0]) {
        time += const Duration(milliseconds: 16);
        await finger.moveBy(Offset(step, 0), timeStamp: time);
        await tester.pump(const Duration(milliseconds: 16));
      }
      await finger.up(timeStamp: time);
      await settle(tester);
      expect(find.byType(StoryViewerScreen), findsOneWidget);
    });

    testWidgets('история не листается, пока плеер закрывается', (tester) async {
      final service = await openViewer(tester);
      await tester.pump(const Duration(milliseconds: 5400));
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      for (var i = 0; i < 20; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
      expect(find.text('main'), findsOneWidget);
      expect(service.viewed, ['One']);
    });

    testWidgets('стрелки листают, Esc закрывает', (tester) async {
      await openViewer(tester);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await settle(tester);
      expect(find.byType(StoryViewerScreen), findsNothing);
    });

    testWidgets('с экранным диктором история ждёт и листается действиями', (tester) async {
      final handle = tester.ensureSemantics();
      await openViewer(tester, screenReader: true);
      await tester.pump(const Duration(seconds: 20));
      await settle(tester);
      expect(find.text('One'), findsOneWidget);

      FinderBase<SemanticsNode> node(String title) => find.semantics.byPredicate(
          (n) => n.label.contains(title) && (n.getSemanticsData().customSemanticsActionIds ?? []).isNotEmpty);
      void act(String title, String label) => tester.semantics.customAction(
          node(title), CustomSemanticsAction(label: label));
      act('One', 'Следующая история');
      await settle(tester);
      expect(find.text('Two'), findsOneWidget);
      act('Two', 'Предыдущая история');
      await settle(tester);
      expect(find.text('One'), findsOneWidget);
      handle.dispose();
    });
  });

  group('Главная', () {
    late Directory dir;
    setUpAll(() async {
      dir = await Directory.systemTemp.createTemp('hive_stories_test_');
      Hive.init(dir.path);
      await OfflineCacheService().init();
    });
    tearDownAll(() async {
      await Hive.close();
      if (dir.existsSync()) await dir.delete(recursive: true);
    });

    testWidgets('новая история в красном кольце, после просмотра — в сером', (tester) async {
      final service = FakeStories([story('Старая', viewed: true), story('Новая')]);
      await tester.pumpWidget(ProviderScope(
        overrides: [
          storyServiceProvider.overrideWithValue(service),
          currentUserProvider.overrideWithValue(User(
              id: 'u', email: 'u@example.org', firstName: 'И', lastName: 'И',
              role: UserRole.STUDENT, isActive: true)),
        ],
        child: const MaterialApp(home: HomeScreen()),
      ));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));

      BoxDecoration ring(String id) => tester
          .widget<Container>(find.byKey(ValueKey('story-ring-$id')))
          .decoration! as BoxDecoration;
      expect(ring('Новая').gradient, AppColors.storyGradientRing);
      expect(ring('Старая').gradient, isNull);
      expect(ring('Старая').color, AppColors.storyViewed);
      expect(find.bySemanticsLabel('Новая, не просмотрено'), findsOneWidget);

      await tester.tap(find.text('Новая'));
      await settle(tester);
      expect(service.viewed, ['Новая']);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await settle(tester);
      expect(ring('Новая').color, AppColors.storyViewed);
      expect(find.bySemanticsLabel('Новая, просмотрено'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });
  });
}
