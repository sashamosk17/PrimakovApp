import 'dart:collection';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';

import 'campus_palette.dart';
import 'campus_scene.dart';
import 'scene_artist.dart';

typedef _TileKey = ({int level, int x, int y});

/// Готовая растровая сцена для одной темы и одного поворота.
///
/// Рисовать тысячи контуров на каждый кадр дорого, а снимать весь экран разом — это пауза
/// в сотни миллисекунд: в вебе `toImageSync` читает пиксели обратно из видеопамяти.
/// Поэтому сцена разбита на тайлы. [aim] говорит, что нужно показать, [work] готовит по нескольку
/// тайлов за кадр, [paint] рисует готовое; под недостающим остаётся менее чёткий слой.
class SceneCache extends ChangeNotifier {
  SceneCache(CampusScene scene, this.palette) : artist = SceneArtist(scene, palette);

  final CampusPalette palette;
  final SceneArtist artist;

  /// Верхний предел только для плиток: записи зданий и спрайты деревьев ограничены их числом.
  static const int maxBytes = 72 << 20;

  /// Больше точек на экран не нужно: выигрыш в чёткости незаметен, а память растёт квадратично.
  static const double _maxViewPixels = 7e6;

  /// Полоса вокруг экрана, которая готовится заранее, в долях короткой стороны.
  static const double _margin = .15;

  /// Перекрытие соседних тайлов, чтобы сглаживание на стыке брало настоящие точки.
  static const int _gutter = 1;

  /// Сколько плиткам можно на этом экране. На телефоне хватает на два масштаба, и возврат ничего не перерисовывает;
  /// большой экран упирается в [maxBytes], и часть плиток готовится заново.
  int get budget => _budget;
  int _budget = maxBytes;

  final LinkedHashMap<_TileKey, ui.Image> _tiles = LinkedHashMap();
  int _bytes = 0;
  int _rendered = 0;
  double _pixelRatio = 1;
  Rect _view = Rect.zero;
  int _level = 0;
  int? _shown;

  /// Память занята видимым: полосу вокруг экрана в этом положении не готовим.
  bool _isFull = false;

  Rect get _bounds => artist.scene.bounds;

  /// Точек на метр: уровни идут с шагом √2.
  static double _scaleOf(int level) => math.pow(2, level / 2).toDouble();
  int get _side => _pixelRatio >= 2 ? 384 : 256;

  /// Самый грубый слой: вся территория примерно в 1000 точек.
  late final int _base = (2 * math.log(1000 / _bounds.longestSide) / math.ln2).round();

  int get bytes => _bytes;
  int get tileCount => _tiles.length;

  /// Сколько тайлов нарисовано за всё время.
  @visibleForTesting
  int get renderedTiles => _rendered;

  SceneDetail get detail => _detailOf(_level);
  SceneDetail _detailOf(int level) => SceneDetail.forZoom(_scaleOf(level) / _pixelRatio);

  /// Всё, что должно быть на экране, готово в нужной чёткости.
  bool get isSharp => _view.isEmpty || _keys(_level, _view).every(_tiles.containsKey);

  /// Есть хотя бы грубая картинка всей территории.
  bool get hasBase => _keys(_base, _bounds).every(_tiles.containsKey);

  /// Что показать: область сцены, масштаб и плотность экрана. [viewport] — размер экрана, если он не равен области в этом масштабе.
  void aim(Rect view, double zoom, double pixelRatio, {Size? viewport}) {
    if (pixelRatio != _pixelRatio) {
      _clear();
      _pixelRatio = pixelRatio;
    }
    final size = (viewport ?? view.size * zoom) * pixelRatio;
    _budget = math.min(maxBytes, (10 << 20) + (math.min(size.width * size.height, _maxViewPixels) * 4 * 4).round());
    // На экране с тройной плотностью двойной чёткости достаточно, на обычном недобор размыл бы картинку
    final slack = pixelRatio < 1.5 ? 1.05 : math.max(1.15, pixelRatio / 2);
    final limit = math.sqrt(_maxViewPixels / (view.width * view.height));
    final wanted = 2 * math.log(zoom * pixelRatio / slack) / math.ln2, allowed = 2 * math.log(limit) / math.ln2;
    final level = math.max(_base, math.min(wanted.ceil(), allowed.floor()));
    if (level != _level || view != _view) _isFull = false;
    _level = level;
    _view = view;
    // Показанное становится самым свежим и вытесняется последним
    for (final key in _keys(_level, _view)) {
      final image = _tiles.remove(key);
      if (image != null) _tiles[key] = image;
    }
    _promote();
  }

  /// Готовит недостающее, пока не выйдет [budget] или число тайлов. Возвращает true, если работа осталась.
  bool work({Duration budget = const Duration(milliseconds: 10), int maxTiles = 4, bool withMargin = true}) {
    // Спрайты деревьев — отдельный шаг, чтобы не складываться с первым тайлом
    if (!artist.isWarm) {
      artist.warmUp();
      return true;
    }
    final clock = Stopwatch()..start();
    var added = 0;
    _TileKey? next;
    while ((next = _missing(withMargin: withMargin)) != null && added < maxTiles && (added == 0 || clock.elapsed < budget)) {
      _add(next!);
      added++;
    }
    if (added > 0) {
      _promote();
      notifyListeners();
    }
    return next != null;
  }

  void paint(Canvas canvas, Rect view) {
    final top = math.max(_shown ?? _base, _base);
    Rect areaOf(_TileKey key) => _origin(key) & Size.square(_side / _scaleOf(key.level));
    // Перебираются готовые плитки, а не сетка: при отдалении мелких ячеек на экране тысячи
    final visible = [
      for (final MapEntry(:key, :value) in _tiles.entries)
        if (key.level <= top)
          if (areaOf(key) case final area when area.overlaps(view)) (key.level, value, area),
    ]..sort((a, b) => a.$1.compareTo(b.$1));
    final paint = Paint()
      ..filterQuality = FilterQuality.medium
      ..isAntiAlias = false;
    final source = Rect.fromLTWH(_gutter.toDouble(), _gutter.toDouble(), _side.toDouble(), _side.toDouble());
    for (final (_, image, area) in visible) {
      canvas.drawImageRect(image, source, area, paint);
    }
  }

  /// Выбранный объект и его силуэт для подсветки.
  (ui.Picture, Path) object(String id) {
    if (_objectId != id) {
      _object?.dispose();
      _objectId = id;
      _object = artist.recordObject(id);
      _outline = artist.outlineOf(id);
    }
    return (_object!, _outline!);
  }

  /// Здание, которое раскрывается: целиком, без крыш и силуэт.
  BuildingShell shell(String id) {
    if (_shell?.id == id) return _shell!;
    _shell?.dispose();
    return _shell = BuildingShell(id, artist.recordObject(id), artist.recordFacades(id), artist.outlineOf(id));
  }

  BuildingShell? _shell;

  String? _objectId;
  ui.Picture? _object;
  Path? _outline;

  // ——— Сетка ———

  Offset _origin(_TileKey key) {
    final side = _side / _scaleOf(key.level);
    return _bounds.topLeft + Offset(key.x * side, key.y * side);
  }

  /// Тайлы, покрывающие область, от середины к краям.
  List<_TileKey> _keys(int level, Rect area) {
    final side = _side / _scaleOf(level);
    final visible = area.intersect(_bounds);
    if (visible.width <= 0 || visible.height <= 0) return const [];
    final grid = visible.shift(-_bounds.topLeft);
    final keys = [
      for (var y = (grid.top / side).floor(); y * side < grid.bottom; y++)
        for (var x = (grid.left / side).floor(); x * side < grid.right; x++) (level: level, x: x, y: y),
    ];
    final cx = grid.center.dx / side - .5, cy = grid.center.dy / side - .5;
    double distance(_TileKey k) => (k.x - cx) * (k.x - cx) + (k.y - cy) * (k.y - cy);
    return keys..sort((a, b) => distance(a).compareTo(distance(b)));
  }

  Iterable<_TileKey> _wanted({required bool withMargin}) sync* {
    yield* _keys(_base, _bounds);
    if (_view.isEmpty) return;
    yield* _keys(_level, _view);
    if (withMargin && !_isFull) yield* _keys(_level, _view.inflate(_view.shortestSide * _margin));
  }

  _TileKey? _missing({required bool withMargin}) {
    for (final key in _wanted(withMargin: withMargin)) {
      if (!_tiles.containsKey(key)) return key;
    }
    return null;
  }

  /// Новый уровень показывается целиком, когда закрыл экран: иначе на нём видны лоскуты разной подробности.
  void _promote() {
    if (isSharp) _shown = _level;
  }

  // ——— Память ———

  void _add(_TileKey key) {
    final scale = _scaleOf(key.level), full = _side + 2 * _gutter;
    final area = (_origin(key) - const Offset(1, 1) * (_gutter / scale)) & Size.square(full / scale);
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder, Offset.zero & Size.square(full.toDouble()))
      ..scale(scale)
      ..translate(-area.left, -area.top);
    artist.paintArea(canvas, _detailOf(key.level), area);
    final picture = recorder.endRecording();
    _tiles[key] = picture.toImageSync(full, full);
    picture.dispose();
    _bytes += full * full * 4;
    _rendered++;
    _evict();
  }

  /// Вытесняются давно не показанные тайлы; нужные сейчас и грубый слой остаются.
  void _evict() {
    if (_bytes <= budget) return;
    final keep = {..._wanted(withMargin: true), if (_shown != null) ..._keys(_shown!, _view)};
    for (final key in _tiles.keys.where((k) => !keep.contains(k)).toList()) {
      if (_bytes <= budget) return;
      _remove(key);
    }
    // Запас по краям и прежний уровень уступают видимому
    _isFull = true;
    final must = {..._keys(_base, _bounds), ..._keys(_level, _view)};
    for (final key in _tiles.keys.where((k) => !must.contains(k)).toList()) {
      if (_bytes <= budget) return;
      _remove(key);
    }
  }

  void _remove(_TileKey key) {
    final image = _tiles.remove(key)!;
    _bytes -= image.width * image.height * 4;
    image.dispose();
  }

  void _clear() {
    _tiles.keys.toList().forEach(_remove);
    _shown = null;
  }

  /// Системе не хватает памяти: остаётся то, что на экране.
  void trim() {
    final must = {..._keys(_base, _bounds), ..._keys(_level, _view), if (_shown != null) ..._keys(_shown!, _view)};
    _tiles.keys.where((k) => !must.contains(k)).toList().forEach(_remove);
  }

  @override
  void dispose() {
    _clear();
    _object?.dispose();
    _shell?.dispose();
    artist.dispose();
    super.dispose();
  }
}

class BuildingShell {
  BuildingShell(this.id, this.whole, this.facades, this.outline);

  final String id;
  final ui.Picture whole;
  final ui.Picture facades;
  final Path outline;
  late final Rect bounds = outline.getBounds().inflate(4);

  void dispose() {
    whole.dispose();
    facades.dispose();
  }
}
