import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_projection.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';
import 'package:primakov_app/features/campus_map/rendering/label_layout.dart';

import 'campus_map_data_test.dart' show loadCampus;

void main() {
  late CampusScene scene;
  setUpAll(() => scene = CampusScene.build(loadCampus(), const CampusProjection(yaw: CampusProjection.portraitYaw)));

  const screen = Size(390, 844);
  const search = Rect.fromLTWH(12, 40, 366, 52), controls = Rect.fromLTWH(326, 640, 52, 192);
  const free = Rect.fromLTRB(4, 4, 386, 840);

  LabelLayout layout({double textScale = 1}) => LabelLayout(
        scene: scene,
        sizeOf: (id, isCompact) => isCompact ? const Size(28, 28) : Size(30 + scene.map.objectById(id)!.short.of('ru').length * 7.0 * textScale, 14 + 12 * textScale),
      );

  /// Камера, у которой [center] сцены в середине экрана.
  void place(LabelLayout l, double zoom, {Offset? center, String? selected, bool settled = true, List<Rect> obstacles = const [search, controls]}) => l.update(
        zoom: zoom,
        translation: screen.center(Offset.zero) - (center ?? scene.home.center) * zoom,
        free: free,
        obstacles: obstacles,
        selectedId: selected,
        isSettled: settled,
      );

  const homeZoom = 1.27;

  test('подписи не накладываются друг на друга и на интерфейс и не выходят за экран', () {
    for (final scale in [1.0, 1.6]) {
      final l = layout(textScale: scale);
      for (final zoom in [homeZoom, 1.8, 2.5, 4.0, 8.0]) {
        place(l, zoom);
        expect(l.placed, isNotEmpty);
        for (final a in l.placed) {
          final r = l.rectOf(a);
          expect(free.contains(r.topLeft) && free.contains(r.bottomRight), isTrue, reason: '${a.id} $zoom');
          expect(r.overlaps(search) || r.overlaps(controls), isFalse, reason: '${a.id} $zoom');
          for (final b in l.placed) {
            if (!identical(a, b)) expect(r.overlaps(l.rectOf(b)), isFalse, reason: '${a.id}/${b.id} $zoom');
          }
        }
      }
    }
  });

  test('общий вид: корпуса подписаны, блоков нет; вблизи появляются блоки', () {
    final l = layout();
    place(l, homeZoom);
    final ids = l.placed.map((p) => p.id);
    expect(ids, containsAll(['school-1-7', 'school-8-11', 'stadium']));
    expect(ids, isNot(contains('arts')));
    place(l, 7, center: scene.boundsOfObject('school-8-11').center);
    expect(l.placed.map((p) => p.id), contains('atrium'));
    expect(l.placed.map((p) => p.id), isNot(contains('school-8-11')));
  });

  test('занятое место обходится: подпись переезжает, а не пропадает', () {
    final l = layout();
    place(l, homeZoom, obstacles: const []);
    final before = l.placed.firstWhere((p) => p.id == 'school-1-7');
    final blocker = l.rectOf(before);
    place(l, homeZoom, obstacles: [blocker]);
    final after = l.placed.firstWhere((p) => p.id == 'school-1-7');
    expect(l.rectOf(after).overlaps(blocker), isFalse);
  });

  test('подпись закрывает меньше зданий, чем на прежнем постоянном месте', () {
    final l = layout();
    place(l, homeZoom);
    double covered(Rect r) => scene.solids.whereType<ScenePart>().where((p) => p.objectId != null).fold(0, (sum, p) {
          final b = l.toScreen(p.bounds).intersect(r);
          return sum + (b.width > 0 && b.height > 0 ? b.width * b.height : 0);
        });
    var now = 0.0, fixed = 0.0;
    for (final p in l.placed.where((p) => !p.isCompact)) {
      final r = l.rectOf(p);
      final anchor = l.toScreen(scene.labels.firstWhere((s) => s.id == p.id).anchor & Size.zero).topLeft;
      now += covered(r);
      fixed += covered(Rect.fromLTWH(anchor.dx - r.width / 2, anchor.dy - r.height - 7, r.width, r.height));
    }
    expect(now, lessThan(fixed * .75));
  });

  test('при медленном перетаскивании подписи не прыгают с места на место и не мигают', () {
    final l = layout();
    place(l, 2.2);
    final spots = {for (final p in l.placed) p.id: p.spot};
    final history = <String, List<bool>>{};
    var jumps = 0;
    for (var i = 1; i <= 80; i++) {
      place(l, 2.2, center: scene.home.center + Offset(i * .5, i * .3), settled: false);
      final now = {for (final p in l.placed) p.id: p.spot};
      for (final label in scene.labels) {
        (history[label.id] ??= []).add(now.containsKey(label.id));
        if (now[label.id] != null && spots[label.id] != null && now[label.id] != spots[label.id]) jumps++;
      }
      spots
        ..clear()
        ..addAll(now);
    }
    expect(jumps, lessThan(4));
    for (final MapEntry(:key, :value) in history.entries) {
      var changes = 0;
      for (var i = 1; i < value.length; i++) {
        if (value[i] != value[i - 1]) changes++;
      }
      expect(changes, lessThanOrEqualTo(2), reason: key);
    }
  });

  test('остановка камеры на том же месте ничего не меняет', () {
    final l = layout();
    place(l, 2.2);
    final before = [for (final p in l.placed) (p.id, l.rectOf(p))];
    place(l, 2.2);
    place(l, 2.2);
    expect([for (final p in l.placed) (p.id, l.rectOf(p))], before);
  });

  test('у порога масштаба блоки не мигают', () {
    final l = layout();
    final center = scene.boundsOfObject('school-8-11').center;
    place(l, 3.05, center: center);
    expect(l.placed.any((p) => p.id == 'school-8-11'), isFalse);
    place(l, 2.95, center: center, settled: false);
    expect(l.placed.any((p) => p.id == 'school-8-11'), isFalse);
    place(l, 2.5, center: center);
    expect(l.placed.any((p) => p.id == 'school-8-11'), isTrue);
  });

  test('выбранный объект подписан, даже если это блок на общем виде', () {
    final l = layout();
    place(l, homeZoom, selected: 'arts');
    expect(l.placed.first.id, 'arts');
    expect(l.placed.first.isCompact, isFalse);
  });

  test('вблизи подпись стоит на своём здании, а не на соседнем', () {
    for (final id in ['atrium', 'arts', 'extra', 'canteen', 'science', 'humanities', 'sports']) {
      for (final zoom in [3.5, 5.0, 8.0]) {
        final l = layout();
        place(l, zoom, center: scene.boundsOfObject(id).center);
        for (final p in l.placed.where((p) => scene.map.objectById(p.id)!.stadium == null)) {
          final middle = (l.rectOf(p).center - (screen.center(Offset.zero) - scene.boundsOfObject(id).center * zoom)) / zoom;
          expect(scene.hitTest(middle), anyOf(isNull, p.id), reason: '$id $zoom: ${p.id} ${p.spot}');
        }
      }
    }
  });

  test('здание больше экрана остаётся подписанным, даже если его середина не видна', () {
    final l = layout();
    final area = scene.boundsOfObject('sports');
    place(l, 9, center: Offset.lerp(area.center, area.topCenter, .35));
    expect(l.placed.map((p) => p.id), contains('sports'));
  });

  test('чужие подписи не закрывают выбранный объект', () {
    for (final id in ['school-8-11', 'sports', 'vzlet-1', 'preschool']) {
      final l = layout();
      final area = scene.boundsOfObject(id);
      place(l, 2.4, center: area.center);
      place(l, 2.4, center: area.center, selected: id);
      final parts = [for (final p in scene.partsOf(id)) l.toScreen(p.bounds)];
      for (final p in l.placed.where((p) => p.id != id)) {
        expect(parts.any(l.rectOf(p).overlaps), isFalse, reason: '$id: ${p.id}');
      }
    }
  });

  test('ни на одном масштабе и повороте подпись не лежит на чужом здании', () {
    for (final yaw in [CampusProjection.portraitYaw, CampusProjection.landscapeYaw]) {
      final scene = CampusScene.build(loadCampus(), CampusProjection(yaw: yaw));
      final l = LabelLayout(scene: scene, sizeOf: (id, isCompact) => isCompact ? const Size(28, 28) : const Size(100, 26));
      for (var zoom = 1.2; zoom < 7; zoom *= 1.12) {
        for (final id in ['vzlet-1', 'boarding-3', 'preschool', 'school-8-11', 'sports']) {
          final offset = screen.center(Offset.zero) - scene.boundsOfObject(id).center * zoom;
          l.update(zoom: zoom, translation: offset, free: free);
          for (final p in l.placed) {
            final r = l.rectOf(p).deflate(3);
            for (final point in [r.topLeft, r.topRight, r.bottomLeft, r.bottomRight, r.center, r.topCenter, r.bottomCenter]) {
              final under = scene.partAt((point - offset) / zoom)?.objectId;
              final isOwn = under == null || under == p.id || scene.map.objectById(under)?.parentId == p.id;
              expect(isOwn, isTrue, reason: '${p.id} (${p.spot}) на $under, масштаб $zoom');
            }
          }
        }
      }
    }
  });
}
