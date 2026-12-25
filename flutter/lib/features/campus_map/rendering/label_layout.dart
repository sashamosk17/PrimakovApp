import 'dart:math' as math;
import 'dart:ui';

import 'campus_scene.dart';

/// С какого масштаба (dp на метр) корпус распадается на подписанные блоки.
const double blocksZoom = 3;

const double labelStem = 7;

/// Место подписи относительно объекта, от предпочтительного к запасным.
enum LabelSpot {
  above(0),
  onRoof(.16),
  below(.14),
  right(.34),
  left(.36),

  /// На видимой части здания, которое не помещается на экране.
  onVisibleRoof(.6);

  const LabelSpot(this.penalty);
  final double penalty;
}

class PlacedLabel {
  const PlacedLabel(this.id, this.spot, this.tip, this.local, {required this.isCompact});

  final String id;
  final LabelSpot spot;

  /// Точка объекта, на которую указывает подпись, в сцене.
  final Offset tip;

  /// Прямоугольник относительно этой точки на экране.
  final Rect local;

  /// Для названия нет места: показан только значок.
  final bool isCompact;
}

/// Раскладка подписей. Помнит прошлую: подпись остаётся на месте, пока оно годится.
class LabelLayout {
  LabelLayout({required this.scene, required this.sizeOf})
      : _buildings = [
          for (final s in scene.solids)
            if (s is ScenePart && s.objectId != null) (s.objectId!, s.bounds),
          // Стадион — не постройка, но подпись соседа на нём тоже сбивает с толку
          for (final l in scene.labels)
            if (scene.partsOf(l.id).isEmpty) (l.id, l.area),
        ],
        _order = {for (final (i, l) in scene.labels.indexed) l.id: i / 1000};

  final CampusScene scene;
  final Size Function(String id, bool isCompact) sizeOf;
  final List<(String, Rect)> _buildings;
  final Map<String, double> _order;

  /// Новой подписи нужен больший просвет, чем уже стоящей: на границе она не мигает.
  static const double _gapToStay = 1, _gapToAppear = 5, _gapWhileMoving = 10;

  /// Насколько лучше должно быть новое место, чтобы ради него переехать.
  static const double _worthMoving = .3;

  /// До значка сжимаются только жилые и отдельные корпуса: у главных он у всех одинаковый, у блоков ничего не говорит.
  static const int _compactPriority = 3;

  List<PlacedLabel> _placed = const [];
  double _zoom = 1;
  Offset _translation = Offset.zero;
  bool _isNear = false;

  /// Корпуса распались на подписанные блоки.
  bool get isNear => _isNear;

  /// От важных к второстепенным; выбранная — первая.
  List<PlacedLabel> get placed => _placed;

  Rect rectOf(PlacedLabel label) => label.local.shift(label.tip * _zoom + _translation);
  Rect toScreen(Rect area) => Rect.fromPoints(area.topLeft * _zoom + _translation, area.bottomRight * _zoom + _translation);

  /// [free] — где подписи могут стоять, [obstacles] — занятые интерфейсом места, всё в точках экрана.
  void update({
    required double zoom,
    required Offset translation,
    required Rect free,
    List<Rect> obstacles = const [],
    String? selectedId,
    bool isSettled = true,
  }) {
    _zoom = zoom;
    _translation = translation;
    _isNear = zoom >= (_isNear ? blocksZoom * .93 : blocksZoom);
    final previous = {for (final p in _placed) p.id: p};
    final candidates = [
      for (final l in scene.labels)
        if (l.id == selectedId || (l.isBlock ? _isNear : !(_isNear && l.hasBlocks))) l,
    ];
    // В движении стоящие подписи важнее новых; порядок равных фиксирован, иначе раскладка дрожит
    double rank(SceneLabel l) =>
        l.id == selectedId ? -1 : l.priority + (isSettled || previous.containsKey(l.id) ? 0 : 10) + _order[l.id]!;
    candidates.sort((a, b) => rank(a).compareTo(rank(b)));

    final visible = [for (final (id, area) in _buildings) if (toScreen(area) case final r when r.overlaps(free)) (id, r)];
    final result = <PlacedLabel>[];
    final taken = [...obstacles];
    final selectedParts = [if (selectedId != null) for (final (id, area) in visible) if (scene.map.isWithin(id, selectedId)) area];
    for (final label in candidates) {
      // Выбранный объект чужие подписи не закрывают
      final blocked = scene.map.isWithin(label.id, selectedId) ? const <Rect>[] : selectedParts;
      final old = previous[label.id];
      bool fits(PlacedLabel p, double gap) {
        final r = rectOf(p);
        return free.left <= r.left && free.top <= r.top && free.right >= r.right && free.bottom >= r.bottom && !taken.any((t) => t.inflate(gap).overlaps(r)) && !blocked.any(r.overlaps);
      }

      // Подпись не «прилипает» к краю, когда сам объект ушёл с экрана
      if (!free.inflate(40).contains(label.anchor * zoom + translation) && !free.overlaps(toScreen(label.area).deflate(8))) continue;
      final stays = old != null && fits(old, _gapToStay) && !_isMisplaced(old);
      PlacedLabel? choice = stays ? old : null;
      if (!stays || isSettled) {
        final best = _best(label, visible, (p) => fits(p, isSettled ? _gapToAppear : _gapWhileMoving), free, canShrink: label.id != selectedId && label.priority == _compactPriority);
        if (best != null && (!stays || _cost(best, label, visible) + _worthMoving < _cost(old, label, visible))) choice = best;
      }
      if (choice == null) continue;
      result.add(choice);
      taken.add(rectOf(choice));
    }
    _placed = result;
  }

  PlacedLabel? _best(SceneLabel label, List<(String, Rect)> buildings, bool Function(PlacedLabel) fits, Rect free, {required bool canShrink}) {
    for (final isCompact in [false, if (canShrink) true]) {
      PlacedLabel? best;
      var bestCost = double.infinity;
      for (final spot in LabelSpot.values) {
        final option = _option(label, spot, isCompact, free);
        if (option == null || !fits(option) || _isMisplaced(option)) continue;
        final cost = _cost(option, label, buildings);
        if (cost < bestCost) {
          bestCost = cost;
          best = option;
        }
      }
      if (best != null) return best;
    }
    return null;
  }

  /// Подпись на чужой крыше назвала бы не то здание.
  bool _isMisplaced(PlacedLabel p) {
    final r = rectOf(p);
    for (final x in [r.left, r.left + r.width / 4, r.center.dx, r.right - r.width / 4, r.right]) {
      for (final y in [r.top, r.center.dy, r.bottom]) {
        final under = scene.partAt((Offset(x, y) - _translation) / _zoom)?.objectId;
        if (under != null && !scene.map.isWithin(under, p.id)) return true;
      }
    }
    return false;
  }

  PlacedLabel? _option(SceneLabel label, LabelSpot spot, bool isCompact, Rect free) {
    final size = sizeOf(label.id, isCompact), w = size.width, h = size.height;
    final local = switch (spot) {
      LabelSpot.above => Rect.fromLTWH(-w / 2, -h - labelStem, w, h),
      LabelSpot.onRoof || LabelSpot.onVisibleRoof => Rect.fromLTWH(-w / 2, -h / 2, w, h),
      LabelSpot.below => Rect.fromLTWH(-w / 2, labelStem, w, h),
      LabelSpot.right => Rect.fromLTWH(labelStem, -h / 2, w, h),
      LabelSpot.left => Rect.fromLTWH(-w - labelStem, -h / 2, w, h),
    };
    var tip = label.tipOf(spot);
    if (spot == LabelSpot.onVisibleRoof) {
      final visible = toScreen(label.area).intersect(free);
      if (!_isNear || visible.width < w || visible.height < h) return null;
      tip = (visible.center - _translation) / _zoom;
      if (scene.hitTest(tip) != label.id) return null;
    }
    return PlacedLabel(label.id, spot, tip, local, isCompact: isCompact);
  }

  /// Чужое здание под подписью хуже своего, а большое своё почти не страдает.
  double _cost(PlacedLabel p, SceneLabel label, List<(String, Rect)> buildings) {
    // Рядом с чужим зданием подпись тоже двусмысленна, поэтому считается с полями
    final r = rectOf(p).inflate(6);
    var own = 0.0, other = 0.0, ownArea = 1.0;
    for (final (id, area) in buildings) {
      final isOwn = scene.map.isWithin(id, label.id);
      if (isOwn) ownArea += area.width * area.height;
      final w = math.min(r.right, area.right) - math.max(r.left, area.left), h = math.min(r.bottom, area.bottom) - math.max(r.top, area.top);
      if (w <= 0 || h <= 0) continue;
      isOwn ? own += w * h : other += w * h;
    }
    // Вблизи крыша велика и подпись на ней ничего важного не закрывает
    final penalty = _isNear && p.spot == LabelSpot.onRoof ? -.3 : p.spot.penalty;
    return penalty + 1.4 * own / ownArea + 1.5 * other / (r.width * r.height) + (p.isCompact ? 1 : 0);
  }
}
