import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

import '../camera/campus_camera.dart';
import '../domain/indoor.dart';
import 'campus_palette.dart';
import 'campus_projection.dart';
import 'indoor_palette.dart';

/// Входы на территории: круглые значки постоянного размера. Главный виден всегда, остальные — вблизи.
class PlacesPainter extends CustomPainter {
  PlacesPainter({required this.camera, required this.projection, required this.places, required this.palette, required this.opacity, required this.languageCode, required this.onTap, this.selectedId})
      : super(repaint: Listenable.merge([camera, opacity]));

  final CampusCamera camera;
  final CampusProjection projection;
  final List<MapPlace> places;
  final CampusPalette palette;
  final Animation<double> opacity;
  final String languageCode;
  final ValueChanged<MapPlace> onTap;
  final String? selectedId;

  static const double radius = 13, _target = 48, _nearZoom = 2.2;

  /// Значки, которые сейчас на экране, и их середины.
  static Iterable<(MapPlace, Offset)> shown(CampusCamera camera, CampusProjection projection, List<MapPlace> places, String? selectedId) sync* {
    final screen = (Offset.zero & camera.viewport).inflate(radius);
    for (final p in places) {
      if (p.kind != PlaceKind.mainEntrance && p.id != selectedId && camera.zoom < _nearZoom) continue;
      final at = camera.toScreen(projection.project(p.at));
      if (screen.contains(at)) yield (p, at);
    }
  }

  static MapPlace? placeAt(CampusCamera camera, CampusProjection projection, List<MapPlace> places, String? selectedId, Offset screen) {
    MapPlace? best;
    var distance = _target / 2;
    for (final (place, at) in shown(camera, projection, places, selectedId)) {
      final d = (at - screen).distance;
      if (d >= distance) continue;
      distance = d;
      best = place;
    }
    return best;
  }

  @override
  void paint(Canvas canvas, Size size) {
    if (opacity.value == 0) return;
    canvas.clipRect(Offset.zero & size);
    if (opacity.value < 1) canvas.saveLayer(Offset.zero & size, Paint()..color = Color.fromRGBO(0, 0, 0, opacity.value));
    for (final (place, at) in shown(camera, projection, places, selectedId)) {
      final isSelected = place.id == selectedId;
      final icon = TextPainter(
        text: TextSpan(
          text: String.fromCharCode(Icons.door_front_door_rounded.codePoint),
          style: TextStyle(fontFamily: Icons.door_front_door_rounded.fontFamily, fontSize: 15, height: 1, color: isSelected ? palette.onAccent : palette.route),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      canvas
        ..drawCircle(at.translate(0, 1.5), radius, Paint()..color = palette.shadow..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3))
        ..drawCircle(at, radius, Paint()..color = isSelected ? palette.accent : palette.labelSurface)
        ..drawCircle(at, radius - .75, Paint()..color = isSelected ? palette.accent : palette.route..style = PaintingStyle.stroke..strokeWidth = 1.5);
      icon
        ..paint(canvas, at - Offset(icon.width / 2, icon.height / 2))
        ..dispose();
    }
    if (opacity.value < 1) canvas.restore();
  }

  @override
  SemanticsBuilderCallback get semanticsBuilder => (size) => [
        if (opacity.value > 0)
        for (final (place, at) in shown(camera, projection, places, selectedId))
          CustomPainterSemantics(
            key: ValueKey(place.id),
            rect: Rect.fromCenter(center: at, width: math.min(_target, size.width), height: _target),
            properties: SemanticsProperties(
              label: place.name.of(languageCode),
              button: true,
              selected: place.id == selectedId,
              textDirection: TextDirection.ltr,
              onTap: () => onTap(place),
            ),
          ),
      ];

  @override
  bool shouldRebuildSemantics(PlacesPainter oldDelegate) => true;

  @override
  bool shouldRepaint(PlacesPainter old) =>
      old.places != places || old.selectedId != selectedId || old.palette != palette || old.projection != projection || old.camera != camera || old.languageCode != languageCode;
}
