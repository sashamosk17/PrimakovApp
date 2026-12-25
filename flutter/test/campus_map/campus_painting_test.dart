import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_palette.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_projection.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';
import 'package:primakov_app/features/campus_map/rendering/scene_artist.dart';

import 'campus_map_data_test.dart' show loadCampus;

void main() {
  test('крупный план из видимой области совпадает с полной записью в обеих темах', () async {
    final scene = CampusScene.build(loadCampus(), const CampusProjection(yaw: CampusProjection.portraitYaw));
    final area = Rect.fromCenter(center: scene.projection.project(const Offset(-28, 10)), width: 90, height: 120);

    for (final palette in [CampusPalette.light, CampusPalette.dark]) {
      final artist = SceneArtist(scene, palette);
      Future<Uint8List> pixels(ui.Picture picture) async {
        final recorder = ui.PictureRecorder();
        Canvas(recorder)
          ..scale(3)
          ..translate(-area.left, -area.top)
          ..drawPicture(picture);
        final image = await recorder.endRecording().toImage(270, 360);
        return (await image.toByteData())!.buffer.asUint8List();
      }

      final full = await pixels(artist.recordScene(SceneDetail.close));
      final part = await pixels(artist.recordScene(SceneDetail.close, within: area));
      var different = 0;
      for (var i = 0; i < full.length; i++) {
        if ((full[i] - part[i]).abs() > 3) different++;
      }
      expect(different / full.length, lessThan(.002));
    }
  });
}
