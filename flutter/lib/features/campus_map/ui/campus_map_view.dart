import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/semantics.dart';

import '../../../config/app_localizations.dart';
import '../camera/campus_camera.dart';
import '../domain/campus_map.dart';
import '../rendering/campus_labels.dart';
import '../rendering/campus_painters.dart';
import '../rendering/campus_palette.dart';
import '../rendering/campus_projection.dart';
import '../rendering/campus_scene.dart';
import '../rendering/label_layout.dart';
import '../rendering/scene_cache.dart';
import 'campus_category_style.dart';

/// Интерактивная карта: жесты, полёты камеры и отрисовка. О карточках и поиске не знает.
class CampusMapView extends StatefulWidget {
  const CampusMapView({
    super.key,
    required this.map,
    required this.selectedId,
    required this.onSelect,
    this.homePadding = EdgeInsets.zero,
    this.focusPadding = EdgeInsets.zero,
    this.obstacles = const [],
    this.showLabels = true,
  });

  final CampusMap map;
  final String? selectedId;

  /// Объект под пальцем или null, если нажали мимо.
  final ValueChanged<String?> onSelect;

  /// Края, занятые интерфейсом: на общем виде и при открытой карточке.
  final EdgeInsets homePadding;
  final EdgeInsets focusPadding;

  /// Плавающие элементы: подписи под них не заходят.
  final List<Rect> obstacles;
  final bool showLabels;

  @override
  State<CampusMapView> createState() => CampusMapViewState();
}

class CampusMapViewState extends State<CampusMapView> with TickerProviderStateMixin, WidgetsBindingObserver {
  static const double _focusZoom = 7;

  final CampusCamera camera = CampusCamera();
  bool _isSettled = true;

  /// Масштаб, под который сейчас готовится картинка: во время щипка он не гонится за пальцами.
  double _aimedZoom = 1;
  late final Ticker _loader = createTicker(_onLoad);
  late final Ticker _labelTicker = createTicker(_onLabelTick);
  Duration _labelTime = Duration.zero;
  Timer? _settleTimer;
  late final AnimationController _flight = AnimationController(vsync: this)..addListener(_onFlight);
  late final AnimationController _fling = AnimationController.unbounded(vsync: this)..addListener(_onFling);
  late final AnimationController _entrance = AnimationController(vsync: this, duration: const Duration(milliseconds: 600));
  late final AnimationController _highlight = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 380),
    reverseDuration: const Duration(milliseconds: 220),
  )..addStatusListener((status) {
      if (status == AnimationStatus.dismissed && mounted) setState(() => _highlightedId = widget.selectedId);
    });
  late final CurvedAnimation _highlightCurve = CurvedAnimation(parent: _highlight, curve: Curves.easeOut);
  late final CurvedAnimation _sceneOpacity = CurvedAnimation(parent: _entrance, curve: const Interval(0, .55, curve: Curves.easeOut));
  late final CurvedAnimation _labelsOpacity = CurvedAnimation(parent: _entrance, curve: const Interval(.55, 1, curve: Curves.easeOut));

  CampusScene? _scene;
  SceneCache? _cache;
  CampusLabels? _labels;
  Object? _labelsKey;
  String? _highlightedId;

  /// Куда вернуться, когда выбор снимут. null — карту двигали рукой, возвращать некуда.
  CameraPose? _returnPose;

  /// Камера держит выбранный объект в кадре; false — карту с тех пор двигали рукой.
  bool _isFollowing = false;

  CameraPose _from = const CameraPose(Offset.zero, 1);
  CameraPose _to = const CameraPose(Offset.zero, 1);
  Offset _flingDirection = Offset.zero;
  double _flingTravelled = 0;
  double _gestureScale = 1;
  Offset _doubleTapAt = Offset.zero;

  @override
  void initState() {
    super.initState();
    camera.addListener(_onCameraMoved);
    WidgetsBinding.instance.addObserver(this);
  }

  void _onCameraMoved() {
    _isSettled = false;
    _settleTimer?.cancel();
    _settleTimer = Timer(const Duration(milliseconds: 120), () {
      _isSettled = true;
      _aim();
      _updateLabels();
      // Программам чтения с экрана нужны новые места подписей
      if (SemanticsBinding.instance.semanticsEnabled) setState(() {});
    });
    _aim();
    _updateLabels();
  }

  void _updateLabels() {
    final labels = _labels;
    if (labels == null || !widget.showLabels || camera.viewport.isEmpty) return;
    final needsFrames = labels.update(
      camera,
      free: (MediaQuery.viewPaddingOf(context) + const EdgeInsets.all(4)).deflateRect(Offset.zero & camera.viewport),
      obstacles: widget.obstacles,
      selectedId: widget.selectedId,
      isSettled: _isSettled,
      isAnimated: !_isCalm,
    );
    if (needsFrames && !_labelTicker.isActive) {
      _labelTime = Duration.zero;
      _labelTicker.start();
    }
  }

  void _onLabelTick(Duration elapsed) {
    final seconds = (elapsed - _labelTime).inMicroseconds / 1e6;
    _labelTime = elapsed;
    if (!_labels!.advance(seconds)) _labelTicker.stop();
  }

  /// Говорит кэшу, что понадобится на экране. Во время полёта — точка назначения.
  void _aim() {
    final cache = _cache;
    if (cache == null || camera.viewport.isEmpty) return;
    final pose = _flight.isAnimating ? _to : camera.pose;
    final ratio = pose.zoom / _aimedZoom;
    if (_isSettled || _flight.isAnimating || ratio > 2 || ratio < .7) _aimedZoom = pose.zoom;
    final view = Rect.fromCenter(center: pose.center, width: camera.viewport.width / pose.zoom, height: camera.viewport.height / pose.zoom);
    cache.aim(view, _aimedZoom, MediaQuery.devicePixelRatioOf(context));
    _startLoading();
  }

  /// Пока экран выезжает, карта не рисуется: анимация перехода не должна спотыкаться.
  void _startLoading() {
    final opening = ModalRoute.of(context)?.animation;
    if (opening != null && opening.status == AnimationStatus.forward) {
      if (_isWaiting) return;
      _isWaiting = true;
      void onStatus(AnimationStatus status) {
        if (status == AnimationStatus.forward) return;
        opening.removeStatusListener(onStatus);
        _isWaiting = false;
        if (mounted) _startLoading();
      }

      opening.addStatusListener(onStatus);
      return;
    }
    if (!_loader.isActive) _loader.start();
  }

  bool _isWaiting = false;

  void _onLoad(Duration _) {
    final cache = _cache!;
    final hasMore = _isSettled ? cache.work() : cache.work(maxTiles: 1, withMargin: false);
    if (cache.hasBase && _entrance.isDismissed) _isCalm ? _entrance.value = 1 : _entrance.forward();
    if (!hasMore) _loader.stop();
  }

  @override
  void didHaveMemoryPressure() => _cache?.trim();

  bool get _isCalm => MediaQuery.disableAnimationsOf(context);

  @override
  void didUpdateWidget(CampusMapView oldWidget) {
    super.didUpdateWidget(oldWidget);
    final id = widget.selectedId;
    if (!identical(oldWidget.map, widget.map)) _scene = null;
    if (id != oldWidget.selectedId) {
      if (id == null) {
        _isCalm ? _highlight.value = 0 : _highlight.reverse();
      } else {
        _highlightedId = id;
        _isCalm ? _highlight.value = 1 : _highlight.forward(from: 0);
      }
    }
    if (id != null && id != oldWidget.selectedId) {
      focusOn(id);
    } else if (id != null && _isFollowing && widget.focusPadding != oldWidget.focusPadding) {
      _flyToObject(id);
    }
    if (id == null && oldWidget.selectedId != null) {
      if (_returnPose case final pose?) _flyTo(pose);
      _returnPose = null;
      _isFollowing = false;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _loader.dispose();
    _labelTicker.dispose();
    _highlightCurve.dispose();
    _sceneOpacity.dispose();
    _labelsOpacity.dispose();
    _flight.dispose();
    _fling.dispose();
    _entrance.dispose();
    _highlight.dispose();
    _cache?.dispose();
    _labels?.dispose();
    _settleTimer?.cancel();
    camera.dispose();
    super.dispose();
  }

  // ——— Управление извне ———

  /// Плавно вернуться к общему виду.
  void showAll() {
    _takeOver();
    _flyTo(camera.homePose);
  }

  void zoomBy(double factor) => _flyByHand(camera.zoomedPose(camera.viewport.center(Offset.zero), factor), const Duration(milliseconds: 260));

  void _flyByHand(CameraPose target, Duration duration) {
    _takeOver();
    _flyTo(target, duration);
  }

  /// Картой управляет человек. Если объект уже выбран, следующий выбор запомнит новое положение.
  void _takeOver() {
    _returnPose = null;
    _isFollowing = false;
  }

  /// Показать объект и запомнить, откуда к нему пришли.
  void focusOn(String id) {
    _returnPose ??= _flight.isAnimating ? _to : camera.pose;
    _isFollowing = true;
    _flyToObject(id);
  }

  void _flyToObject(String id) {
    if (_scene != null && !camera.viewport.isEmpty) _flyTo(_focusPose(id));
  }

  /// Объект целиком в свободной части экрана.
  CameraPose _focusPose(String id) =>
      camera.poseFor(_scene!.boundsOfObject(id), padding: widget.focusPadding + const EdgeInsets.all(28), maxZoom: _focusZoom);

  void _flyTo(CameraPose target, [Duration? duration]) {
    _stop();
    _from = camera.pose;
    _to = target;
    if (_isCalm) {
      camera.pose = target;
      return;
    }
    final steps = (math.log(target.zoom / _from.zoom)).abs() + (target.center - _from.center).distance * _from.zoom / 900;
    _flight
      ..duration = duration ?? Duration(milliseconds: (420 + 260 * steps).clamp(420, 950).round())
      ..forward(from: 0);
  }

  void _onFlight() => camera.pose = CameraPose.lerp(_from, _to, Curves.easeInOutCubic.transform(_flight.value));

  void _onFling() {
    camera.panBy(_flingDirection * (_fling.value - _flingTravelled));
    _flingTravelled = _fling.value;
  }

  void _stop() {
    _flight.stop();
    _fling.stop();
  }

  // ——— Жесты ———

  void _onScaleStart(ScaleStartDetails details) {
    _stop();
    _gestureScale = 1;
  }

  void _onScaleUpdate(ScaleUpdateDetails details) {
    _takeOver();
    // Одно присваивание: каждое изменение камеры пересчитывает подписи
    final zoomed = camera.zoomedPose(details.localFocalPoint, details.scale / _gestureScale);
    _gestureScale = details.scale;
    camera.pose = CameraPose(zoomed.center - details.focalPointDelta / zoomed.zoom, zoomed.zoom);
  }

  void _onScaleEnd(ScaleEndDetails details) {
    final velocity = details.velocity.pixelsPerSecond;
    if (velocity.distance < 80 || _isCalm) return;
    _flingDirection = velocity / velocity.distance;
    _flingTravelled = 0;
    _fling.animateWith(FrictionSimulation(.02, 0, math.min(velocity.distance, 4000)));
  }

  void _onPointerSignal(PointerSignalEvent event) {
    if (event is! PointerScrollEvent) return;
    GestureBinding.instance.pointerSignalResolver.register(event, (_) {
      _stop();
      _takeOver();
      camera.zoomAt(event.localPosition, math.exp(-event.scrollDelta.dy / 500));
    });
  }

  void _onTapUp(TapUpDetails details) {
    final scene = _scene, labels = _labels;
    if (scene == null || labels == null) return;
    final id = (widget.showLabels ? labels.hitTest(details.localPosition) : null) ?? _objectAt(scene, details.localPosition);
    widget.onSelect(id);
  }

  /// Издалека блоки ещё не подписаны, поэтому нажатие выбирает корпус целиком.
  /// Если корпус уже открыт, следующее нажатие уточняет блок.
  String? _objectAt(CampusScene scene, Offset screen) {
    final id = scene.hitTest(camera.toScene(screen));
    final parent = id == null ? null : widget.map.objectById(id)?.parentId;
    if (parent == null) return id;
    // Блок выбирается тогда же, когда подписан
    final isNear = widget.showLabels ? _labels!.layout.isNear : camera.zoom >= blocksZoom;
    return isNear || widget.map.isWithin(widget.selectedId, parent) ? id : parent;
  }

  // ——— Сборка ———

  /// Порядок важен: [_configure] меняет положение камеры, а её слушатели сразу обращаются к [_cache] и [_labels].
  void _prepare(Size size, CampusPalette palette) {
    final yaw = size.width > size.height * 1.05 ? CampusProjection.landscapeYaw : CampusProjection.portraitYaw;
    final previous = _scene;
    var scene = previous;
    if (scene == null || scene.projection.yaw != yaw) {
      scene = _scene = CampusScene.build(widget.map, CampusProjection(yaw: yaw));
      _cache?.dispose();
      _cache = null;
    }
    if (_cache?.palette != palette) {
      // Новая картина проявляется, а не выскакивает по кускам
      if (previous != null) _entrance.value = 0;
      _cache?.dispose();
      _cache = SceneCache(scene, palette);
    }

    final language = AppLocalizations.of(context).locale.languageCode;
    final scaler = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.6);
    final fontSize = size.shortestSide < 600 ? 11.0 : 12.0;
    final key = (scene, palette, language, scaler, fontSize);
    if (_labelsKey != key) {
      _labelsKey = key;
      _labels?.dispose();
      _labels = CampusLabels(
        scene: scene,
        palette: palette,
        languageCode: language,
        textStyle: TextStyle(fontFamily: 'Inter', fontSize: fontSize, height: 1.25, fontWeight: FontWeight.w600),
        textScaler: scaler,
        iconOf: (object) => object.category.icon,
      );
    }

    _configure(size, previous, scene);
  }

  /// Новый размер, поворот или отступы: место на карте сохраняется, общий вид остаётся общим.
  /// Прежнее положение читается заранее: `camera.configure` сбрасывает его к общему виду.
  void _configure(Size size, CampusScene? previous, CampusScene scene) {
    final isFirst = camera.viewport.isEmpty;
    final oldHome = isFirst ? null : camera.homePose;
    final pose = camera.pose, isFlying = _flight.isAnimating;
    final isSameFrame = previous == scene && camera.viewport == size;
    if (!camera.configure(viewport: size, world: scene.bounds, home: scene.home, homePadding: widget.homePadding)) return;
    if (previous == null || oldHome == null) return _stop();
    CameraPose moved(CameraPose pose) {
      if ((pose.zoom / oldHome.zoom - 1).abs() < .01 && (pose.center - oldHome.center).distance * pose.zoom < 4) return camera.homePose;
      final center = previous == scene ? pose.center : scene.projection.project(previous.projection.unprojectGround(pose.center));
      return CameraPose(center, pose.zoom);
    }

    if (_returnPose case final pose?) _returnPose = moved(pose);
    final id = widget.selectedId;
    final target = id != null && _isFollowing ? _focusPose(id) : moved(isFlying ? _to : pose);
    if (isSameFrame && isFlying) {
      // Изменились только отступы: полёт продолжается к уточнённой цели
      _to = target;
      camera.pose = pose;
      return;
    }
    _stop();
    camera.pose = target;
  }

  @override
  Widget build(BuildContext context) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    return ColoredBox(
      color: palette.terrain,
      child: LayoutBuilder(builder: (context, constraints) {
        final size = constraints.biggest;
        _prepare(size, palette);
        _aim();
        _updateLabels();
        return Listener(
          onPointerSignal: _onPointerSignal,
          // Касание останавливает инерцию сразу, не дожидаясь распознавания жеста
          onPointerDown: (_) => _fling.stop(),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            excludeFromSemantics: true,
            trackpadScrollToScaleFactor: const Offset(0, -1 / 300),
            onScaleStart: _onScaleStart,
            onScaleUpdate: _onScaleUpdate,
            onScaleEnd: _onScaleEnd,
            onTapUp: _onTapUp,
            onDoubleTapDown: (details) => _doubleTapAt = details.localPosition,
            onDoubleTap: () => _flyByHand(camera.zoomedPose(_doubleTapAt, 2), const Duration(milliseconds: 320)),
            child: Stack(fit: StackFit.expand, children: [
              FadeTransition(
                opacity: _sceneOpacity,
                child: RepaintBoundary(
                  child: CustomPaint(
                    size: size,
                    painter: CampusScenePainter(
                      camera: camera,
                      cache: _cache!,
                      highlight: _highlightCurve,
                      highlightedId: _highlightedId,
                    ),
                  ),
                ),
              ),
              if (widget.showLabels)
                RepaintBoundary(
                  child: CustomPaint(
                    size: size,
                    painter: CampusLabelsPainter(
                      camera: camera,
                      labels: _labels!,
                      opacity: _labelsOpacity,
                      selectedId: widget.selectedId,
                      onTap: widget.onSelect,
                    ),
                  ),
                ),
            ]),
          ),
        );
      }),
    );
  }

  @visibleForTesting
  CampusScene get scene => _scene!;

  @visibleForTesting
  List<String> get labelIds => widget.showLabels ? [for (final p in _labels!.layout.placed) p.id] : const [];

  @visibleForTesting
  List<Rect> get labelRects => [for (final p in _labels!.layout.placed) _labels!.layout.rectOf(p)];

  @override
  void debugFillProperties(DiagnosticPropertiesBuilder properties) {
    super.debugFillProperties(properties);
    properties.add(DoubleProperty('zoom', camera.zoom));
  }
}
