import 'dart:math' as math;
import 'dart:ui';

import '../domain/campus_map.dart';
import '../domain/geometry.dart';
import 'campus_palette.dart';
import 'campus_scene.dart';

/// Рисует растительность. Кроны собраны из неровных пятен: силуэт, освещённая масса, при приближении — отдельные ветви.
class TreeArtist {
  TreeArtist(this.palette);

  final CampusPalette palette;

  static const int _variants = 9;
  static final List<List<Offset>> _blobs = [for (var i = 0; i < _variants; i++) _blob(i)];

  /// Неровный замкнутый контур радиусом около единицы.
  static List<Offset> _blob(int seed) {
    // Чередование выступов и впадин читается как листва, а не как камень
    final count = 12 + seed % 3 * 2;
    return smooth([
      for (var i = 0; i < count; i++)
        Offset.fromDirection(
          2 * math.pi * (i + .5 * hash01(seed, i)) / count,
          (i.isEven ? .98 : .84) + .16 * (hash01(i + 17, seed * 5 + 3) - .5) + .10 * math.sin(i * 2 * math.pi / count * 2 + seed),
        ),
    ], closed: true, steps: 3);
  }

  static void _add(Path path, int variant, Offset center, double width, double height) => path.addPolygon(
        [for (final p in _blobs[variant % _variants]) Offset(center.dx + p.dx * width, center.dy + p.dy * height)],
        true,
      );

  /// Мягкая тень на земле: повторяет неровность кроны, а не круг.
  static void addShadow(Path path, SceneTree tree) =>
      _add(path, tree.seed, tree.base + Offset(tree.radius * .55, -tree.radius * .12), tree.radius * 1.15, tree.radius * .62);

  void paint(Canvas canvas, SceneTree tree, {required bool isDetailed, required bool isClose}) {
    final colors = palette.crowns[tree.kind]!;
    final h = hash01(tree.seed, 31);
    final color = colors[tree.seed * 7 % colors.length];
    final tone = Color.lerp(color, h > .5 ? palette.crownLight : palette.crownShade, (h - .5).abs() * .22)!;
    final shade = Color.lerp(tone, palette.crownShade, .26)!;
    final light = Color.lerp(tone, palette.crownLight, palette.isDark ? .10 : .20)!;
    final r = tree.radius, s = tree.seed;

    if (tree.kind == TreeKind.conifer) return _conifer(canvas, tree, shade, tone, light, isDetailed: isDetailed);

    final isShrub = tree.kind == TreeKind.shrub;
    // Березы выше и уже, кусты прижаты к земле
    final width = r * (tree.kind == TreeKind.birch ? .82 : 1), height = r * (isShrub ? .72 : (tree.kind == TreeKind.birch ? 1.12 : .94));
    final center = tree.base.translate(0, isShrub ? -height * .7 : -height * 1.12);
    if (isClose && !isShrub) {
      canvas.drawLine(
        tree.base,
        center,
        Paint()
          ..color = Color.lerp(palette.stone, palette.crownShade, tree.kind == TreeKind.birch ? .1 : .6)!
          ..strokeWidth = r * .12,
      );
    }
    final body = Path(), mass = Path();
    _add(body, s, center, width, height);
    _add(mass, s + 3, center.translate(-width * .12, -height * .15), width * .80, height * .76);
    canvas
      ..drawPath(body, Paint()..color = shade)
      ..drawPath(mass, Paint()..color = tone);
    if (!isDetailed) return;
    final leaves = Path();
    final clumps = isClose ? 8 : 3;
    for (var i = 0; i < clumps; i++) {
      final a = math.pi * (.75 + 1.05 * (i + hash01(s, i)) / clumps), d = .28 + .34 * hash01(i, s + 5);
      final size = (isClose ? .19 : .27) + .10 * hash01(s + 2, i);
      _add(leaves, s + i, center + Offset(math.cos(a) * width * d, math.sin(a) * height * d), width * size, height * size * .8);
    }
    canvas.drawPath(leaves, Paint()..color = light.withValues(alpha: .62));
    if (!isClose) return;
    final gaps = Path();
    for (var i = 0; i < 4; i++) {
      final a = math.pi * (-.15 + .8 * (i + hash01(s, i + 9)) / 4);
      _add(gaps, s + i + 2, center + Offset(math.cos(a) * width * .5, math.sin(a) * height * .45), width * .14, height * .09);
    }
    canvas.drawPath(gaps, Paint()..color = palette.crownShade.withValues(alpha: .22));
  }

  // ——— Спрайты: на общем и среднем плане тысячи крон рисуются несколькими вызовами ———

  static const double _unit = 36;
  // Ячейка вмещает и крону, и тень, уходящую вправо
  static const Size _cell = Size(141, 135);
  static const Offset _root = Offset(54, 106.5);
  static const int _columns = SceneTree.shapes;
  static final Paint _atlasPaint = Paint()..filterQuality = FilterQuality.medium;

  /// Строка на каждый вид и последняя — тени.
  late final Image _atlas = _bakeAtlas();
  bool _isBaked = false;
  bool get isBaked => _isBaked;
  void bake() => _atlas;

  Image _bakeAtlas() {
    final recorder = PictureRecorder();
    final canvas = Canvas(recorder);
    for (var row = 0; row <= TreeKind.values.length; row++) {
      for (var shape = 0; shape < _columns; shape++) {
        final isShadow = row == TreeKind.values.length;
        final tree = SceneTree(
          base: Offset(shape * _cell.width, row * _cell.height) + _root,
          radius: _unit,
          kind: isShadow ? TreeKind.broadleaf : TreeKind.values[row],
          seed: shape,
          footprint: const [],
          bounds: Rect.zero,
        );
        if (isShadow) {
          final path = Path();
          addShadow(path, tree);
          canvas.drawPath(
            path,
            Paint()
              ..color = palette.shadow.withValues(alpha: palette.shadow.a * .6)
              ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5.25),
          );
        } else {
          paint(canvas, tree, isDetailed: true, isClose: true);
        }
      }
    }
    final picture = recorder.endRecording();
    final image = picture.toImageSync((_cell.width * _columns).ceil(), (_cell.height * (TreeKind.values.length + 1)).ceil());
    picture.dispose();
    _isBaked = true;
    return image;
  }

  void _drawAtlas(Canvas canvas, List<SceneTree> trees, int Function(SceneTree) rowOf) {
    if (trees.isEmpty) return;
    canvas.drawAtlas(
      _atlas,
      [
        for (final t in trees)
          RSTransform.fromComponents(
            rotation: 0,
            scale: t.radius / _unit,
            anchorX: _root.dx,
            anchorY: _root.dy,
            translateX: t.base.dx,
            translateY: t.base.dy,
          ),
      ],
      [for (final t in trees) Offset(t.seed * _cell.width, rowOf(t) * _cell.height) & _cell],
      null,
      null,
      null,
      _atlasPaint,
    );
  }

  /// Подряд идущие деревья — порядок внутри группы сохраняется.
  void paintGroup(Canvas canvas, List<SceneTree> trees) => _drawAtlas(canvas, trees, (t) => t.kind.index);

  void paintShadows(Canvas canvas, List<SceneTree> trees) => _drawAtlas(canvas, trees, (_) => TreeKind.values.length);

  void dispose() {
    if (_isBaked) _atlas.dispose();
  }

  /// Хвойное: один узкий силуэт с неровным краем ветвей, а не ярусы и не треугольник.
  void _conifer(Canvas canvas, SceneTree tree, Color shade, Color tone, Color light, {required bool isDetailed}) {
    final r = tree.radius, s = tree.seed;
    final tall = r * (2.0 + .7 * hash01(s, 3)), lean = r * .16 * (hash01(s, 9) - .5);
    const steps = 11;
    // Полуширина кроны на высоте t: сужается и к земле, и к скруглённой вершине, ветви торчат по-разному
    double half(double t, int i, int side) {
      final profile = t < .24 ? .66 + 1.4 * t : math.pow((1 - t) / .76, .74);
      return r * .62 * profile * (.70 + .46 * hash01(s + i * 3, side + i)) + r * .06;
    }

    Offset at(double x, double t) => tree.base + Offset(x + lean * t, -r * .12 - tall * t);
    List<Offset> outline(double left, double right) => smooth([
          for (var i = 0; i < steps; i++) at(-half(i / steps, i, 1) * left, i / steps),
          at(0, 1),
          for (var i = steps - 1; i >= 0; i--) at(half(i / steps, i, 2) * right, i / steps),
          at(0, -.09),
        ], closed: true, steps: 2);

    canvas
      ..drawPath(Path()..addPolygon(outline(1, 1), true), Paint()..color = shade)
      ..drawPath(Path()..addPolygon(outline(.86, .22), true), Paint()..color = Color.lerp(shade, tone, .75)!);
    if (!isDetailed) return;
    final boughs = Path();
    for (var i = 1; i < 7; i++) {
      final t = i / 8 + .05 * hash01(s, i);
      final w = half(t, i, 1);
      final x = -w * (.75 * hash01(i, s + 1) - .1);
      _add(boughs, s + i, at(x, t), w * .30, r * .09);
    }
    canvas.drawPath(boughs, Paint()..color = light.withValues(alpha: .40));
  }
}
