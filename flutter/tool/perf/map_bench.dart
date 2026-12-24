// ignore_for_file: invalid_use_of_visible_for_testing_member, avoid_print
import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:dio/dio.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/config/app_theme.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_screen.dart';
import 'package:primakov_app/features/campus_map/ui/campus_map_view.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

import '../../test/campus_map/demo_package.dart';
import '../../test/helpers/api_stub.dart';

/// Сценарий замеров карты на устройстве: настоящий экран, настоящие касания, сеть подменена демо-пакетом.
/// Запускает и собирает результат scripts/perf/device.mjs, описание — docs/engineering/performance.md.
const _dir = '/data/local/tmp/primakov_bench';

final _navigator = GlobalKey<NavigatorState>();
final _controller = LiveWidgetController(WidgetsBinding.instance);
final List<FrameTiming> _frames = [];

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setPreferredOrientations(const [DeviceOrientation.landscapeLeft]);
  await Hive.initFlutter();
  await OfflineCacheService().init();
  final config = jsonDecode(File('$_dir/config.json').readAsStringSync()) as Map<String, dynamic>;
  final demo = DemoPackage('$_dir/indoor.json');
  final dio = ApiConfig.createDio()..httpClientAdapter = ApiStub((o) => _reply(demo, o));
  SchedulerBinding.instance.addTimingsCallback(_frames.addAll);
  runApp(ProviderScope(
    overrides: [sessionClientProvider.overrideWithValue(dio)],
    child: MaterialApp(
      navigatorKey: _navigator,
      theme: AppTheme.lightTheme,
      locale: const Locale('ru'),
      supportedLocales: const [Locale('ru'), Locale('en')],
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: const Scaffold(body: Center(child: Text('Замер карты'))),
    ),
  ));
  await _pause(2500);
  try {
    await _run(config['mode'] as String);
  } catch (e, s) {
    _say({'event': 'error', 'message': '$e'.split('\n').first});
    print(s);
  }
  _say({'event': 'done'});
}

ResponseBody _reply(DemoPackage demo, RequestOptions o) {
  final floor = RegExp(r'/campus/indoor/buildings/(.+)/floors/(\d+)').firstMatch(o.path);
  final data = switch (o.path) {
    '/campus/indoor' => demo.catalogJson(),
    '/campus/indoor/graph' => demo.graphJson(),
    _ when floor != null => demo.floorJson(floor[1]!, int.parse(floor[2]!))!,
    _ => <Object>[],
  };
  return jsonReply(200, {'status': 'success', 'data': data});
}

void _say(Map<String, Object?> event) => print('BENCH ${jsonEncode(event)}');

Future<void> _pause(int ms) => Future<void>.delayed(Duration(milliseconds: ms));

CampusMapViewState get _view => _controller.state(find.byType(CampusMapView));

/// Шаг: действие, затем покой, в котором снимается установившаяся память.
Future<void> _step(String name, Future<void> Function() action, {int settle = 2500}) async {
  _say({'event': 'begin', 'step': name});
  _frames.clear();
  final clock = Stopwatch()..start();
  await action();
  final took = clock.elapsedMilliseconds;
  await _pause(settle);
  // Времена кадров приходят пачками раз в секунду
  _say({'event': 'end', 'step': name, 'actionMs': took, ..._frameStats(), if (find.byType(CampusMapView).evaluate().isNotEmpty) ..._cacheStats()});
}

Map<String, Object?> _cacheStats() => {'tiles': _view.sceneCache.tileCount, 'tileMb': _view.sceneCache.bytes >> 20, 'zoom': double.parse(_view.camera.zoom.toStringAsFixed(2))};

Map<String, Object?> _frameStats() {
  List<double> sorted(Duration Function(FrameTiming) of) => [for (final f in _frames) of(f).inMicroseconds / 1000]..sort();
  double at(List<double> v, double p) => v.isEmpty ? 0 : double.parse(v[(v.length * p).floor().clamp(0, v.length - 1)].toStringAsFixed(1));
  final ui = sorted((f) => f.buildDuration), raster = sorted((f) => f.rasterDuration);
  return {
    'frames': _frames.length,
    for (final (name, v) in [('ui', ui), ('raster', raster)])
      for (final (label, p) in [('P50', .5), ('P95', .95), ('P99', .99), ('Max', 1.0)]) '$name$label': at(v, p),
    'over16': _frames.where((f) => f.buildDuration.inMicroseconds > 16667 || f.rasterDuration.inMicroseconds > 16667).length,
  };
}

Future<void> _until(bool Function() isReady) async {
  final clock = Stopwatch()..start();
  while (!isReady()) {
    if (clock.elapsedMilliseconds > 8000) throw StateError('Шаг не дождался экрана');
    await _pause(8);
  }
}

Future<void> _open() async {
  _navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => const CampusMapScreen()));
  await _until(() => find.byType(CampusMapView).evaluate().isNotEmpty && _view.sceneCache.isSharp);
}

Future<void> _close() async {
  _navigator.currentState!.popUntil((route) => route.isFirst);
  await _until(() => find.byType(CampusMapView).evaluate().isEmpty);
}

Future<void> _tap(Finder finder) async {
  await _until(() => finder.hitTestable().evaluate().isNotEmpty);
  await _controller.tap(finder.hitTestable().last);
}

Future<void> _enter() async {
  final view = _view, building = view.widget.buildings.first;
  await _controller.tapAt(view.camera.toScreen(view.scene.boundsOfObject(building.objectId).center));
  await _pause(kDoubleTapTimeout.inMilliseconds + 900);
  await _tap(find.text('Внутри здания'));
  await _until(() => _view.opening == 1);
}

Future<void> _floor(int level) async {
  await _tap(find.byWidgetPredicate((w) => w is Semantics && w.properties.label == '$level этаж'));
  await _until(() => _view.floor?.plan.level == level);
  await _pause(400);
}

Future<void> _search(String query) async {
  await _tap(find.byType(TextField));
  await _pause(300);
  _controller.widget<TextField>(find.byType(TextField).last).controller!.text = query;
  await _pause(300);
  await _tap(find.byType(ListTile).first);
  await _pause(900);
}

Future<void> _pan() async {
  final middle = _view.camera.viewport.center(Offset.zero);
  for (final by in const [Offset(-260, -120), Offset(300, 60), Offset(-120, 200), Offset(100, -160)]) {
    await _controller.timedDragFrom(middle, by, const Duration(milliseconds: 420));
    await _pause(250);
  }
}

Future<void> _zoom(double factor, int times) async {
  for (var i = 0; i < times; i++) {
    _view.zoomBy(factor);
    await _pause(420);
  }
}

Future<void> _run(String mode) async {
  await _step('idle', () async {});
  if (mode == 'cycles') {
    for (var i = 1; i <= 20; i++) {
      await _open();
      await _zoom(1.7, 2);
      await _close();
      if (i % 5 == 0) await _step('cycle$i', () async {}, settle: 1500);
    }
    return;
  }
  await _step('open', _open);
  await _step('pan', _pan);
  // К лесу у края: здания там не раскрываются, а приближение самое сильное
  await _step('zoomMax', () async {
    await _controller.dragFrom(_view.camera.viewport.center(Offset.zero), const Offset(330, 180));
    await _zoom(1.7, 6);
    await _pan();
  });
  await _step('zoomOut', () async {
    _view.showAll();
    await _pause(1000);
  });
  await _step('enter', _enter);
  await _step('floors', () async {
    for (final level in [2, 3, 1, 2]) {
      await _floor(level);
    }
  });
  await _step('indoorPan', () async {
    await _zoom(1.7, 1);
    await _pan();
  });
  await _step('route', () async {
    await _search('301');
    await _tap(find.text('Маршрут'));
    await _pause(500);
    await _search('101');
    await _until(() => _view.widget.route != null);
    await _pause(1200);
  });
  await _step('closed', _close);
  if (mode == 'full') await _step('closed60', () async {}, settle: 60000);
}
