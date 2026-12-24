import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

import '../camera/campus_camera.dart';
import '../domain/campus_map.dart';
import 'campus_palette.dart';
import 'campus_scene.dart';
import 'label_layout.dart';

/// Подпись на экране: появление, уход и переезд на новое место плавные.
class _Shown {
  _Shown(this.label, this.opacity);

  PlacedLabel label;
  double opacity;
  bool isLeaving = false;

  /// Остаток пути от прежнего места.
  Offset slide = Offset.zero;
}

/// Подписи постоянного экранного размера: тексты, раскладка и переходы.
class CampusLabels extends ChangeNotifier {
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

  late final LabelLayout layout = LabelLayout(scene: scene, sizeOf: _sizeOf);
  final Map<(String, bool), (TextPainter, TextPainter)> _texts = {};
  final Map<String, TextPainter?> _numbers = {};
  final Map<String, _Shown> _shown = {};

  static const double _fadeSeconds = .16;

  /// Наименьшая сторона цели нажатия.
  static const double _target = 48;

  /// Пересчитывает раскладку. Возвращает true, если нужны кадры на переход.
  bool update(CampusCamera camera, {required Rect free, required List<Rect> obstacles, String? selectedId, required bool isSettled, required bool isAnimated}) {
    final before = {for (final s in _shown.values) if (!s.isLeaving) s.label.id: (s.label, layout.rectOf(s.label).center)};
    layout.update(
      zoom: camera.zoom,
      translation: camera.translation,
      free: free,
      obstacles: obstacles,
      selectedId: selectedId,
      isSettled: isSettled,
    );
    final placed = {for (final p in layout.placed) p.id: p};
    for (final s in _shown.values) {
      s.isLeaving = !placed.containsKey(s.label.id);
    }
    for (final p in layout.placed) {
      final s = _shown[p.id] ??= _Shown(p, isAnimated ? 0 : 1);
      final old = before[p.id];
      if (isAnimated && old != null && (old.$1.spot != p.spot || old.$1.isCompact != p.isCompact)) {
        s.slide += _centerOf(old.$1, camera) - _centerOf(p, camera);
      }
      s.label = p;
    }
    if (!isAnimated) {
      _shown.removeWhere((_, s) => s.isLeaving);
      for (final s in _shown.values) {
        s
          ..opacity = 1
          ..slide = Offset.zero;
      }
    }
    notifyListeners();
    return isMoving;
  }

  static Offset _centerOf(PlacedLabel p, CampusCamera camera) => p.local.center + p.tip * camera.zoom;

  bool get isMoving => _shown.values.any((s) => s.isLeaving || s.opacity < 1 || s.slide != Offset.zero);

  /// Шаг переходов. Возвращает true, пока они не закончились.
  bool advance(double seconds) {
    for (final s in _shown.values) {
      s.opacity = (s.opacity + (s.isLeaving ? -1 : 1) * seconds / _fadeSeconds).clamp(0, 1);
      s.slide *= math.exp(-seconds / .055);
      if (s.slide.distance < .5) s.slide = Offset.zero;
    }
    _shown.removeWhere((_, s) => s.isLeaving && s.opacity == 0);
    notifyListeners();
    return isMoving;
  }

  Size _sizeOf(String id, bool isCompact) {
    final (icon, text) = _textOf(id, isSelected: false);
    final height = text.height + 10;
    if (isCompact) {
      final number = _numberOf(id);
      final side = math.max(height, icon.height + 12);
      return Size(number == null ? side : side + number.width + 5, side);
    }
    return Size(icon.width + text.width + 27, height);
  }

  /// Номер корпуса для сжатой подписи: одинаковые значки без него не различить.
  TextPainter? _numberOf(String id) => _numbers.putIfAbsent(id, () {
        final number = RegExp(r'\d+$').stringMatch(scene.map.objectById(id)!.short.of(languageCode));
        if (number == null) return null;
        return TextPainter(
          text: TextSpan(text: number, style: textStyle.copyWith(color: palette.labelText)),
          textDirection: TextDirection.ltr,
          textScaler: textScaler,
        )..layout();
      });

  (TextPainter, TextPainter) _textOf(String id, {required bool isSelected}) => _texts[(id, isSelected)] ??= () {
        final object = scene.map.objectById(id)!;
        final icon = iconOf(object);
        final onAccent = palette.onAccent;
        TextPainter painter(String text, TextStyle style) =>
            TextPainter(text: TextSpan(text: text, style: style), textDirection: TextDirection.ltr, textScaler: textScaler, maxLines: 1)..layout();
        return (
          painter(
            String.fromCharCode(icon.codePoint),
            TextStyle(
              fontFamily: icon.fontFamily,
              package: icon.fontPackage,
              fontSize: 13,
              height: 1,
              color: isSelected ? onAccent : palette.category(object.category),
            ),
          ),
          painter(object.short.of(languageCode), textStyle.copyWith(color: isSelected ? onAccent : palette.labelText)),
        );
      }();

  Rect _targetOf(PlacedLabel label) {
    final r = layout.rectOf(label);
    return Rect.fromCenter(center: r.center, width: math.max(_target, r.width), height: math.max(_target, r.height));
  }

  /// Подпись под пальцем; цель расширена до удобного размера, спор решает расстояние до самой подписи.
  String? hitTest(Offset screen) {
    String? best;
    var distance = double.infinity;
    for (final label in layout.placed) {
      if (!_targetOf(label).contains(screen)) continue;
      final r = layout.rectOf(label);
      final dx = math.max(0.0, math.max(r.left - screen.dx, screen.dx - r.right)), dy = math.max(0.0, math.max(r.top - screen.dy, screen.dy - r.bottom));
      if (dx + dy < distance) {
        distance = dx + dy;
        best = label.id;
      }
    }
    return best;
  }

  void paint(Canvas canvas, CampusCamera camera, String? selectedId) {
    bool isFaded(_Shown s) => selectedId != null && !scene.map.isWithin(s.label.id, selectedId);
    // Важные — поверх второстепенных, выбранная последней
    final order = _shown.values.toList()
      ..sort((a, b) => (a.label.id == selectedId ? 1 : 0).compareTo(b.label.id == selectedId ? 1 : 0));
    void paintAll(Iterable<_Shown> labels) {
      for (final s in labels) {
        if (s.opacity == 0) continue;
        final tip = s.label.tip * camera.zoom + camera.translation;
        final rect = s.label.local.shift(tip + s.slide);
        if (s.opacity < 1) canvas.saveLayer(rect.inflate(14), Paint()..color = Color.fromRGBO(0, 0, 0, s.opacity));
        _paintLabel(canvas, s.label, rect, tip, isSelected: s.label.id == selectedId);
        if (s.opacity < 1) canvas.restore();
      }
    }

    // Приглушённые — одним слоем: отдельный на каждую подпись дорог
    if (order.any(isFaded)) {
      canvas.saveLayer(null, Paint()..color = const Color.fromRGBO(0, 0, 0, .7));
      paintAll(order.where(isFaded));
      canvas.restore();
    }
    paintAll(order.where((s) => !isFaded(s)));
  }

  void _paintLabel(Canvas canvas, PlacedLabel label, Rect r, Offset tip, {required bool isSelected}) {
    final (icon, text) = _textOf(label.id, isSelected: isSelected);
    final body = RRect.fromRectAndRadius(r, Radius.circular(r.height / 2));
    final fill = Paint()..color = isSelected ? palette.accent : palette.labelSurface;
    final foot = switch (label.spot) {
      LabelSpot.above => (Offset(r.center.dx - 5, r.bottom - .5), Offset(r.center.dx + 5, r.bottom - .5)),
      LabelSpot.below => (Offset(r.center.dx - 5, r.top + .5), Offset(r.center.dx + 5, r.top + .5)),
      LabelSpot.right => (Offset(r.left + 1, r.center.dy - 4), Offset(r.left + 1, r.center.dy + 4)),
      LabelSpot.left => (Offset(r.right - 1, r.center.dy - 4), Offset(r.right - 1, r.center.dy + 4)),
      LabelSpot.onRoof || LabelSpot.onVisibleRoof => null,
    };
    canvas.drawRRect(
      body.shift(const Offset(0, 1.5)),
      Paint()
        ..color = palette.shadow
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3),
    );
    final stem = foot == null ? null : (Path()..addPolygon([foot.$1, foot.$2, tip], true));
    if (palette.labelEdge case final edge? when !isSelected) {
      // Линия вдвое шире видимой: внутреннюю половину закроет заливка, и контур станет общим
      final line = Paint()
        ..color = edge
        ..style = PaintingStyle.stroke
        ..strokeJoin = StrokeJoin.round
        ..strokeWidth = 2;
      if (stem != null) canvas.drawPath(stem, line);
      canvas.drawRRect(body, line);
    }
    if (stem != null) canvas.drawPath(stem, fill);
    canvas.drawRRect(body, fill);
    if (label.isCompact) {
      final number = _numberOf(label.id);
      final width = icon.width + (number == null ? 0 : number.width + 5);
      icon.paint(canvas, r.center - Offset(width / 2, icon.height / 2));
      number?.paint(canvas, r.center + Offset(width / 2 - number.width, -number.height / 2));
      return;
    }
    icon.paint(canvas, Offset(r.left + 10, r.center.dy - icon.height / 2));
    text.paint(canvas, Offset(r.left + 10 + icon.width + 6, r.center.dy - text.height / 2));
  }

  /// Подписи как кнопки для программ чтения с экрана.
  List<CustomPainterSemantics> semantics(String? selectedId, ValueChanged<String> onTap) => [
        for (final label in layout.placed)
          CustomPainterSemantics(
            key: ValueKey(label.id),
            rect: _targetOf(label),
            properties: SemanticsProperties(
              label: scene.map.objectById(label.id)!.name.of(languageCode),
              textDirection: TextDirection.ltr,
              button: true,
              selected: label.id == selectedId,
              onTap: () => onTap(label.id),
            ),
          ),
      ];

  @override
  void dispose() {
    for (final (a, b) in _texts.values) {
      a.dispose();
      b.dispose();
    }
    for (final number in _numbers.values) {
      number?.dispose();
    }
    super.dispose();
  }
}

class CampusLabelsPainter extends CustomPainter {
  CampusLabelsPainter({required this.camera, required this.labels, required this.opacity, required this.onTap, this.selectedId})
      : super(repaint: Listenable.merge([camera, labels, opacity]));

  final CampusCamera camera;
  final CampusLabels labels;
  final Animation<double> opacity;
  final ValueChanged<String> onTap;
  final String? selectedId;

  @override
  void paint(Canvas canvas, Size size) {
    if (opacity.value == 0) return;
    final screen = Offset.zero & size;
    canvas.clipRect(screen);
    if (opacity.value < 1) canvas.saveLayer(screen, Paint()..color = Color.fromRGBO(0, 0, 0, opacity.value));
    labels.paint(canvas, camera, selectedId);
    if (opacity.value < 1) canvas.restore();
  }

  @override
  SemanticsBuilderCallback get semanticsBuilder => (_) => labels.semantics(selectedId, onTap);

  @override
  bool shouldRebuildSemantics(CampusLabelsPainter oldDelegate) => true;

  @override
  bool shouldRepaint(CampusLabelsPainter oldDelegate) => oldDelegate.labels != labels || oldDelegate.selectedId != selectedId || oldDelegate.camera != camera;
}
