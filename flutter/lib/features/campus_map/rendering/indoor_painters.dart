import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../camera/campus_camera.dart';
import 'floor_labels.dart';
import 'floor_scene.dart';
import 'route_artist.dart';

/// План открытого этажа: появление, смена этажей и выбранное помещение.
class FloorPainter extends CustomPainter {
  FloorPainter({required this.camera, required this.entrance, required this.change, required this.floor, this.previous, this.selectedKey, required this.selection})
      : super(repaint: Listenable.merge([camera, entrance, change, selection]));

  final CampusCamera camera;

  /// Здание открывается.
  final Animation<double> entrance;

  /// Прежний этаж уступает место новому.
  final Animation<double> change;
  final FloorScene floor;
  final FloorScene? previous;
  final String? selectedKey;
  final Animation<double> selection;

  @override
  void paint(Canvas canvas, Size size) {
    if (entrance.value == 0) return;
    canvas
      ..clipRect(Offset.zero & size)
      ..translate(camera.translation.dx, camera.translation.dy)
      ..scale(camera.zoom);
    final t = change.value;
    final up = previous == null || floor.plan.level >= previous!.plan.level ? -1.0 : 1.0;
    if (previous != null && t < 1) _floor(canvas, previous!, (1 - t) * entrance.value, Offset(0, -up * 2.5 * t));
    _floor(canvas, floor, (previous == null ? 1 : t) * entrance.value, previous == null ? Offset.zero : Offset(0, up * 2.5 * (1 - t)));
    final space = floor.plan.space(selectedKey);
    if (space == null || selection.value == 0) return;
    final path = FloorScene.pathOf(space), palette = floor.palette, s = selection.value * entrance.value;
    canvas
      ..transform(floor.ground)
      ..drawPath(path, Paint()..color = palette.accent.withValues(alpha: .26 * s))
      ..drawPath(
        path,
        Paint()
          ..color = palette.accent.withValues(alpha: s)
          ..style = PaintingStyle.stroke
          ..strokeJoin = StrokeJoin.round
          ..strokeWidth = 2.5 / camera.zoom,
      );
  }

  void _floor(Canvas canvas, FloorScene scene, double opacity, Offset shift) {
    if (opacity <= 0) return;
    canvas
      ..save()
      ..translate(shift.dx, shift.dy);
    if (opacity < 1) canvas.saveLayer(scene.bounds.inflate(6), Paint()..color = Color.fromRGBO(0, 0, 0, opacity));
    canvas.drawPicture(scene.picture);
    if (opacity < 1) canvas.restore();
    canvas.restore();
  }

  @override
  bool shouldRepaint(FloorPainter old) => old.floor != floor || old.previous != previous || old.selectedKey != selectedKey || old.camera != camera;
}

class FloorLabelsPainter extends CustomPainter {
  FloorLabelsPainter({required this.camera, required this.labels, required this.opacity, required this.onTap, this.selectedKey, this.marked = const {}})
      : super(repaint: Listenable.merge([camera, opacity]));

  final CampusCamera camera;
  final FloorLabels labels;
  final Animation<double> opacity;
  final ValueChanged<String> onTap;
  final String? selectedKey;
  final Set<String> marked;

  @override
  void paint(Canvas canvas, Size size) {
    if (opacity.value == 0) return;
    final screen = Offset.zero & size;
    canvas.clipRect(screen);
    if (opacity.value < 1) canvas.saveLayer(screen, Paint()..color = Color.fromRGBO(0, 0, 0, opacity.value));
    labels.paint(canvas, camera, selectedKey: selectedKey, marked: marked);
    if (opacity.value < 1) canvas.restore();
  }

  @override
  SemanticsBuilderCallback get semanticsBuilder => (_) => labels.semantics(camera, selectedKey, onTap);

  @override
  bool shouldRebuildSemantics(FloorLabelsPainter oldDelegate) => true;

  @override
  bool shouldRepaint(FloorLabelsPainter old) => old.labels != labels || old.selectedKey != selectedKey || !setEquals(old.marked, marked) || old.camera != camera;
}

class RoutePainter extends CustomPainter {
  RoutePainter({required this.camera, required this.artist, required this.progress}) : super(repaint: Listenable.merge([camera, progress]));

  final CampusCamera camera;
  final RouteArtist artist;
  final Animation<double> progress;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.clipRect(Offset.zero & size);
    artist.paint(canvas, camera, progress.value);
  }

  @override
  bool shouldRepaint(RoutePainter old) => old.artist != artist || old.camera != camera;
}
