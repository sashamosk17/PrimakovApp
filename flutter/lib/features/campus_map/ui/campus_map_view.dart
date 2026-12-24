import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';

import '../../../config/app_localizations.dart';
import '../camera/campus_camera.dart';
import '../domain/campus_map.dart';
import '../rendering/campus_painters.dart';
import '../rendering/campus_palette.dart';
import '../rendering/campus_projection.dart';
import '../rendering/campus_scene.dart';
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
  });

  final CampusMap map;
  final String? selectedId;

  /// Объект под пальцем или null, если нажали мимо.
  final ValueChanged<String?> onSelect;

  /// Края, занятые интерфейсом: на общем виде и при открытой карточке.
  final EdgeInsets homePadding;
  final EdgeInsets focusPadding;

  @override
  State<CampusMapView> createState() => CampusMapViewState();
}

class CampusMapViewState extends State<CampusMapView> with TickerProviderStateMixin {
  static const double _focusZoom = 7;

  final CampusCamera camera = CampusCamera();
  final ValueNotifier<bool> _isSettled = ValueNotifier(true);
  Timer? _settleTimer;
  late final AnimationController _flight = AnimationController(vsync: this)..addListener(_onFlight);
  late final AnimationController _fling = AnimationController.unbounded(vsync: this)..addListener(_onFling);
  late final AnimationController _entrance = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100));
  late final AnimationController _highlight = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 380),
    reverseDuration: const Duration(milliseconds: 220),
  )..addStatusListener((status) {
      if (status == AnimationStatus.dismissed && mounted) setState(() => _highlightedId = widget.selectedId);
    });
  late final Animation<double> _highlightCurve = CurvedAnimation(parent: _highlight, curve: Curves.easeOut);
  late final Animation<double> _sceneOpacity = CurvedAnimation(parent: _entrance, curve: const Interval(0, .55, curve: Curves.easeOut));
  late final Animation<double> _labelsOpacity = CurvedAnimation(parent: _entrance, curve: const Interval(.55, 1, curve: Curves.easeOut));

  CampusScene? _scene;
  SceneCache? _cache;
  CampusLabels? _labels;
  Object? _labelsKey;
  String? _highlightedId;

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
  }

  void _onCameraMoved() {
    _isSettled.value = false;
    _settleTimer?.cancel();
    _settleTimer = Timer(const Duration(milliseconds: 120), () => _isSettled.value = true);
  }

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
    if (id != null && (id != oldWidget.selectedId || widget.focusPadding != oldWidget.focusPadding)) _focus(id);
  }

  @override
  void dispose() {
    _flight.dispose();
    _fling.dispose();
    _entrance.dispose();
    _highlight.dispose();
    _cache?.dispose();
    _labels?.dispose();
    _settleTimer?.cancel();
    _isSettled.dispose();
    camera.dispose();
    super.dispose();
  }

  // ——— Управление извне ———

  /// Плавно вернуться к общему виду.
  void showAll() => _flyTo(camera.homePose);

  void zoomBy(double factor) => _flyTo(camera.zoomedPose(camera.viewport.center(Offset.zero), factor), const Duration(milliseconds: 260));

  void _focus(String id) {
    final scene = _scene;
    if (scene == null || camera.viewport.isEmpty) return;
    _flyTo(camera.poseFor(scene.boundsOfObject(id), padding: widget.focusPadding + const EdgeInsets.all(28), maxZoom: _focusZoom));
  }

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
    if (details.scale != _gestureScale) {
      camera.zoomAt(details.localFocalPoint, details.scale / _gestureScale);
      _gestureScale = details.scale;
    }
    camera.panBy(details.focalPointDelta);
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
      camera.zoomAt(event.localPosition, math.exp(-event.scrollDelta.dy / 500));
    });
  }

  void _onTapUp(TapUpDetails details) {
    final scene = _scene, labels = _labels;
    if (scene == null || labels == null) return;
    final id = labels.hitTest(details.localPosition, camera, widget.selectedId) ?? _objectAt(scene, details.localPosition);
    widget.onSelect(id);
  }

  /// Издалека блоки ещё не подписаны, поэтому нажатие выбирает корпус целиком.
  /// Если корпус уже открыт, следующее нажатие уточняет блок.
  String? _objectAt(CampusScene scene, Offset screen) {
    final id = scene.hitTest(camera.toScene(screen));
    final parent = id == null ? null : widget.map.objectById(id)?.parentId;
    if (parent == null) return id;
    final current = widget.selectedId;
    final opened = current == parent || (current != null && widget.map.objectById(current)?.parentId == parent);
    return opened || camera.zoom >= blockTapZoom ? id : parent;
  }

  static const double blockTapZoom = 3;

  // ——— Сборка ———

  void _prepare(Size size, CampusPalette palette) {
    final yaw = size.width > size.height * 1.05 ? CampusProjection.landscapeYaw : CampusProjection.portraitYaw;
    var scene = _scene;
    if (scene == null || scene.projection.yaw != yaw) {
      scene = _scene = CampusScene.build(widget.map, CampusProjection(yaw: yaw));
      _cache?.dispose();
      _cache = null;
    }
    if (_cache?.palette != palette) {
      _cache?.dispose();
      _cache = SceneCache(scene, palette);
    }

    final language = AppLocalizations.of(context).locale.languageCode;
    final scaler = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.4);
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

    final isReset = camera.configure(viewport: size, world: scene.bounds, home: scene.home, homePadding: widget.homePadding);
    if (!isReset) return;
    _stop();
    final id = widget.selectedId;
    if (id != null) {
      camera.pose = camera.poseFor(scene.boundsOfObject(id), padding: widget.focusPadding + const EdgeInsets.all(28), maxZoom: _focusZoom);
    }
    if (_entrance.isDismissed) _enter();
  }

  void _enter() {
    if (_isCalm) {
      _entrance.value = 1;
      return;
    }
    // Первый кадр сцены самый дорогой: анимация начинается после него, а не во время
    final home = camera.pose;
    camera.pose = CameraPose(home.center, home.zoom * .88);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _entrance.forward();
      _from = camera.pose;
      _to = home;
      _flight
        ..duration = const Duration(milliseconds: 1000)
        ..forward(from: .35);
    });
  }

  @override
  Widget build(BuildContext context) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    return ColoredBox(
      color: palette.terrain,
      child: LayoutBuilder(builder: (context, constraints) {
        final size = constraints.biggest;
        _prepare(size, palette);
        return Listener(
          onPointerSignal: _onPointerSignal,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            excludeFromSemantics: true,
            trackpadScrollToScaleFactor: const Offset(0, -1 / 300),
            onScaleStart: _onScaleStart,
            onScaleUpdate: _onScaleUpdate,
            onScaleEnd: _onScaleEnd,
            onTapUp: _onTapUp,
            onDoubleTapDown: (details) => _doubleTapAt = details.localPosition,
            onDoubleTap: () => _flyTo(camera.zoomedPose(_doubleTapAt, 2), const Duration(milliseconds: 320)),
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
                      isSettled: _isSettled,
                      pixelRatio: MediaQuery.devicePixelRatioOf(context),
                      highlightedId: _highlightedId,
                    ),
                  ),
                ),
              ),
              RepaintBoundary(
                child: CustomPaint(
                  size: size,
                  painter: CampusLabelsPainter(camera: camera, labels: _labels!, opacity: _labelsOpacity, selectedId: widget.selectedId),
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

  @override
  void debugFillProperties(DiagnosticPropertiesBuilder properties) {
    super.debugFillProperties(properties);
    properties.add(DoubleProperty('zoom', camera.zoom));
  }
}
