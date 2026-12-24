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
import '../domain/geometry.dart';
import '../domain/indoor.dart';
import '../domain/routing.dart';
import '../rendering/campus_labels.dart';
import '../rendering/campus_painters.dart';
import '../rendering/campus_palette.dart';
import '../rendering/campus_projection.dart';
import '../rendering/campus_scene.dart';
import '../rendering/floor_labels.dart';
import '../rendering/floor_scene.dart';
import '../rendering/indoor_painters.dart';
import '../rendering/indoor_palette.dart';
import '../rendering/label_layout.dart';
import '../rendering/route_artist.dart';
import '../rendering/scene_cache.dart';
import 'campus_category_style.dart';

/// Корпус, открытый внутри. Плана нет, пока он загружается.
typedef IndoorView = ({IndoorBuilding building, FloorPlan? plan, String? selectedKey});

/// Маршрут и открытый этап. `covered` — помещения, чьи подписи закрыты знаками начала и конца, `goal` — номер на метке конца.
typedef RouteView = ({FoundRoute route, int step, Set<String> covered, String? goal});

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
    this.indoor,
    this.route,
    this.onSelectSpace,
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

  final IndoorView? indoor;
  final RouteView? route;

  /// Помещение под пальцем или null, если нажали мимо.
  final ValueChanged<String?>? onSelectSpace;

  @override
  State<CampusMapView> createState() => CampusMapViewState();
}

class CampusMapViewState extends State<CampusMapView> with TickerProviderStateMixin, WidgetsBindingObserver {
  static const double _focusZoom = 7, _spaceZoom = 13, _routeZoom = 9;

  /// Внутри здания приближают сильнее: иначе на телефоне не прочесть номера.
  static const double _indoorZoomLimit = 28;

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

  // Здание открывается; этаж сменяется этажом; выделяется помещение; строится линия маршрута
  late final AnimationController _inside = AnimationController(vsync: this, duration: const Duration(milliseconds: 520), reverseDuration: const Duration(milliseconds: 320))
    ..addStatusListener((status) {
      if (status == AnimationStatus.dismissed && mounted) setState(_dropFloors);
    });
  late final AnimationController _floorChange = AnimationController(vsync: this, duration: const Duration(milliseconds: 260), value: 1)
    ..addStatusListener((status) {
      if (status != AnimationStatus.completed || _previousFloor == null) return;
      // Прежний этаж ещё указан в отрисовке этого кадра
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || _floorChange.isAnimating) return;
        final old = _previousFloor;
        setState(() => _previousFloor = null);
        old?.dispose();
      });
    });
  late final AnimationController _spaceHighlight = AnimationController(vsync: this, duration: const Duration(milliseconds: 240), value: 1);
  late final AnimationController _routeDrawing = AnimationController(vsync: this, value: 1);
  late final CurvedAnimation _roof = CurvedAnimation(parent: _inside, curve: const Interval(0, .7, curve: Curves.easeInOut));
  late final CurvedAnimation _plan = CurvedAnimation(parent: _inside, curve: const Interval(.3, 1, curve: Curves.easeOut));
  late final CurvedAnimation _planLabels = CurvedAnimation(parent: _inside, curve: const Interval(.7, 1));
  late final CurvedAnimation _routeCurve = CurvedAnimation(parent: _routeDrawing, curve: Curves.easeInOut);

  FloorScene? _floor, _previousFloor;
  FloorLabels? _floorLabels;
  Object? _floorLabelsKey;
  RouteArtist? _route;

  /// Где была камера, когда вошли в здание.
  CameraPose? _beforeInside;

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
    // Территория под планом приглушена: чётче, чем обычно, она не нужна
    if (_isSettled || _flight.isAnimating || ratio > 2 || ratio < .7) _aimedZoom = math.min(pose.zoom, CampusCamera.maxZoomLimit);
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
    _updateIndoor(oldWidget);
    _moveCamera(oldWidget);
  }

  void _updateIndoor(CampusMapView old) {
    final indoor = widget.indoor, before = old.indoor;
    camera.limit = indoor == null ? CampusCamera.maxZoomLimit : _indoorZoomLimit;
    if (indoor == null && before != null) _isCalm ? _inside.value = 0 : _inside.reverse();
    if (indoor?.building.code != before?.building.code) _floorChange.value = 1;
    if (indoor?.selectedKey != null && indoor?.selectedKey != before?.selectedKey) _isCalm ? _spaceHighlight.value = 1 : _spaceHighlight.forward(from: 0);
    final route = widget.route;
    if (route != null && (!identical(route.route, old.route?.route) || route.step != old.route?.step)) {
      final length = polylineLength([for (final p in route.route.steps[route.step].points) Offset(p.x, p.y)]);
      _routeDrawing.duration = Duration(milliseconds: (350 + length * 7).clamp(350, 1100).round());
      _isCalm ? _routeDrawing.value = 1 : _routeDrawing.forward(from: 0);
    }
  }

  /// Камера идёт за самым частным из открытого: этап пути, помещение, корпус внутри, объект.
  void _moveCamera(CampusMapView old) {
    final id = widget.selectedId, indoor = widget.indoor, before = old.indoor;
    final step = widget.route?.step, wasStep = old.route?.step;
    final isSamePlace = id == old.selectedId && indoor?.building.code == before?.building.code;
    final here = _flight.isAnimating ? _to : camera.pose;
    if (id != old.selectedId && id != null) _returnPose ??= here;
    if (indoor != null && before == null) _beforeInside = id == old.selectedId ? here : null;

    if (widget.route != null && (step != wasStep || !identical(widget.route!.route, old.route?.route))) return _follow();
    if (indoor != null) {
      final isNewSpace = indoor.selectedKey != null && (indoor.selectedKey != before?.selectedKey || before?.building.code != indoor.building.code);
      // Место помещения известно только из плана: он мог прийти позже выбора
      final hasArrived = indoor.plan?.space(indoor.selectedKey) != null && before?.plan?.space(indoor.selectedKey) == null;
      final isOpened = _isFollowing && indoor.plan != null && before?.plan == null;
      if (!isSamePlace || isNewSpace || hasArrived || isOpened || before == null) return _follow();
      // Помещение или маршрут закрыли: остаёмся там, где смотрели, а не отлетаем к общему плану
      if ((before.selectedKey != null && indoor.selectedKey == null) || (old.route != null && widget.route == null)) _isFollowing = false;
    } else if (before != null && id != null && id == old.selectedId) {
      final pose = _beforeInside;
      _beforeInside = null;
      _isFollowing = pose == null;
      return pose == null ? _follow() : _flyTo(pose);
    } else if (id != null && id != old.selectedId) {
      return _follow();
    }
    if (_isFollowing && widget.focusPadding != old.focusPadding) return _follow();
    if (id == null && old.selectedId != null && widget.route == null) {
      if (_returnPose case final pose?) _flyTo(pose);
      _returnPose = null;
      _isFollowing = false;
    }
  }

  void _follow() {
    _isFollowing = true;
    if (_scene == null || camera.viewport.isEmpty) return;
    if (_targetPose() case final pose?) _flyTo(pose);
  }

  CameraPose? _targetPose() {
    final scene = _scene!, indoor = widget.indoor, id = widget.selectedId;
    if (widget.route case final route?) {
      final area = boundsOf(route.route.steps[route.step].points.map((p) => scene.projection.project(Offset(p.x, p.y))));
      return _poseOf(area.inflate(6), _routeZoom);
    }
    final space = indoor?.plan?.space(indoor.selectedKey);
    if (space != null) {
      // Кто уже приблизил сильнее, того не отдаляем без нужды
      return _poseOf(boundsOf(space.polygon.map(scene.projection.project)).inflate(8), math.max(_spaceZoom, math.min(camera.zoom, _indoorZoomLimit)));
    }
    // Помещение выбрано, а план его этажа ещё в пути: лишний облёт не нужен
    if (indoor?.selectedKey != null && indoor?.plan != null) return null;
    if (indoor?.plan case final plan?) return _poseOf(_floorArea(plan, scene), _focusZoom);
    return id == null ? null : _focusPose(id);
  }

  CameraPose _poseOf(Rect area, double maxZoom) => camera.poseFor(area, padding: widget.focusPadding + const EdgeInsets.all(20), maxZoom: maxZoom);

  void _dropFloors() {
    _floor?.dispose();
    _previousFloor?.dispose();
    _floor = _previousFloor = null;
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _loader.dispose();
    _labelTicker.dispose();
    _highlightCurve.dispose();
    for (final c in [_roof, _plan, _planLabels, _routeCurve]) {
      c.dispose();
    }
    for (final c in [_inside, _floorChange, _spaceHighlight, _routeDrawing]) {
      c.dispose();
    }
    _dropFloors();
    _floorLabels?.dispose();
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
    // Внутри здания двигают план, а не территорию: место на ней остаётся прежним
    if (widget.indoor == null) _returnPose = null;
    _isFollowing = false;
  }

  /// Показать объект и запомнить, откуда к нему пришли.
  void focusOn(String id) {
    _returnPose ??= _flight.isAnimating ? _to : camera.pose;
    _follow();
  }

  /// Весь этаж, даже если выбрано помещение.
  void showFloor() {
    final scene = _scene, plan = widget.indoor?.plan;
    if (scene == null || plan == null) return;
    _isFollowing = false;
    _flyTo(_poseOf(_floorArea(plan, scene), _focusZoom));
  }

  static Rect _floorArea(FloorPlan plan, CampusScene scene) => boundsOf([for (final ring in plan.outline) ...ring.map(scene.projection.project)]);

  /// Вернуться к открытому: этапу пути, помещению или корпусу.
  void refocus() => _follow();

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
    if (widget.indoor != null) return _onTapInside(details.localPosition);
    final scene = _scene, labels = _labels;
    if (scene == null || labels == null) return;
    final id = (widget.showLabels ? labels.hitTest(details.localPosition) : null) ?? _objectAt(scene, details.localPosition);
    widget.onSelect(id);
  }

  void _onTapInside(Offset screen) {
    final floor = _floor;
    if (floor == null || !identical(floor.plan, widget.indoor!.plan)) return;
    final space = floor.plan.spaceAt(floor.projection.unprojectGround(camera.toScene(screen)));
    if (space == null || !space.type.isSelectable) return widget.onSelectSpace?.call(null);
    // В такое маленькое место пальцем не попасть: сначала приблизить
    if (floor.boundsOfSpace(space.key).shortestSide * camera.zoom < 20) {
      return _flyByHand(camera.zoomedPose(screen, 2.4), const Duration(milliseconds: 320));
    }
    widget.onSelectSpace?.call(space.key);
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

    _prepareFloor(scene, palette, key);
    _configure(size, previous, scene);
  }

  void _prepareFloor(CampusScene scene, CampusPalette palette, Object textKey) {
    final indoor = widget.indoor, plan = indoor?.plan;
    if (indoor != null && plan != null) {
      final old = _floor;
      final isRestyled = old != null && (old.palette != palette || old.projection != scene.projection);
      if (old == null || !identical(old.plan, plan) || isRestyled) {
        _floor = FloorScene(plan, indoor.building, scene.projection, palette);
        _previousFloor?.dispose();
        _previousFloor = null;
        final isNextFloor = old != null && !isRestyled && !_isCalm && old.plan.building == plan.building;
        if (isNextFloor) {
          _previousFloor = old;
          _floorChange.forward(from: 0);
        } else {
          old?.dispose();
          _floorChange.value = 1;
        }
      }
      if (_inside.status == AnimationStatus.dismissed || _inside.status == AnimationStatus.reverse) _isCalm ? _inside.value = 1 : _inside.forward();
    }
    final floor = _floor;
    if (floor != null && _floorLabelsKey != (floor, textKey)) {
      _floorLabelsKey = (floor, textKey);
      _floorLabels?.dispose();
      final loc = AppLocalizations.of(context), labels = _labels!;
      _floorLabels = FloorLabels(
        scene: floor,
        languageCode: labels.languageCode,
        textStyle: labels.textStyle,
        textScaler: labels.textScaler,
        typeName: (type) => loc.translate(type.labelKey),
      );
    }
    final route = widget.route;
    if (route == null) {
      _route = null;
    } else if (_route == null || !identical(_route!.steps, route.route.steps) || _route!.current != route.step || _route!.palette != palette || _route!.projection != scene.projection) {
      _route = RouteArtist(route.route.steps, route.step, scene.projection, palette, goal: route.goal, textStyle: _labels!.textStyle);
    }
  }

  /// Линия видна, только когда под ней нужный этаж.
  bool get _isRouteShown {
    final floor = widget.route?.route.steps[widget.route!.step].floor;
    if (widget.route == null) return false;
    if (floor == null) return widget.indoor == null;
    return _floor?.plan.building == floor.building && _floor?.plan.level == floor.level && widget.indoor != null;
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
    if (_beforeInside case final pose?) _beforeInside = moved(pose);
    final target = (_isFollowing ? _targetPose() : null) ?? moved(isFlying ? _to : pose);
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
                      indoor: _roof,
                      highlightedId: _highlightedId,
                    ),
                  ),
                ),
              ),
              // Этаж не загрузился: прежний план под новым номером обманывал бы
              if (_floor case final floor? when widget.indoor == null || widget.indoor?.plan != null) ...[
                RepaintBoundary(
                  child: CustomPaint(
                    size: size,
                    painter: FloorPainter(
                      camera: camera,
                      entrance: _plan,
                      change: _floorChange,
                      floor: floor,
                      previous: _previousFloor,
                      selectedKey: widget.indoor?.selectedKey,
                      selection: _spaceHighlight,
                    ),
                  ),
                ),
                RepaintBoundary(
                  child: CustomPaint(
                    size: size,
                    painter: FloorLabelsPainter(
                      camera: camera,
                      labels: _floorLabels!,
                      opacity: _planLabels,
                      selectedKey: widget.indoor?.selectedKey,
                      marked: widget.route?.covered ?? const {},
                      onTap: (key) => widget.onSelectSpace?.call(key),
                    ),
                  ),
                ),
              ],
              if (_isRouteShown)
                RepaintBoundary(child: CustomPaint(size: size, painter: RoutePainter(camera: camera, artist: _route!, progress: _routeCurve))),
              if (widget.showLabels && widget.indoor == null)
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
  FloorScene? get floor => _floor;

  @visibleForTesting
  FloorLabels? get floorLabels => _floorLabels;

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
