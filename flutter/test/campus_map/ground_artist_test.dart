import 'dart:ui' as ui;

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_palette.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_projection.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';
import 'package:primakov_app/features/campus_map/rendering/ground_artist.dart';

import 'campus_map_data_test.dart' show loadCampus;

/// Запоминает, что размывается и какие картинки рисуются.
class _Spy implements Canvas {
  int blurs = 0;
  final List<(ui.Image, Rect)> images = [];

  @override
  void drawPath(Path path, Paint paint) => blurs += paint.maskFilter == null ? 0 : 1;

  @override
  void drawImageRect(ui.Image image, Rect src, Rect dst, Paint paint) => images.add((image, dst));

  @override
  void noSuchMethod(Invocation invocation) {}
}

void main() {
  final scene = CampusScene.build(loadCampus(), const CampusProjection(yaw: CampusProjection.portraitYaw));

  for (final (name, palette) in [('светлая', CampusPalette.light), ('тёмная', CampusPalette.dark)]) {
    test('$name тема: земля повторяется в каждом тайле и не размывает контуры заново', () {
      final artist = GroundArtist(scene, palette), spy = _Spy();
      addTearDown(artist.dispose);
      artist.paint(spy);
      expect(spy.blurs, 0, reason: 'размытие контура на всю территорию стоит сотни мегабайт видеопамяти на тайл');
      expect(spy.images, isNotEmpty, reason: 'пятна остались, но готовыми картинками');
    });
  }

  test('мягкие пятна занимают в памяти не больше 8 МБ', () {
    final artist = GroundArtist(scene, CampusPalette.dark), spy = _Spy();
    addTearDown(artist.dispose);
    artist.paint(spy);
    final bytes = spy.images.fold(0, (sum, i) => sum + i.$1.width * i.$1.height * 4);
    expect(bytes, lessThan(8 << 20));
  });
}
