// ignore_for_file: invalid_use_of_visible_for_testing_member
import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/main.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/screens/canteen_menu_screen.dart';
import 'package:primakov_app/screens/main/home_screen.dart';
import 'package:primakov_app/services/api/auth_service.dart';
import 'package:primakov_app/services/api/user_service.dart';

import '../../test/helpers/api_stub.dart';
import 'bench_kit.dart';

/// Сценарий всего приложения: пустая страница, «Главная», вкладки, столовая, карта и обратно.
/// Данных столько, сколько у ученика в обычный день; картинки приходят по сети с самого устройства.
const _photo = 'assets/images/primakov_stories.jpeg';
late final String _images;

/// Отдаёт одну и ту же фотографию 1280×854 по разным адресам: кэш картинок считает их разными.
Future<void> serveImages() async {
  final bytes = (await rootBundle.load(_photo)).buffer.asUint8List();
  final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
  _images = 'http://127.0.0.1:${server.port}';
  server.listen((request) {
    request.response
      ..headers.contentType = ContentType('image', 'jpeg')
      ..add(bytes)
      ..close();
  });
}

final Map<String, dynamic> _user = {
  'id': 'u1',
  'email': 'u1@example.invalid',
  'firstName': 'Ольга',
  'lastName': 'Смирнова',
  'role': 'STUDENT',
  'groupName': '10-А',
};

class _SignedIn extends AuthNotifier {
  _SignedIn() : super(AuthService(), UserService()) {
    final user = User.fromJson(_user);
    state = AuthState(userId: user.id, token: 't', userRole: user.role, currentUser: user);
  }
}

Object? appReply(String path) {
  if (path.startsWith('/schedule/user')) {
    return {
      'id': 's1',
      'groupId': 'u1',
      'date': path.split('/').last,
      'lessons': [
        for (var i = 0; i < 7; i++)
          {
            'id': 'l$i',
            'subject': 'Предмет ${i + 1}',
            'startTime': '${(9 + i).toString().padLeft(2, '0')}:00',
            'endTime': '${(9 + i).toString().padLeft(2, '0')}:45',
            'room': '${201 + i}',
            'floor': 2,
            'teacherId': 't1',
            'teacherName': 'Анна Петрова',
            'hasHomework': i.isEven,
          }
      ],
    };
  }
  if (path.startsWith('/canteen')) {
    return [
      for (final meal in ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER'])
        {
          'id': meal,
          'date': '2026-12-24',
          'mealType': meal,
          'items': [
            for (var i = 0; i < 5; i++) {'id': '$meal$i', 'name': 'Блюдо $i', 'description': 'Состав', 'calories': 250, 'weight': 200, 'price': 120, 'imageUrl': '$_images/$meal$i.jpg'}
          ],
        }
    ];
  }
  if (path == '/stories') {
    return [
      for (var i = 0; i < 8; i++) {'id': 'st$i', 'title': 'Сюжет $i', 'description': 'Текст', 'imageUrl': '$_images/story$i.jpg', 'viewedBy': <String>[]}
    ];
  }
  if (path == '/announcements') {
    return [
      for (var i = 0; i < 5; i++) {'id': 'a$i', 'title': 'Объявление $i', 'content': 'Регистрация открыта', 'category': 'EVENTS', 'createdAt': '2026-12-20T10:00:00.000Z'}
    ];
  }
  if (path == '/deadlines') {
    return [
      for (var i = 0; i < 6; i++) {'id': 'd$i', 'title': 'Реферат $i', 'description': 'Сдать', 'dueDate': '2026-12-30T10:00:00.000Z', 'userId': 'u1', 'status': 'PENDING', 'subject': 'История', 'createdAt': '2026-12-20T10:00:00.000Z'}
    ];
  }
  if (path.startsWith('/grades')) {
    return [
      for (var i = 0; i < 8; i++)
        {
          'subjectName': 'Предмет $i',
          'averageScore': 4.5,
          'grades': [
            {'id': 'g$i', 'value': 5, 'score': 5, 'weight': 1, 'date': '2026-12-20', 'type': 'TEST'}
          ],
        }
    ];
  }
  if (path == '/users/me') return _user;
  return null;
}

/// Подмена сети нужна сценарию, чтобы назвать запросы каждого шага.
Future<void> runApplication({required Dio dio, required ApiStub network, required Widget blank}) async {
  await serveImages();
  Future<void> measured(String name, Future<void> Function() action) {
    network.requests.clear();
    return step(name, action, extra: () => {
          'requests': [for (final r in network.requests) '${r.method} ${r.path}'],
          'imageCacheMb': double.parse((PaintingBinding.instance.imageCache.currentSizeBytes / (1 << 20)).toStringAsFixed(1)),
          'images': PaintingBinding.instance.imageCache.currentSize,
        });
  }

  NavigatorState nav() => controller.state<NavigatorState>(find.byType(Navigator).first);
  Future<void> tab(String label) => tap(find.descendant(of: find.byType(BottomNavigationBar), matching: find.text(label)));

  await measured('blank', () async {});
  await measured('home', () async {
    runApp(ProviderScope(
      key: UniqueKey(),
      overrides: [
        authProvider.overrideWith((ref) => _SignedIn()),
        sessionClientProvider.overrideWithValue(dio),
      ],
      child: const PrimakovApp(),
    ));
    await until(() => find.byType(HomeScreen).evaluate().isNotEmpty, 'главной');
  });
  await measured('homeScroll', () async {
    final list = find.byType(CustomScrollView).hitTestable().first;
    for (final dy in const [-500.0, -500.0, 500.0, 500.0]) {
      await controller.timedDragFrom(controller.getCenter(list), Offset(0, dy), const Duration(milliseconds: 300));
      await pause(350);
    }
  });
  for (final (name, label) in const [('schedule', 'Расписание'), ('services', 'Сервисы'), ('profile', 'Профиль'), ('homeAgain', 'Главная')]) {
    await measured(name, () async {
      await tab(label);
      await pause(500);
    });
  }
  await measured('canteen', () async {
    unawaited(nav().push(MaterialPageRoute<void>(builder: (_) => const CanteenMenuScreen())));
    await pause(700);
  });
  await measured('canteenClosed', () async {
    nav().pop();
    await pause(500);
  });
  await measured('map', () async {
    unawaited(nav().push(MaterialPageRoute<void>(builder: (_) => const CampusMapScreen())));
    await until(() => find.byType(CampusMapView).evaluate().isNotEmpty && controller.state<CampusMapViewState>(find.byType(CampusMapView)).sceneCache.isSharp, 'карты');
  });
  await measured('mapClosed', () async {
    nav().pop();
    await pause(500);
  });
  await measured('blankAgain', () async => runApp(blank));
}
