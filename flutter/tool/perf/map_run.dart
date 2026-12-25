// ignore_for_file: invalid_use_of_visible_for_testing_member
import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';

import '../../test/campus_map/demo_package.dart';
import '../../test/helpers/api_stub.dart';
import 'bench_kit.dart';

/// Сценарий карты: настоящий экран, настоящие касания, сеть подменена демо-пакетом.
final navigator = GlobalKey<NavigatorState>();

ResponseBody mapReply(DemoPackage demo, RequestOptions o) {
  final floor = RegExp(r'/campus/indoor/buildings/(.+)/floors/(\d+)').firstMatch(o.path);
  final data = switch (o.path) {
    '/campus/indoor' => demo.catalogJson(),
    '/campus/indoor/graph' => demo.graphJson(),
    _ when floor != null => demo.floorJson(floor[1]!, int.parse(floor[2]!))!,
    _ => <Object>[],
  };
  return jsonReply(200, {'status': 'success', 'data': data});
}

Future<void> _measured(String name, Future<void> Function() action, {int settle = 2500}) =>
    step(name, action, settle: settle, extra: () => {..._opened, if (find.byType(CampusMapView).evaluate().isNotEmpty) ..._cacheStats()});

/// Три разных момента открытия, мс от нажатия: карта видна, карта отвечает на касания, всё в полной чёткости.
Map<String, Object?> _opened = const {};

CampusMapViewState get _view => controller.state(find.byType(CampusMapView));

Map<String, Object?> _cacheStats() => {'tiles': _view.sceneCache.tileCount, 'tileMb': _view.sceneCache.bytes >> 20, 'zoom': double.parse(_view.camera.zoom.toStringAsFixed(2))};

Future<void> _open() async {
  final clock = Stopwatch()..start();
  final map = find.byType(CampusMapView);
  int? image, touch;
  unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => const CampusMapScreen())));
  await until(() {
    if (map.evaluate().isEmpty) return false;
    if (_view.isSceneVisible) image ??= clock.elapsedMilliseconds;
    // Отвечает не пустой экран, а карта, на которой уже видно, куда нажимать
    if (image != null && map.hitTestable().evaluate().isNotEmpty) touch ??= clock.elapsedMilliseconds;
    return touch != null && _view.sceneCache.isSharp;
  }, 'карты');
  _opened = {'firstImageMs': image, 'interactiveMs': touch, 'sharpMs': clock.elapsedMilliseconds};
}

Future<void> _close() async {
  navigator.currentState!.popUntil((route) => route.isFirst);
  await until(() => find.byType(CampusMapView).evaluate().isEmpty);
}

Future<void> _enter() async {
  final view = _view, building = view.widget.buildings.first;
  await controller.tapAt(view.camera.toScreen(view.scene.boundsOfObject(building.objectId).center));
  await pause(kDoubleTapTimeout.inMilliseconds + 900);
  await tap(find.text('Внутри здания'));
  await until(() => _view.opening == 1);
}

Future<void> _floor(int level) async {
  await tap(find.byWidgetPredicate((w) => w is Semantics && w.properties.label == '$level этаж'));
  await until(() => _view.floor?.plan.level == level);
  await pause(400);
}

Future<void> _search(String query) async {
  await tap(find.byType(TextField));
  await pause(300);
  controller.widget<TextField>(find.byType(TextField).last).controller!.text = query;
  await pause(300);
  await tap(find.byType(ListTile).first);
  await pause(900);
}

Future<void> _pan() async {
  final middle = _view.camera.viewport.center(Offset.zero);
  for (final by in const [Offset(-260, -120), Offset(300, 60), Offset(-120, 200), Offset(100, -160)]) {
    await controller.timedDragFrom(middle, by, const Duration(milliseconds: 420));
    await pause(250);
  }
}

Future<void> _zoom(double factor, int times) async {
  for (var i = 0; i < times; i++) {
    _view.zoomBy(factor);
    await pause(420);
  }
}

/// Один полный проход: здание, этажи, движение, маршрут.
Future<void> _tour() async {
  await _open();
  await _zoom(1.7, 2);
  await _pan();
  _view.showAll();
  await pause(2500);
  await _enter();
  for (final level in [2, 3, 1]) {
    await _floor(level);
  }
  await _search('301');
  await tap(find.text('Маршрут'));
  await pause(400);
  await _search('101');
  await until(() => _view.widget.route != null);
  await _close();
}

/// [isWarm] — карту один раз открыли и закрыли до замера: отделяет цену первого показа от цены самого перехода.
Future<void> runMap(String mode, {bool isWarm = false}) async {
  if (isWarm) {
    await _open();
    await _close();
    await pause(1500);
  }
  if (mode == 'stress') {
    for (var i = 1; i <= 20; i++) {
      await _tour();
      if (i == 1 || i % 5 == 0) await _measured('tour$i', () async {}, settle: 1500);
    }
    await _measured('after30', () async {}, settle: 28500);
    await _measured('after60', () async {}, settle: 30000);
    return;
  }
  if (mode == 'cycles') {
    for (var i = 1; i <= 20; i++) {
      await _open();
      await _zoom(1.7, 2);
      await _close();
      if (i % 5 == 0) await _measured('cycle$i', () async {}, settle: 1500);
    }
    return;
  }
  await _measured('open', _open);
  _opened = const {};
  await _measured('pan', _pan);
  // К лесу у края: здания там не раскрываются, а приближение самое сильное
  await _measured('zoomMax', () async {
    await controller.dragFrom(_view.camera.viewport.center(Offset.zero), const Offset(330, 180));
    await _zoom(1.7, 6);
    await _pan();
  });
  await _measured('zoomOut', () async {
    _view.showAll();
    await pause(1000);
  });
  await _measured('enter', _enter);
  await _measured('floors', () async {
    for (final level in [2, 3, 1, 2]) {
      await _floor(level);
    }
  });
  await _measured('indoorPan', () async {
    await _zoom(1.7, 1);
    await _pan();
  });
  await _measured('route', () async {
    await _search('301');
    await tap(find.text('Маршрут'));
    await pause(500);
    await _search('101');
    await until(() => _view.widget.route != null);
    await pause(1200);
  });
  await _measured('closed', _close);
  // Второе открытие: разбор данных уже позади, сцена собирается заново
  await _measured('reopen', _open);
  _opened = const {};
  await _measured('closedAgain', _close);
  if (mode == 'full') await _measured('closed60', () async {}, settle: 60000);
}
