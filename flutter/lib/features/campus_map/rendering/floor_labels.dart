import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

import '../camera/campus_camera.dart';
import '../domain/geometry.dart';
import '../domain/indoor.dart';
import 'campus_palette.dart';
import 'floor_scene.dart';
import 'indoor_palette.dart';

/// Что написано на помещении при нынешнем масштабе.
class _Placed {
  const _Placed(this.space, this.lines, this.rect);

  final FloorSpace space;
  final List<TextPainter> lines;
  final Rect rect;
}

/// Подписи этажа. Подпись целиком стоит внутри своего помещения, поэтому соседние не пересекаются:
/// помещения не перекрываются, а стоящее внутри другого вырезано из него. Не вмещается название — остаётся номер, не вмещается номер — видны только блоки.
class FloorLabels {
  FloorLabels({required this.scene, required this.languageCode, required this.textStyle, required this.textScaler, required this.typeName});

  final FloorScene scene;
  final String languageCode;
  final TextStyle textStyle;
  final TextScaler textScaler;
  final String Function(SpaceType) typeName;

  final Map<Object, TextPainter> _texts = {};

  CampusPalette get _palette => scene.palette;

  TextPainter _text(Object key, String text, TextStyle style, {double maxWidth = double.infinity}) => _texts[key] ??= TextPainter(
        text: TextSpan(text: text, style: style),
        textAlign: TextAlign.center,
        textDirection: TextDirection.ltr,
        textScaler: textScaler,
        maxLines: 2,
      )..layout(maxWidth: maxWidth);

  TextPainter _icon(IconData icon, double size, Color color) => _text(
        ('icon', icon.codePoint, size, color),
        String.fromCharCode(icon.codePoint),
        TextStyle(fontFamily: icon.fontFamily, package: icon.fontPackage, fontSize: size, height: 1, color: color),
      );

  /// Варианты от подробного к краткому.
  Iterable<List<TextPainter>> _options(FloorSpace s) sync* {
    final style = textStyle.copyWith(color: _palette.spaceText);
    final number = s.number == null ? null : _text(('number', s.number), s.number!, style.copyWith(fontWeight: FontWeight.w700));
    final name = s.name == null ? null : _text(('name', s.key), s.name!.of(languageCode), style.copyWith(fontSize: textStyle.fontSize! - 1, fontWeight: FontWeight.w500, color: _palette.spaceIcon), maxWidth: 92);
    final icon = s.type == SpaceType.corridor ? null : _icon(s.isClosed ? Icons.lock_rounded : s.type.icon, 15, _palette.spaceIcon);
    if (number != null) {
      if (name != null) yield [number, name];
      yield [number];
    } else {
      if (icon != null && name != null && s.type != SpaceType.wc && s.type != SpaceType.stairs && s.type != SpaceType.lift) yield [icon, name];
      if (icon != null) yield [icon];
    }
  }

  List<_Placed> _place(CampusCamera camera) {
    final placed = <_Placed>[];
    final screen = (Offset.zero & camera.viewport).inflate(40);
    for (final s in scene.plan.spaces) {
      final center = camera.toScreen(scene.centerOf(s));
      if (!screen.contains(center)) continue;
      final polygon = [for (final p in scene.polygons[s.key]!) camera.toScreen(p)];
      final holes = [for (final h in s.holes) [for (final p in h) camera.toScreen(scene.projection.project(p))]];
      for (final lines in _options(s)) {
        final width = lines.map((l) => l.width).reduce(math.max), height = lines.fold(0.0, (sum, l) => sum + l.height);
        final rect = Rect.fromCenter(center: center, width: width, height: height);
        final outer = rect.inflate(2);
        final corners = [outer.topLeft, outer.topRight, outer.bottomLeft, outer.bottomRight];
        if (!corners.every((p) => containsPoint(polygon, p))) continue;
        if (holes.any((h) => h.any(outer.contains) || corners.any((p) => containsPoint(h, p)))) continue;
        placed.add(_Placed(s, lines, rect));
        break;
      }
    }
    return placed;
  }

  /// Кабинеты ещё мелкие: вместо номеров подписаны блоки.
  bool isFar(CampusCamera camera) {
    final rooms = [for (final s in scene.plan.spaces) if (s.number != null) s];
    if (rooms.isEmpty) return false;
    final sizes = [for (final s in rooms) scene.boundsOfSpace(s.key).shortestSide * camera.zoom]..sort();
    return sizes[sizes.length ~/ 2] < 38 * textScaler.scale(1);
  }

  void paint(Canvas canvas, CampusCamera camera, {String? selectedKey, required Set<String> marked}) {
    final far = isFar(camera);
    final blocks = far ? _blocks(camera) : const <(Rect, IndoorBlock)>[];
    for (final p in _place(camera)) {
      // У выбранного своя метка, а на концах пути стоят знаки маршрута
      if (p.space.key == selectedKey || marked.contains(p.space.key)) continue;
      if (blocks.any((b) => b.$1.overlaps(p.rect))) continue;
      var y = p.rect.top;
      for (final line in p.lines) {
        line.paint(canvas, Offset(p.rect.center.dx - line.width / 2, y));
        y += line.height;
      }
    }
    for (final (rect, block) in blocks) {
      _chip(canvas, rect, _blockText(block), _palette.labelSurface, dot: _palette.blockOf(block.color));
    }
    if (scene.plan.space(selectedKey) case final space?) _pin(canvas, camera, space);
  }

  TextPainter _blockText(IndoorBlock b) => _text(('block', b.code), b.name.of(languageCode), textStyle.copyWith(color: _palette.labelText));

  List<(Rect, IndoorBlock)> _blocks(CampusCamera camera) {
    final result = <(Rect, IndoorBlock)>[];
    for (final block in scene.building.blocks) {
      final spaces = [for (final s in scene.plan.spaces) if (s.block == block.code) s];
      if (spaces.isEmpty) continue;
      // Середина блока может попасть во двор, поэтому подпись ставится на ближайшее к ней помещение
      final middle = spaces.map((s) => s.center).reduce((a, b) => a + b) / spaces.length.toDouble();
      final anchor = spaces.reduce((a, b) => (a.center - middle).distance <= (b.center - middle).distance ? a : b);
      final text = _blockText(block);
      final rect = Rect.fromCenter(center: camera.toScreen(scene.centerOf(anchor)), width: text.width + 28, height: text.height + 8);
      if (!result.any((r) => r.$1.inflate(4).overlaps(rect))) result.add((rect, block));
    }
    return result;
  }

  void _chip(Canvas canvas, Rect rect, TextPainter text, Color color, {Color? dot}) {
    final body = RRect.fromRectAndRadius(rect, Radius.circular(rect.height / 2));
    canvas.drawRRect(body.shift(const Offset(0, 1.5)), Paint()..color = _palette.shadow..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3));
    if (_palette.labelEdge case final edge?) canvas.drawRRect(body, Paint()..color = edge..style = PaintingStyle.stroke..strokeWidth = 2);
    canvas.drawRRect(body, Paint()..color = color);
    if (dot != null) canvas.drawCircle(Offset(rect.left + 12, rect.center.dy), 4, Paint()..color = dot);
    text.paint(canvas, Offset(dot == null ? rect.center.dx - text.width / 2 : rect.left + 20, rect.center.dy - text.height / 2));
  }

  /// Метка выбранного помещения: видна при любом масштабе.
  void _pin(Canvas canvas, CampusCamera camera, FloorSpace s) {
    final title = s.number ?? s.name?.of(languageCode) ?? typeName(s.type);
    final text = _text(('pin', s.key), title, textStyle.copyWith(color: _palette.onAccent, fontWeight: FontWeight.w700, fontSize: textStyle.fontSize! + 2));
    final tip = camera.toScreen(scene.centerOf(s));
    final rect = Rect.fromLTWH(tip.dx - text.width / 2 - 12, tip.dy - text.height - 20, text.width + 24, text.height + 10);
    final paint = Paint()..color = _palette.accent;
    _chip(canvas, rect, text, _palette.accent);
    canvas
      ..drawPath(Path()..addPolygon([Offset(tip.dx - 6, rect.bottom - 1), Offset(tip.dx + 6, rect.bottom - 1), tip], true), paint)
      ..drawCircle(tip, 3, Paint()..color = _palette.onAccent)
      ..drawCircle(tip, 2, paint);
    text.paint(canvas, Offset(rect.center.dx - text.width / 2, rect.center.dy - text.height / 2));
  }

  List<CustomPainterSemantics> semantics(CampusCamera camera, String? selectedKey, ValueChanged<String> onTap) => [
        for (final p in _place(camera))
          if (p.space.type.isSelectable)
            CustomPainterSemantics(
              key: ValueKey(p.space.key),
              rect: Rect.fromCenter(center: p.rect.center, width: math.max(48, p.rect.width), height: math.max(48, p.rect.height)),
              properties: SemanticsProperties(
                label: [p.space.number, p.space.name?.of(languageCode) ?? typeName(p.space.type)].nonNulls.join(', '),
                textDirection: TextDirection.ltr,
                button: true,
                selected: p.space.key == selectedKey,
                onTap: () => onTap(p.space.key),
              ),
            ),
      ];

  /// Прямоугольники видимых подписей.
  @visibleForTesting
  List<(String, Rect)> placedFor(CampusCamera camera) => [for (final p in _place(camera)) (p.space.key, p.rect)];

  void dispose() {
    for (final t in _texts.values) {
      t.dispose();
    }
  }
}
