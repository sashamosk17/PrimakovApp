import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_palette.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_projection.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';
import 'package:primakov_app/features/campus_map/rendering/floor_scene.dart';
import 'package:primakov_app/features/campus_map/rendering/scene_artist.dart';
import 'package:primakov_app/features/campus_map/rendering/scene_cache.dart';

import 'campus_map_data_test.dart' show loadCampus;
import 'demo_package.dart';

/// Размытые контуры: буфер под каждый заводится по его границам, а не по видимой части.
class _Blurs implements Canvas {
  final List<Rect> bounds = [];

  @override
  void drawPath(Path path, Paint paint) {
    if (paint.maskFilter != null && !path.getBounds().isEmpty) bounds.add(path.getBounds());
  }

  @override
  void noSuchMethod(Invocation invocation) {}
}

void main() {
  const projection = CampusProjection(yaw: CampusProjection.landscapeYaw);
  final scene = CampusScene.build(loadCampus(), projection);

  test('тени зданий размываются только в пределах тайла', () {
    final artist = SceneArtist(scene, CampusPalette.dark);
    addTearDown(artist.dispose);
    final area = Rect.fromCenter(center: scene.home.center, width: 14, height: 14);
    final canvas = _Blurs();
    artist.paintArea(canvas, SceneDetail.close, area);
    expect(canvas.bounds, isNotEmpty);
    for (final b in canvas.bounds) {
      expect(area.inflate(25).expandToInclude(b), area.inflate(25), reason: 'контур $b больше тайла $area');
    }
  });

  test('план этажа рисуется каждый кадр и ничего не размывает', () {
    final demo = DemoPackage(), building = demo.catalog.buildings.first;
    final floor = FloorScene(demo.floor(building.code, 1), building, projection, CampusPalette.light);
    addTearDown(floor.dispose);
    final canvas = _Blurs();
    floor.draw(canvas);
    expect(canvas.bounds, isEmpty);
  });

  group('память плиток', () {
    SceneCache aimed(Size viewport, double ratio) {
      final cache = SceneCache(scene, CampusPalette.light);
      addTearDown(cache.dispose);
      for (final zoom in [1.3, 3.0, 5.0, 9.0]) {
        cache.aim(Rect.fromCenter(center: scene.home.center, width: viewport.width / zoom, height: viewport.height / zoom), zoom, ratio, viewport: viewport);
        while (cache.work()) {}
        expect(cache.isSharp, isTrue);
      }
      return cache;
    }

    test('на телефоне вдвое меньше предела', () {
      final cache = aimed(const Size(360, 780), 3);
      expect(cache.budget, lessThan(SceneCache.maxBytes ~/ 2));
      expect(cache.bytes, lessThanOrEqualTo(cache.budget));
    });

    test('на планшете предел растёт вместе с экраном', () {
      final cache = aimed(const Size(1318, 824), 2.125);
      expect(cache.budget, greaterThan(40 << 20));
      expect(cache.bytes, lessThanOrEqualTo(cache.budget));
    });
  });
}
