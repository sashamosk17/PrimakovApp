import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

import '../domain/campus_map.dart';
import '../domain/geometry.dart';
import 'campus_palette.dart';
import 'campus_scene.dart';
import 'ground_artist.dart';
import 'scene_artist.dart';

/// Рисует объёмы зданий: фасады по материалам, крыши и всё, что на них стоит.
class BuildingArtist {
  BuildingArtist(this.scene, this.palette);

  final CampusScene scene;
  final CampusPalette palette;

  /// Без крыши — одни фасады: так здание раскрывается.
  void paint(Canvas canvas, ScenePart part, SceneDetail detail, {bool hasRoof = true}) {
    if (part.source.material == FacadeMaterial.frame) return hasRoof ? _canopy(canvas, part) : null;
    for (final wall in part.walls) {
      _wall(canvas, part.source, wall, detail);
    }
    if (!hasRoof) return;
    _roof(canvas, part, detail);
    for (final item in part.items) {
      _item(canvas, item, detail);
    }
  }

  /// Свет падает слева и чуть спереди.
  Color _lit(Color base, double facing) => facing < 0
      ? Color.lerp(base, palette.wallLight, .05 - facing * .13)!
      : Color.lerp(base, palette.wallShade, facing * .30)!;

  Path _quad(SceneWall wall, double u0, double v0, double u1, double v1) =>
      polygonPath([wall.at(u0, v0), wall.at(u1, v0), wall.at(u1, v1), wall.at(u0, v1)]);

  // ——— Фасады ———

  void _wall(Canvas canvas, BuildingPart part, SceneWall wall, SceneDetail detail) {
    final color = _lit(palette.facades[part.material]!, wall.facing);
    final foot = wall.at(.5, 0);
    canvas.drawPath(
      polygonPath(wall.outline),
      Paint()..shader = ui.Gradient.linear(foot + wall.rise, foot, [color, Color.lerp(color, palette.wallShade, .16)!]),
    );
    if (part.material == FacadeMaterial.house || part.material == FacadeMaterial.seats || wall.length < 2.5) return;

    final windows = _Windows();
    final body = 1 - part.crown;
    switch (part.material) {
      case FacadeMaterial.brick || FacadeMaterial.round:
        _rhythm(windows, part, wall, detail);
      case FacadeMaterial.clinker:
        _socle(canvas, wall);
        _scattered(windows, part, wall, body, detail);
      case FacadeMaterial.arched:
        _socle(canvas, wall);
        _arches(windows, wall, body);
      case FacadeMaterial.colonnade || FacadeMaterial.glass:
        windows.lit.addPath(_quad(wall, .01, .02, .99, .86), Offset.zero);
      case FacadeMaterial.pavilion:
        windows.dark.addPath(_quad(wall, .06, .18, .94, .72), Offset.zero);
      default:
        break;
    }

    final accent = palette.frames[part.accent];
    if (accent != null && detail != SceneDetail.overview) {
      canvas.drawPath(windows.frames, Paint()..color = _lit(accent, wall.facing));
    }
    final glass = Paint()..color = _lit(palette.glass, wall.facing * .5);
    final bright = Paint()..color = palette.isDark ? palette.windowLit : _lit(palette.windowLit, wall.facing * .5);
    canvas
      ..drawPath(windows.dark, glass)
      ..drawPath(windows.lit, bright);

    if (part.crown > 0) _crown(canvas, wall, body, detail);
    if (part.material == FacadeMaterial.colonnade || part.material == FacadeMaterial.glass) _mullions(canvas, part, wall);
    if (detail == SceneDetail.close && part.material != FacadeMaterial.pavilion) _courses(canvas, part, wall, body);
  }

  /// Ровный ритм окон: младшая школа и жилые корпуса. У корпусов с цветными рамами окна крупнее.
  void _rhythm(_Windows windows, BuildingPart part, SceneWall wall, SceneDetail detail) {
    final rows = part.floors, isFramed = part.accent != null;
    if (detail == SceneDetail.overview) {
      for (var row = 0; row < rows; row++) {
        windows.dark.addPath(_quad(wall, .04, (row + .34) / rows * .94, .96, (row + .70) / rows * .94), Offset.zero);
      }
      return;
    }
    final columns = math.max(1, (wall.length / (isFramed ? 3.9 : 3.3)).round());
    for (var row = 0; row < rows; row++) {
      for (var column = 0; column < columns; column++) {
        final h = hash01(column * 7 + row, (wall.length * 10).round() + row * 31);
        final half = (isFramed ? .33 : .24 + .08 * hash01(column, 5)) / columns;
        // Рамы соседних этажей сдвинуты, как на фасадах пансиона
        final u = (column + .5 + (isFramed && row.isOdd ? .10 : 0)) / columns;
        final bottom = (row + .22) / rows * .94, top = (row + .80) / rows * .94;
        if (isFramed) windows.frames.addPath(_quad(wall, u - half * 1.24, bottom - .018, u + half * 1.24, top + .018), Offset.zero);
        (h > .62 ? windows.lit : windows.dark).addPath(_quad(wall, u - half, bottom, u + half, top), Offset.zero);
      }
    }
  }

  /// Старшая школа: окна разной ширины со сбитым ритмом и круглые окна.
  void _scattered(_Windows windows, BuildingPart part, SceneWall wall, double body, SceneDetail detail) {
    final rows = math.max(1, part.floors - 1);
    final columns = math.max(1, (wall.length / 3.8).round());
    for (var row = 0; row < rows; row++) {
      final bottom = .10 + (body - .12) * row / rows, height = (body - .12) / rows;
      for (var column = 0; column < columns; column++) {
        final h = hash01(column * 11 + row * 3, (wall.length * 10).round());
        if (h < .14) continue;
        final u = (column + .5 + .22 * (h - .5)) / columns;
        final target = hash01(column, row + 23) > .62 ? windows.lit : windows.dark;
        if (h > .84 && detail != SceneDetail.overview) {
          final ru = 1.15 / wall.length, rv = height * .30;
          target.addPolygon([
            for (var i = 0; i < 16; i++) wall.at(u + ru * math.cos(i * math.pi / 8), bottom + height * .5 + rv * math.sin(i * math.pi / 8)),
          ], true);
          continue;
        }
        final half = (.13 + .20 * hash01(row + 2, column)) / columns;
        target.addPath(_quad(wall, u - half, bottom + height * .14, u + half, bottom + height * .86), Offset.zero);
      }
    }
  }

  /// Спортивное ядро: параболические арки в кирпиче.
  void _arches(_Windows windows, SceneWall wall, double body) {
    final columns = math.max(1, (wall.length / 6.4).round());
    const steps = 12;
    for (var column = 0; column < columns; column++) {
      final u = (column + .5) / columns, half = .34 / columns, top = body * .84;
      (column % 3 == 1 ? windows.lit : windows.dark).addPolygon([
        for (var i = 0; i <= steps; i++)
          () {
            final x = 2 * i / steps - 1;
            return wall.at(u + half * x, .07 + (top - .07) * (1 - x * x));
          }(),
      ], true);
    }
  }

  void _socle(Canvas canvas, SceneWall wall) =>
      canvas.drawPath(_quad(wall, 0, 0, 1, .06), Paint()..color = _lit(palette.stone, wall.facing));

  /// Верхний этаж целиком из стекла.
  void _crown(Canvas canvas, SceneWall wall, double body, SceneDetail detail) {
    final base = palette.isDark ? Color.lerp(palette.glassLight, palette.windowLit, .45)! : palette.glassLight;
    final low = wall.at(.5, body), high = wall.at(.5, .97);
    canvas.drawPath(
      _quad(wall, .012, body, .988, .96),
      Paint()..shader = ui.Gradient.linear(high, low, [_lit(base, wall.facing), _lit(Color.lerp(base, palette.glass, .35)!, wall.facing)]),
    );
    if (detail == SceneDetail.overview) return;
    final lines = Path();
    final count = math.max(1, (wall.length / 2.2).round());
    for (var i = 0; i <= count; i++) {
      final u = .012 + .976 * i / count;
      lines.addPolygon([wall.at(u, body), wall.at(u, .96)], false);
    }
    canvas.drawPath(lines, strokePaint(_lit(palette.stone, wall.facing).withValues(alpha: .75), .18));
  }

  void _mullions(Canvas canvas, BuildingPart part, SceneWall wall) {
    final isPorch = part.material == FacadeMaterial.colonnade;
    final count = math.max(2, (wall.length / (isPorch ? 2.4 : 3)).round());
    final posts = Path();
    for (var i = 0; i <= count; i++) {
      posts.addPolygon([wall.at(i / count, 0), wall.at(i / count, .88)], false);
    }
    canvas.drawPath(posts, strokePaint(_lit(palette.roof, wall.facing), isPorch ? .38 : .2));
    if (isPorch) canvas.drawPath(_quad(wall, 0, .86, 1, 1), Paint()..color = _lit(palette.roof, wall.facing * .5));
  }

  /// Вблизи: межэтажные линии и намёк на ряды кирпича.
  void _courses(Canvas canvas, BuildingPart part, SceneWall wall, double body) {
    if (part.material == FacadeMaterial.glass || part.material == FacadeMaterial.colonnade) return;
    final floors = Path();
    for (var row = 1; row < part.floors; row++) {
      final v = row / part.floors * .94;
      if (v < body - .03) floors.addPolygon([wall.at(0, v), wall.at(1, v)], false);
    }
    canvas.drawPath(floors, strokePaint(palette.wallShade.withValues(alpha: .16), .16));
  }

  // ——— Крыши ———

  Color _roofTone(FacadeMaterial material, Color color) => switch (material) {
        FacadeMaterial.brick => Color.lerp(color, palette.wallLight, .10)!,
        FacadeMaterial.clinker || FacadeMaterial.arched => Color.lerp(color, palette.glassLight, .10)!,
        FacadeMaterial.pavilion => Color.lerp(color, palette.roofDetail, .7)!,
        _ => color,
      };

  void _roof(Canvas canvas, ScenePart part, SceneDetail detail) {
    final roof = polygonPath(part.roof), source = part.source;
    if (source.material == FacadeMaterial.house) return _house(canvas, part);
    switch (source.roof) {
      case RoofKind.lattice:
        return _lattice(canvas, part, roof);
      case RoofKind.folded:
        return _folded(canvas, part, roof);
      case RoofKind.seats:
        return _seats(canvas, part, roof);
      case RoofKind.flat || RoofKind.panels || RoofKind.canopy:
        break;
    }
    final box = part.bounds;
    canvas
      ..drawPath(
        roof,
        Paint()
          ..shader = ui.Gradient.linear(box.topLeft, box.bottomRight, [
            _roofTone(source.material, palette.roof),
            _roofTone(source.material, palette.roofShade),
          ]),
      )
      ..save()
      ..clipPath(roof)
      // Парапет: тень с внутренней стороны и светлая кромка
      ..drawPath(roof, strokePaint(palette.roofDetail.withValues(alpha: .55), 2.1));
    if (detail != SceneDetail.overview) _seams(canvas, part);
    canvas
      ..restore()
      ..drawPath(roof, strokePaint(palette.roofEdge, .6));
  }

  /// Швы кровли; у залов — частые рёбра панелей.
  void _seams(Canvas canvas, ScenePart part) {
    if (part.roof.length != 4) return;
    final p = part.roof, isPanels = part.source.roof == RoofKind.panels;
    final lines = Path();
    void across(Offset a, Offset b, Offset c, Offset d, double step) {
      final count = ((b - a).distance / step).round();
      for (var i = 1; i < count; i++) {
        lines.addPolygon([Offset.lerp(a, b, i / count)!, Offset.lerp(d, c, i / count)!], false);
      }
    }

    across(p[0], p[1], p[2], p[3], isPanels ? 3 : 11);
    if (!isPanels) across(p[1], p[2], p[3], p[0], 11);
    canvas.drawPath(lines, strokePaint(palette.roofDetail.withValues(alpha: isPanels ? .45 : .28), .2));
  }

  /// Складчатая белая кровля вестибюля.
  void _folded(Canvas canvas, ScenePart part, Path roof) {
    final p = part.roof;
    final lift = scene.projection.projectRotated(Offset.zero, 2);
    final ridge = [Offset.lerp(p[0], p[3], .42)! + lift, Offset.lerp(p[1], p[2], .62)! + lift];
    final faces = [
      ([p[0], p[1], ridge[1]], .04),
      ([p[0], ridge[1], ridge[0]], .16),
      ([ridge[0], ridge[1], p[2]], .34),
      ([ridge[0], p[2], p[3]], .24),
      ([p[1], p[2], ridge[1]], .52),
      ([p[3], p[0], ridge[0]], .10),
    ];
    for (final (face, shade) in faces) {
      canvas.drawPath(polygonPath(face), Paint()..color = Color.lerp(palette.roofEdge, palette.roofDetail, shade)!);
    }
    canvas.drawPath(roof, strokePaint(palette.roofEdge, .45));
  }

  /// Атриум: белая треугольная решётка, в ячейках стекло.
  void _lattice(Canvas canvas, ScenePart part, Path roof) {
    const step = 4.2;
    final row = step * math.sqrt(3) / 2;
    final area = boundsOf(part.source.points), height = part.source.height;
    Offset at(double x, double y) => scene.projection.project(Offset(x, y), height);
    final cool = Path(), warm = Path();
    void cell(double ax, double ay, double bx, double by, double cx, double cy, bool isWarm) {
      final mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3;
      const k = .74;
      (isWarm ? warm : cool).addPolygon([
        at(mx + (ax - mx) * k, my + (ay - my) * k),
        at(mx + (bx - mx) * k, my + (by - my) * k),
        at(mx + (cx - mx) * k, my + (cy - my) * k),
      ], true);
    }

    var i = 0;
    for (var y = area.top; y < area.bottom; y += row, i++) {
      final shift = i.isOdd ? step / 2 : 0.0;
      for (var x = area.left - step + shift; x < area.right; x += step) {
        cell(x, y + row, x + step, y + row, x + step / 2, y, false);
        cell(x + step / 2, y, x + step * 1.5, y, x + step, y + row, true);
      }
    }
    final glow = palette.isDark ? palette.windowLit : palette.glass;
    canvas
      ..save()
      ..clipPath(roof)
      ..drawPath(roof, Paint()..color = palette.isDark ? palette.roofEdge : palette.roofEdge)
      ..drawPath(cool, Paint()..color = Color.lerp(palette.glass, glow, palette.isDark ? .55 : 0)!.withValues(alpha: .80))
      ..drawPath(warm, Paint()..color = Color.lerp(palette.glassLight, glow, palette.isDark ? .75 : .30)!)
      ..restore()
      ..drawPath(roof, strokePaint(palette.roofEdge, .6));
  }

  void _seats(Canvas canvas, ScenePart part, Path roof) {
    final p = part.roof;
    final rows = Path();
    for (var i = 1; i < 7; i++) {
      rows.addPolygon([Offset.lerp(p[0], p[3], i / 7)!, Offset.lerp(p[1], p[2], i / 7)!], false);
    }
    final aisles = Path();
    for (var i = 1; i < 5; i++) {
      aisles.addPolygon([Offset.lerp(p[0], p[1], i / 5)!, Offset.lerp(p[3], p[2], i / 5)!], false);
    }
    canvas
      ..drawPath(roof, Paint()..color = palette.roof)
      ..drawPath(rows, strokePaint(palette.roofDetail, .28))
      ..drawPath(aisles, strokePaint(palette.stone, .6, cap: StrokeCap.butt));
  }

  /// Навес трибуны: лёгкая плоскость на стойках.
  void _canopy(Canvas canvas, ScenePart part) {
    final posts = Path();
    for (final wall in part.walls) {
      final count = math.max(1, (wall.length / 6.5).round());
      for (var i = 0; i <= count; i++) {
        posts.addPolygon([wall.at(i / count, 0), wall.at(i / count, 1)], false);
      }
    }
    final p = part.roof, roof = polygonPath(p), ribs = Path();
    for (var i = 1; i < 16; i++) {
      ribs.addPolygon([Offset.lerp(p[0], p[1], i / 16)!, Offset.lerp(p[3], p[2], i / 16)!], false);
    }
    canvas
      ..drawPath(posts, strokePaint(palette.stone, .35))
      ..drawPath(roof, Paint()..color = palette.glassLight.withValues(alpha: .82))
      ..drawPath(ribs, strokePaint(palette.roofEdge.withValues(alpha: .8), .22))
      ..drawPath(roof, strokePaint(palette.roofEdge, .4));
  }

  /// Соседние дома: спокойные двускатные крыши без деталей, чтобы не спорить с кампусом.
  void _house(Canvas canvas, ScenePart part) {
    final p = part.roof;
    final tone = Color.lerp(palette.roofDetail, palette.facades[FacadeMaterial.brick], .10 + .22 * hash01(p.first.dx.round(), p.first.dy.round()))!;
    canvas.drawPath(polygonPath(p), Paint()..color = tone);
    if (p.length != 4) return;
    final long = (p[1] - p[0]).distance > (p[2] - p[1]).distance ? p : [p[1], p[2], p[3], p[0]];
    final lift = scene.projection.projectRotated(Offset.zero, 1.8);
    final a = Offset.lerp(long[0], long[3], .5)! + lift, b = Offset.lerp(long[1], long[2], .5)! + lift;
    canvas
      ..drawPath(polygonPath([long[0], long[1], b, a]), Paint()..color = Color.lerp(tone, palette.roof, .22)!)
      ..drawPath(polygonPath([a, b, long[2], long[3]]), Paint()..color = Color.lerp(tone, palette.wallShade, .08)!);
  }

  void _item(Canvas canvas, SceneItem item, SceneDetail detail) {
    final isSmall = item.kind == RoofItemKind.unit || item.kind == RoofItemKind.disc;
    if (isSmall && detail == SceneDetail.overview) return;
    final lid = polygonPath(item.lid);
    final rise = item.lid.first - item.base.first;
    final cast = Offset(-rise.dy * .75, rise.dy * .22);
    canvas
      ..drawPath(
        polygonPath(convexHull([...item.base, for (final p in item.base) p + cast])),
        Paint()..color = palette.shadow.withValues(alpha: palette.isDark ? .30 : .20),
      )
      ..drawPath(polygonPath(convexHull([...item.base, ...item.lid])), Paint()..color = Color.lerp(palette.roofDetail, palette.wallShade, .10)!);
    final glass = Color.lerp(palette.glassLight, palette.windowLit, palette.isDark ? .6 : 0)!;
    switch (item.kind) {
      case RoofItemKind.unit || RoofItemKind.disc:
        canvas.drawPath(lid, Paint()..color = palette.equipment);
      case RoofItemKind.hall:
        canvas
          ..drawPath(lid, Paint()..color = Color.lerp(palette.roof, palette.roofEdge, .5)!)
          ..drawPath(lid, strokePaint(palette.roofEdge, .4));
      case RoofItemKind.glass:
        canvas
          ..drawPath(lid, Paint()..color = glass)
          ..drawPath(lid, strokePaint(palette.roofEdge, .3));
      case RoofItemKind.lantern:
        _pyramid(canvas, item, glass);
      case RoofItemKind.dome:
        _dome(canvas, item, glass);
    }
  }

  /// Стеклянная пирамида над атриумом жилого корпуса.
  void _pyramid(Canvas canvas, SceneItem item, Color glass) {
    final tip = centroid(item.lid), b = item.base;
    canvas.drawPath(polygonPath(convexHull([...b, tip])), Paint()..color = glass);
    for (var i = 0; i < b.length; i++) {
      final a = b[i], c = b[(i + 1) % b.length];
      final side = (((a + c) / 2 - tip).dx / 6).clamp(-1.0, 1.0);
      canvas.drawPath(polygonPath([a, c, tip]), Paint()..color = _lit(glass, side));
    }
    final edges = Path()..addPolygon(b, true);
    for (final p in b) {
      edges.addPolygon([p, tip], false);
    }
    canvas.drawPath(edges, strokePaint(palette.roofEdge, .3));
  }

  void _dome(Canvas canvas, SceneItem item, Color glass) {
    final box = boundsOf(item.base), rise = item.lid.first - item.base.first;
    final top = box.center + rise;
    final outline = Path()..addOval(Rect.fromLTRB(box.left, box.top + rise.dy, box.right, box.bottom));
    canvas.drawPath(
      outline,
      Paint()
        ..shader = ui.Gradient.radial(box.center + Offset(-box.width * .2, rise.dy), box.width * .75, [
          Color.lerp(glass, palette.roofEdge, .45)!,
          Color.lerp(glass, palette.glass, .35)!,
        ]),
    );
    final ribs = Path();
    for (var i = 0; i < item.base.length; i += 2) {
      final p = item.base[i];
      final bend = Offset.lerp(p, top, .5)! + rise * .3;
      ribs
        ..moveTo(p.dx, p.dy)
        ..quadraticBezierTo(bend.dx, bend.dy, top.dx, top.dy);
    }
    canvas
      ..drawPath(ribs, strokePaint(palette.roofEdge.withValues(alpha: .7), .2))
      ..drawPath(outline, strokePaint(palette.roofEdge, .35));
  }
}

class _Windows {
  final Path frames = Path(), dark = Path(), lit = Path();
}
