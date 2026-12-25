// ignore_for_file: invalid_use_of_visible_for_testing_member, avoid_print
import 'dart:convert';
import 'dart:developer' show Timeline;
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_test/flutter_test.dart';

/// Общее для сценариев замеров: шаги, кадры, ожидания, касания. Описание — docs/engineering/performance.md.
final controller = LiveWidgetController(WidgetsBinding.instance);
final List<FrameTiming> _frames = [];

void startFrameLog() => SchedulerBinding.instance.addTimingsCallback(_frames.addAll);

void say(Map<String, Object?> event) => print('BENCH ${jsonEncode(event)}');

Future<void> pause(int ms) => Future<void>.delayed(Duration(milliseconds: ms));

/// Шаг: действие, затем покой, в котором снимается установившаяся память. [extra] — свои показатели сценария.
Future<void> step(String name, Future<void> Function() action, {int settle = 2500, Map<String, Object?> Function()? extra}) async {
  say({'event': 'begin', 'step': name});
  _frames.clear();
  final from = Timeline.now;
  final clock = Stopwatch()..start();
  await action();
  final took = clock.elapsedMilliseconds;
  await pause(settle);
  // Времена кадров приходят пачками раз в секунду
  say({'event': 'end', 'step': name, 'actionMs': took, ..._frameStats(from), ...?extra?.call()});
}

Map<String, Object?> _frameStats(int from) {
  List<double> sorted(Duration Function(FrameTiming) of) => [for (final f in _frames) of(f).inMicroseconds / 1000]..sort();
  double at(List<double> v, double p) => v.isEmpty ? 0 : double.parse(v[(v.length * p).floor().clamp(0, v.length - 1)].toStringAsFixed(1));
  final ui = sorted((f) => f.buildDuration), raster = sorted((f) => f.rasterDuration);
  final now = Timeline.now;
  double ms(int us) => (us / 100).round() / 10;
  return {
    'frames': _frames.length,
    // Экран давно в покое. Последняя секунда в журнал может не успеть, поэтому окно — от двух до одной
    'idleFrames': _frames.where((f) => (now - f.timestampInMicroseconds(FramePhase.rasterFinish)) ~/ 1000000 == 1).length,
    for (final (name, v) in [('ui', ui), ('raster', raster)])
      for (final (label, p) in [('P50', .5), ('P95', .95), ('P99', .99), ('Max', 1.0)]) '$name$label': at(v, p),
    'over16': _frames.where((f) => f.buildDuration.inMicroseconds > 16667 || f.rasterDuration.inMicroseconds > 16667).length,
    // Где потерялось время медленного кадра: начало от старта шага, построение, очередь к GPU, рисование, всего
    'slow': [
      for (final f in _frames)
        if (f.totalSpan.inMicroseconds > 25000)
          [
            ms(f.timestampInMicroseconds(FramePhase.vsyncStart) - from),
            ms(f.buildDuration.inMicroseconds),
            ms(f.timestampInMicroseconds(FramePhase.rasterStart) - f.timestampInMicroseconds(FramePhase.buildFinish)),
            ms(f.rasterDuration.inMicroseconds),
            ms(f.totalSpan.inMicroseconds),
          ],
    ],
  };
}

Future<void> until(bool Function() isReady, [String what = 'экрана']) async {
  final clock = Stopwatch()..start();
  while (!isReady()) {
    if (clock.elapsedMilliseconds > 8000) throw StateError('Шаг не дождался: $what');
    await pause(8);
  }
}

Future<void> tap(Finder finder) async {
  await until(() => finder.hitTestable().evaluate().isNotEmpty, '$finder');
  await controller.tap(finder.hitTestable().last);
}
