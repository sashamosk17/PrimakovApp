import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../camera/campus_camera.dart';
import '../domain/campus_map.dart';
import 'campus_palette.dart';
import 'campus_scene.dart';
import 'label_layout.dart';
import 'scene_artist.dart';

/// Готовые картинки сцены для одной темы и одного поворота. Общий и средний план пишутся один раз, крупный — для видимой области.
class SceneCache {
  SceneCache(CampusScene scene, this.palette) : _artist = SceneArtist(scene, palette);

  final CampusPalette palette;
  final SceneArtist _artist;
  final Map<SceneDetail, ui.Picture> _scenes = {};
  String? _objectId;
  ui.Picture? _object;
  Path? _outline;

  _Snapshot? _overview;
  _Snapshot? _sharp;

  static const double _maxSide = 4096;

  ui.Picture _scene(SceneDetail detail) => _scenes[detail] ??= _artist.recordScene(detail);

  /// Рисует сцену готовым снимком: повторять тысячи контуров на каждый кадр слишком дорого.
  /// Чёткий снимок берётся с запасом вокруг экрана и обновляется, когда камера остановилась,
  /// ушла за его край или масштаб изменился заметно; под ним лежит грубый снимок всей территории.
  void paintScene(Canvas canvas, Rect view, double zoom, double pixelRatio, {required bool isSettled}) {
    final sharp = _sharp;
    final ratio = sharp == null ? 0.0 : zoom / sharp.zoom;
    final covers = sharp != null && sharp.covers(view);
    final isFresh = covers && (ratio - 1).abs() < .002 && sharp.pixelRatio == pixelRatio;
    final isUsable = isSettled ? isFresh : (ratio > 1 / 1.8 && ratio < 1.8 && (covers || ratio < .998));
    if (!isUsable) {
      sharp?.dispose();
      _sharp = _snapshot(view.inflate(view.shortestSide * (isSettled ? .3 : .25)), zoom, pixelRatio);
    }
    if (!_sharp!.covers(view)) (_overview ??= _snapshot(_artist.scene.bounds, 0, 1)).paint(canvas);
    _sharp!.paint(canvas);
  }

  /// [zoom] 0 — вписать область в 2048 точек.
  _Snapshot _snapshot(Rect area, double zoom, double pixelRatio) {
    final limit = (zoom == 0 ? 2048 : _maxSide) / area.longestSide;
    final scale = zoom == 0 ? limit : math.min(zoom * pixelRatio, limit);
    final detail = SceneDetail.forZoom(zoom == 0 ? scale : zoom);
    final isClose = detail == SceneDetail.close;
    final scene = isClose ? _artist.recordScene(detail, within: area) : _scene(detail);
    final recorder = ui.PictureRecorder();
    Canvas(recorder)
      ..scale(scale)
      ..translate(-area.left, -area.top)
      ..drawPicture(scene);
    final picture = recorder.endRecording();
    final image = picture.toImageSync((area.width * scale).ceil(), (area.height * scale).ceil());
    picture.dispose();
    if (isClose) scene.dispose();
    return _Snapshot(image, area, scale, zoom, pixelRatio);
  }

  (ui.Picture, Path) object(String id) {
    if (_objectId != id) {
      _object?.dispose();
      _objectId = id;
      _object = _artist.recordObject(id);
      _outline = _artist.outlineOf(id);
    }
    return (_object!, _outline!);
  }

  void dispose() {
    for (final picture in _scenes.values) {
      picture.dispose();
    }
    _object?.dispose();
    _overview?.dispose();
    _sharp?.dispose();
    _artist.dispose();
  }
}

class _Snapshot {
  _Snapshot(this.image, this.area, this.scale, this.zoom, this.pixelRatio);

  final ui.Image image;
  final Rect area;

  /// Точек снимка на метр.
  final double scale;
  final double zoom;
  final double pixelRatio;

  bool covers(Rect view) => area.left <= view.left && area.top <= view.top && area.right >= view.right && area.bottom >= view.bottom;

  void paint(Canvas canvas) => canvas.drawImageRect(
        image,
        Offset.zero & Size(image.width.toDouble(), image.height.toDouble()),
        area.topLeft & Size(image.width / scale, image.height / scale),
        Paint()..filterQuality = FilterQuality.medium,
      );

  void dispose() => image.dispose();
}

/// Территория и подсветка выбранного объекта.
class CampusScenePainter extends CustomPainter {
  CampusScenePainter({
    required this.camera,
    required this.cache,
    required this.highlight,
    required this.isSettled,
    this.pixelRatio = 1,
    this.highlightedId,
  }) : super(repaint: Listenable.merge([camera, highlight, isSettled]));

  final CampusCamera camera;
  final SceneCache cache;
  final Animation<double> highlight;

  /// Камера стоит: можно перерисовать снимок в полную чёткость.
  final ValueListenable<bool> isSettled;
  final double pixelRatio;
  final String? highlightedId;

  @override
  void paint(Canvas canvas, Size size) {
    final offset = camera.translation, zoom = camera.zoom;
    canvas
      ..clipRect(Offset.zero & size)
      ..save()
      ..translate(offset.dx, offset.dy)
      ..scale(zoom);
    if (size.isEmpty) return canvas.restore();
    final view = camera.toScene(Offset.zero) & (size / zoom);
    canvas.drawRect(view, Paint()..color = cache.palette.terrain);
    cache.paintScene(canvas, view, zoom, pixelRatio, isSettled: isSettled.value);

    final id = highlightedId, t = highlight.value;
    if (id != null && t > 0) {
      final palette = cache.palette;
      final (picture, outline) = cache.object(id);
      canvas
        ..drawPaint(Paint()..color = palette.terrain.withValues(alpha: (palette.isDark ? .62 : .55) * t))
        ..drawPath(
          outline,
          Paint()
            ..color = palette.accent.withValues(alpha: .55 * t)
            ..maskFilter = MaskFilter.blur(BlurStyle.normal, 9 / zoom),
        )
        ..drawPicture(picture)
        ..drawPath(
          outline,
          Paint()
            ..color = palette.accent.withValues(alpha: t)
            ..style = PaintingStyle.stroke
            ..strokeJoin = StrokeJoin.round
            ..strokeWidth = 2.5 / zoom,
        );
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(CampusScenePainter old) => old.cache != cache || old.highlightedId != highlightedId || old.pixelRatio != pixelRatio || old.camera != camera;
}

/// Подписи постоянного экранного размера. Раскладка пересчитывается только при смене масштаба.
class CampusLabels {
  CampusLabels({
    required this.scene,
    required this.palette,
    required this.languageCode,
    required this.textStyle,
    required this.textScaler,
    required this.iconOf,
  });

  final CampusScene scene;
  final CampusPalette palette;
  final String languageCode;
  final TextStyle textStyle;
  final TextScaler textScaler;
  final IconData Function(CampusObject) iconOf;

  final Map<(String, bool), (TextPainter, TextPainter)> _texts = {};
  late final Map<String, Offset> anchors = {for (final l in scene.labels) l.id: l.anchor};
  double? _zoom;
  String? _selected;
  List<PlacedLabel> _placed = const [];

  List<PlacedLabel> place(double zoom, String? selectedId) {
    if (_zoom != zoom || _selected != selectedId) {
      _zoom = zoom;
      _selected = selectedId;
      _placed = layoutLabels(
        labels: scene.labels,
        zoom: zoom,
        selectedId: selectedId,
        sizeOf: (id) {
          final (icon, text) = textOf(id, selected: false);
          return Size(icon.width + text.width + 27, text.height + 10);
        },
      );
    }
    return _placed;
  }

  (TextPainter, TextPainter) textOf(String id, {required bool selected}) => _texts[(id, selected)] ??= () {
        final object = scene.map.objectById(id)!;
        final icon = iconOf(object);
        final onAccent = palette.isDark ? AppOnAccent.dark : AppOnAccent.light;
        TextPainter layout(String text, TextStyle style) =>
            TextPainter(text: TextSpan(text: text, style: style), textDirection: TextDirection.ltr, textScaler: textScaler, maxLines: 1)..layout();
        return (
          layout(
            String.fromCharCode(icon.codePoint),
            TextStyle(
              fontFamily: icon.fontFamily,
              package: icon.fontPackage,
              fontSize: 13,
              height: 1,
              color: selected ? onAccent : palette.category(object.category),
            ),
          ),
          layout(object.short.of(languageCode), textStyle.copyWith(color: selected ? onAccent : palette.labelText)),
        );
      }();

  /// Подпись под пальцем; цель расширена до удобного размера.
  String? hitTest(Offset screen, CampusCamera camera, String? selectedId) {
    final local = screen - camera.translation;
    String? best;
    var distance = double.infinity;
    for (final label in place(camera.zoom, selectedId)) {
      if (!label.rect.inflate(8).contains(local)) continue;
      final d = (label.rect.center - local).distance;
      if (d < distance) {
        distance = d;
        best = label.id;
      }
    }
    return best;
  }

  void dispose() {
    for (final (a, b) in _texts.values) {
      a.dispose();
      b.dispose();
    }
  }
}

abstract final class AppOnAccent {
  static const Color light = Color(0xFFFFFFFF);
  static const Color dark = Color(0xFF0E1116);
}

class CampusLabelsPainter extends CustomPainter {
  CampusLabelsPainter({required this.camera, required this.labels, required this.opacity, this.selectedId})
      : super(repaint: Listenable.merge([camera, opacity]));

  final CampusCamera camera;
  final CampusLabels labels;
  final Animation<double> opacity;
  final String? selectedId;

  @override
  void paint(Canvas canvas, Size size) {
    if (opacity.value == 0) return;
    final screen = Offset.zero & size;
    if (opacity.value < 1) canvas.saveLayer(screen, Paint()..color = Color.fromRGBO(0, 0, 0, opacity.value));
    canvas
      ..save()
      ..clipRect(screen)
      ..translate(camera.translation.dx, camera.translation.dy);
    final view = screen.shift(-camera.translation).inflate(20);
    final placed = labels.place(camera.zoom, selectedId).where((l) => view.overlaps(l.rect)).toList();
    bool isFaded(PlacedLabel l) => selectedId != null && l.id != selectedId && labels.scene.map.objectById(l.id)?.parentId != selectedId;
    final faded = placed.where(isFaded);
    if (faded.isNotEmpty) {
      // Один слой на все бледные подписи вместо слоя на каждую
      canvas.saveLayer(view, Paint()..color = const Color.fromRGBO(0, 0, 0, .5));
      for (final label in faded) {
        _paintLabel(canvas, label);
      }
      canvas.restore();
    }
    // Выбранная подпись стоит первой в раскладке, а рисуется последней
    for (final label in placed.reversed) {
      if (!isFaded(label)) _paintLabel(canvas, label);
    }
    canvas.restore();
    if (opacity.value < 1) canvas.restore();
  }

  void _paintLabel(Canvas canvas, PlacedLabel label) {
    final palette = labels.palette;
    final selected = label.id == selectedId;
    final (icon, text) = labels.textOf(label.id, selected: selected);
    final r = label.rect;
    final tip = labels.anchors[label.id]! * camera.zoom;
    final body = RRect.fromRectAndRadius(r, Radius.circular(r.height / 2));
    final fill = Paint()..color = selected ? palette.accent : palette.labelSurface;
    canvas
      ..drawRRect(
        body.shift(const Offset(0, 1.5)),
        Paint()
          ..color = palette.shadow
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3),
      )
      ..drawPath(Path()..addPolygon([Offset(tip.dx - 5, r.bottom - .5), Offset(tip.dx + 5, r.bottom - .5), tip.translate(0, -1)], true), fill)
      ..drawRRect(body, fill);
    icon.paint(canvas, Offset(r.left + 10, r.center.dy - icon.height / 2));
    text.paint(canvas, Offset(r.left + 10 + icon.width + 6, r.center.dy - text.height / 2));
  }

  @override
  bool shouldRepaint(CampusLabelsPainter old) => old.labels != labels || old.selectedId != selectedId || old.camera != camera;
}
