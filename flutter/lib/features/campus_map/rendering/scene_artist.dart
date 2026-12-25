import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

import '../domain/campus_map.dart';
import '../domain/geometry.dart';
import 'building_artist.dart';
import 'campus_palette.dart';
import 'campus_scene.dart';
import 'ground_artist.dart';
import 'tree_artist.dart';

/// Насколько подробно рисовать: общий вид, корпуса, крупный план.
enum SceneDetail {
  overview,
  standard,
  close;

  static SceneDetail forZoom(double zoom) => zoom < .8 ? overview : (zoom < 3.6 ? standard : close);
}

/// Переводит сцену в готовые к повтору [ui.Picture]. Записи земли и зданий хранит у себя, готовую картинку кэширует вызывающий.
class SceneArtist {
  SceneArtist(this.scene, this.palette)
      : _ground = GroundArtist(scene, palette),
        _buildings = BuildingArtist(scene, palette),
        _trees = TreeArtist(palette);

  final CampusScene scene;
  final CampusPalette palette;
  final GroundArtist _ground;
  final BuildingArtist _buildings;
  final TreeArtist _trees;

  /// Куда падает тень от метра высоты, в метрах повёрнутой территории.
  static const Offset _sun = Offset(0.66, -0.26);

  Offset _project(Offset p) => scene.projection.project(p);

  /// Земля одинакова на всех планах, а собирать её дорого: записывается один раз.
  late final ui.Picture _groundPicture = _record(_ground.paint);
  bool _hasGround = false;

  /// Здание попадает в несколько тайлов, а его окна и швы собирать дорого: записывается один раз на план.
  final Map<(ScenePart, SceneDetail), ui.Picture> _parts = {};

  ui.Picture _partPicture(ScenePart part, SceneDetail detail) => _parts[(part, detail)] ??= _record((canvas) => _buildings.paint(canvas, part, detail));

  bool get isWarm => _trees.isBaked;

  /// Дорогая разовая подготовка до первого тайла.
  void warmUp() => _trees.bake();

  /// [within] — область сцены: незачем записывать всю территорию.
  ui.Picture recordScene(SceneDetail detail, {Rect? within}) => _record((canvas) => paintArea(canvas, detail, within));

  void paintArea(Canvas canvas, SceneDetail detail, [Rect? within]) {
    // Запас на тени от построек за краем области
    final area = within?.inflate(20);
    final solids = area == null ? scene.solids : [for (final s in scene.solids) if (area.overlaps(s.bounds)) s];
    _hasGround = true;
    canvas.drawPicture(_groundPicture);
    _shadows(canvas, solids, detail, within);
    final group = <SceneTree>[];
    void flush() {
      _trees.paintGroup(canvas, group);
      group.clear();
    }

    for (final solid in solids) {
      switch (solid) {
        case ScenePart():
          flush();
          canvas.drawPicture(_partPicture(solid, detail));
        case SceneTree():
          // Вблизи спрайт размылся бы, поэтому там крона рисуется контурами
          detail == SceneDetail.close ? _trees.paint(canvas, solid, isDetailed: true, isClose: true) : group.add(solid);
      }
    }
    flush();
    _ground.fadeEdges(canvas);
  }

  /// Один объект поверх затемнённой сцены.
  ui.Picture recordObject(String id) => _record((canvas) {
        final stadium = scene.map.objectById(id)?.stadium;
        if (stadium != null) _ground.stadium(canvas, stadium);
        for (final part in scene.partsOf(id)) {
          canvas.drawPicture(_partPicture(part, SceneDetail.close));
        }
      });

  /// Фасады объекта без крыш.
  ui.Picture recordFacades(String id) => _record((canvas) {
        for (final part in scene.partsOf(id)) {
          _buildings.paint(canvas, part, SceneDetail.close, hasRoof: false);
        }
      });

  /// Силуэт объекта для обводки и свечения.
  Path outlineOf(String id) {
    final stadium = scene.map.objectById(id)?.stadium;
    if (stadium != null) return polygonPath(stadiumOutline(stadium).map(_project));
    return scene.partsOf(id).fold(Path(), (path, part) => Path.combine(PathOperation.union, path, part.silhouette));
  }

  void dispose() {
    _trees.dispose();
    _ground.dispose();
    if (_hasGround) _groundPicture.dispose();
    for (final picture in _parts.values) {
      picture.dispose();
    }
  }

  static ui.Picture _record(void Function(Canvas) draw) {
    final recorder = ui.PictureRecorder();
    draw(Canvas(recorder));
    return recorder.endRecording();
  }

  /// Запас вокруг тайла: самое широкое размытие (7) за ним уже не видно.
  static const double _blurReach = 22;

  /// Тени собраны в общие контуры: перекрытия не темнеют дважды, размытие считается один раз.
  /// Контур обрезается по [tile]: буфер размытия заводится под весь контур, а не под его видимую часть.
  void _shadows(Canvas canvas, List<SceneSolid> solids, SceneDetail detail, Rect? tile) {
    final near = tile?.inflate(_blurReach);
    void add(Path path, Iterable<Offset> points) {
      final polygon = near == null ? points.toList() : clippedTo(near, points.toList());
      if (polygon.length > 2) path.addPolygon(polygon, true);
    }

    final isClose = detail == SceneDetail.close;
    final projection = scene.projection;
    final cast = Path(), contact = Path(), crowns = Path();
    for (final solid in solids) {
      switch (solid) {
        case ScenePart(:final footprint, :final source):
          final offset = _sun * source.height * projection.heightScale;
          final hull = normalized(convexHull([...footprint, for (final p in footprint) p + offset]));
          add(cast, hull.map(projection.projectRotated));
          add(contact, footprint.map(projection.projectRotated));
        case SceneTree():
          // Крона высокого дерева задевает тайл и тогда, когда тень лежит далеко от него
          if (isClose && (near == null || near.contains(solid.base))) TreeArtist.addShadow(crowns, solid);
      }
    }
    Paint soft(double strength, double blur) => Paint()
      ..color = palette.shadow.withValues(alpha: palette.shadow.a * strength)
      ..maskFilter = MaskFilter.blur(BlurStyle.normal, blur);
    if (!isClose) _trees.paintShadows(canvas, solids.whereType<SceneTree>().toList());
    canvas
      ..drawPath(crowns, soft(.6, .7))
      ..drawPath(contact, soft(.85, 2.4))
      ..drawPath(cast, soft(.8, .8));
    if (!palette.isDark) return;
    // Вечером свет атриума ложится на землю вокруг
    final glow = Path();
    for (final part in solids.whereType<ScenePart>()) {
      if (part.source.material == FacadeMaterial.glass || part.source.material == FacadeMaterial.colonnade) {
        add(glow, part.footprint.map(projection.projectRotated));
      }
    }
    canvas.drawPath(
      glow,
      Paint()
        ..color = palette.windowLit.withValues(alpha: .34)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 7),
    );
  }
}
