import 'dart:ui' as ui;

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_palette.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_projection.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';
import 'package:primakov_app/features/campus_map/rendering/scene_cache.dart';

import 'campus_map_data_test.dart' show loadCampus;

void main() {
  late CampusScene scene;
  late SceneCache cache;
  setUpAll(() => scene = CampusScene.build(loadCampus(), const CampusProjection(yaw: CampusProjection.portraitYaw)));
  setUp(() => cache = SceneCache(scene, CampusPalette.light));
  tearDown(() => cache.dispose());

  Rect viewAt(Offset center, double zoom) => Rect.fromCenter(center: center, width: 390 / zoom, height: 844 / zoom);
  int finish() {
    var steps = 0;
    while (cache.work(maxTiles: 1)) {
      expect(++steps, lessThan(500), reason: 'очередь должна закончиться');
    }
    return steps;
  }

  test('работа делится на небольшие порции: один шаг — не больше одного тайла', () {
    cache.aim(viewAt(scene.home.center, 1.3), 1.3, 3);
    expect(cache.isSharp, isFalse);
    final before = cache.tileCount;
    cache.work(maxTiles: 1);
    expect(cache.tileCount - before, lessThanOrEqualTo(1));
    finish();
    expect(cache.isSharp, isTrue);
  });

  test('готовые тайлы используются повторно: возврат к виду не требует новой работы', () {
    final home = viewAt(scene.home.center, 1.3);
    cache.aim(home, 1.3, 3);
    finish();
    cache.aim(viewAt(scene.home.center, 5), 5, 3);
    finish();
    cache.aim(home, 1.3, 3);
    expect(cache.isSharp, isTrue);
    expect(finish(), 0);
  });

  test('на телефоне возврат к прежнему масштабу не перерисовывает плитки', () {
    for (final (from, to) in [(1.3, 5.0), (2.5, 7.0), (7.0, 13.0)]) {
      final cache = SceneCache(scene, CampusPalette.light);
      void show(double zoom) {
        cache.aim(viewAt(scene.home.center, zoom), zoom, 2.75);
        while (cache.work()) {}
      }

      show(from);
      show(to);
      final before = cache.renderedTiles;
      show(from);
      expect(cache.renderedTiles, before, reason: '$from → $to → $from');
      expect(cache.bytes, lessThan(50 << 20));
      cache.dispose();
    }
  });

  test('небольшой сдвиг дорисовывает только край', () {
    final center = scene.home.center;
    cache.aim(viewAt(center, 4), 4, 2);
    finish();
    final before = cache.renderedTiles;
    cache.aim(viewAt(center + const Offset(10, 0), 4), 4, 2);
    finish();
    expect(cache.renderedTiles - before, lessThan(before / 3));
  });

  test('память ограничена при долгом просмотре на экране высокой плотности', () {
    for (var i = 0; i < 14; i++) {
      final zoom = 1.3 + i * .8;
      cache.aim(viewAt(scene.home.center + Offset(i * 12.0 - 60, i * 9.0 - 50), zoom), zoom, 3);
      finish();
      expect(cache.isSharp, isTrue, reason: 'масштаб $zoom');
      expect(cache.bytes, lessThanOrEqualTo(SceneCache.maxBytes));
    }
  });

  test('большой экран высокой плотности не выходит за предел памяти', () {
    const zoom = 3.0;
    cache.aim(Rect.fromCenter(center: scene.home.center, width: 2560 / zoom, height: 1440 / zoom), zoom, 3);
    finish();
    expect(cache.isSharp, isTrue);
    expect(cache.bytes, lessThanOrEqualTo(SceneCache.maxBytes));
  });

  test('стык тайлов не виден: картинка совпадает с цельной записью', () async {
    const zoom = 2.0;
    final view = viewAt(scene.projection.project(const Offset(-28, 10)), zoom);
    cache.aim(view, zoom, 1);
    finish();
    Future<List<int>> pixels(void Function(Canvas) draw) async {
      final recorder = ui.PictureRecorder();
      draw(Canvas(recorder)
        ..scale(zoom)
        ..translate(-view.left, -view.top));
      final image = await recorder.endRecording().toImage(390, 844);
      return (await image.toByteData())!.buffer.asUint8List();
    }

    final tiled = await pixels((c) => cache.paint(c, view));
    final whole = await pixels((c) => c.drawPicture(cache.artist.recordScene(cache.detail)));
    var sum = 0, strong = 0;
    for (var i = 0; i < whole.length; i++) {
      final d = (tiled[i] - whole[i]).abs();
      sum += d;
      if (d > 90) strong++;
    }
    expect(sum / whole.length, lessThan(5));
    expect(strong / whole.length, lessThan(.004));
  });
}
