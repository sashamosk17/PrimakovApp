import 'dart:math' as math;
import 'package:flutter/painting.dart';

import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/camera/campus_camera.dart';
import 'package:primakov_app/features/campus_map/domain/campus_map.dart';
import 'package:primakov_app/features/campus_map/domain/geometry.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_projection.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';
import 'package:primakov_app/features/campus_map/rendering/label_layout.dart';

import 'campus_map_data_test.dart' show loadCampus;

void main() {
  late CampusMap map;
  setUpAll(() => map = loadCampus());

  group('проекция', () {
    test('точка земли восстанавливается при любом повороте', () {
      for (final yaw in [0.0, 0.7, math.pi / 2]) {
        final p = CampusProjection(yaw: yaw);
        const point = Offset(37, -52);
        expect((p.unprojectGround(p.project(point)) - point).distance, lessThan(1e-9));
      }
    });

    test('высота поднимает точку вверх по экрану', () {
      const p = CampusProjection(yaw: 0);
      expect(p.project(Offset.zero, 10).dy, lessThan(p.project(Offset.zero).dy));
      expect(p.project(Offset.zero, 10).dx, p.project(Offset.zero).dx);
    });
  });

  for (final yaw in [CampusProjection.landscapeYaw, CampusProjection.portraitYaw]) {
    group('сцена, поворот ${yaw.toStringAsFixed(2)}', () {
      late CampusScene scene;
      setUpAll(() => scene = CampusScene.build(map, CampusProjection(yaw: yaw)));

      test('ближняя к зрителю часть рисуется позже дальней', () {
        final order = scene.solids.whereType<ScenePart>().toList();
        for (var i = 0; i < order.length; i++) {
          for (var j = i + 1; j < order.length; j++) {
            final a = order[i], b = order[j];
            if (!a.bounds.overlaps(b.bounds)) continue;
            expect(drawnBefore(b.footprint, a.footprint), isNot(true), reason: '${b.objectId} должен быть раньше ${a.objectId}');
          }
        }
      });

      test('нажатие на центр крыши выбирает этот объект, если его не заслоняет ближний', () {
        final parts = scene.solids.whereType<ScenePart>().toList();
        for (final (i, part) in parts.indexed) {
          final c = polygonCenter(part.roof);
          if (parts.skip(i + 1).any((nearer) => nearer.contains(c))) continue;
          expect(scene.hitTest(c), part.objectId);
        }
      });

      test('до каждого объекта можно дотянуться нажатием', () {
        final reachable = {for (final part in scene.solids.whereType<ScenePart>()) scene.hitTest(polygonCenter(part.roof))};
        for (final o in map.objects) {
          expect(reachable.contains(o.id) || map.childrenOf(o.id).isNotEmpty, isTrue, reason: o.id);
        }
      });

      test('нажатие на газон ничего не выбирает, на поле — стадион', () {
        expect(scene.hitTest(scene.bounds.topLeft), isNull);
        expect(scene.hitTest(scene.projection.project(map.objectById('stadium')!.stadium!.center)), 'stadium');
      });

      test('деревья не стоят на зданиях, дорогах и поле', () {
        for (final tree in scene.solids.whereType<SceneTree>()) {
          final ground = scene.projection.unprojectGround(tree.base);
          for (final o in map.objects) {
            for (final p in o.parts) {
              expect(containsPoint(p.points, ground), isFalse);
            }
          }
        }
      });
    });
  }

  group('камера', () {
    CampusCamera camera() => CampusCamera()
      ..configure(viewport: const Size(390, 700), world: const Rect.fromLTWH(-300, -200, 600, 400), home: const Rect.fromLTWH(-100, -150, 200, 300));

    test('экран → сцена → экран после сдвига и масштаба', () {
      final c = camera()
        ..zoomAt(const Offset(100, 200), 2.3)
        ..panBy(const Offset(-40, 25));
      const p = Offset(123, 321);
      expect((c.toScreen(c.toScene(p)) - p).distance, lessThan(1e-6));
    });

    test('масштаб сохраняет точку под пальцем', () {
      final c = camera();
      const focal = Offset(250, 300);
      final before = c.toScene(focal);
      c.zoomAt(focal, 1.8);
      expect((c.toScene(focal) - before).distance, lessThan(1e-6));
    });

    test('масштаб и сдвиг ограничены', () {
      final c = camera()..zoomAt(Offset.zero, 1e6);
      expect(c.zoom, c.maxZoom);
      c.zoomAt(Offset.zero, 1e-9);
      expect(c.zoom, c.minZoom);
      c.panBy(const Offset(1e6, 1e6));
      expect(const Rect.fromLTWH(-300, -200, 600, 400).inflate(1).contains(c.toScene(const Offset(195, 350))), isTrue);
    });

    test('общий вид вмещает кампус, приближение ставит объект в свободную область', () {
      final c = camera();
      expect(c.toScreen(const Offset(-100, -150)).dx, greaterThanOrEqualTo(0));
      expect(c.toScreen(const Offset(100, 150)).dx, lessThanOrEqualTo(390));
      c.pose = c.poseFor(const Rect.fromLTWH(-20, -20, 40, 40), padding: const EdgeInsets.only(top: 80, bottom: 300));
      final center = c.toScreen(Offset.zero);
      expect(center.dy, closeTo((80 + 400) / 2, 1));
    });
  });

  group('подписи', () {
    test('не накладываются ни на одном масштабе; главные видны на общем виде', () {
      final scene = CampusScene.build(map, const CampusProjection(yaw: CampusProjection.portraitYaw));
      for (final zoom in [1.0, 1.5, 2.5, 4.0, 8.0]) {
        final placed = layoutLabels(
          labels: scene.labels,
          zoom: zoom,
          sizeOf: (id) => const Size(110, 30),
        );
        for (final a in placed) {
          for (final b in placed) {
            if (!identical(a, b)) expect(a.rect.overlaps(b.rect), isFalse, reason: '${a.id}/${b.id} $zoom');
          }
        }
        if (zoom < 2) expect(placed.map((l) => l.id), containsAll(['school-1-7', 'school-8-11']));
        if (zoom < 2) expect(placed.map((l) => l.id), isNot(contains('arts')));
        if (zoom >= 8) expect(placed.map((l) => l.id), containsAll(['arts', 'science']));
      }
    });
  });
}
