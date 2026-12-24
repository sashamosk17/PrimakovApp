import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';

/// Положение камеры: какая точка сцены в центре экрана и сколько dp в метре.
@immutable
class CameraPose {
  const CameraPose(this.center, this.zoom);

  final Offset center;
  final double zoom;

  /// Масштаб меняется в логарифме — приближение выглядит равномерным.
  static CameraPose lerp(CameraPose a, CameraPose b, double t) {
    final zoom = a.zoom * math.pow(b.zoom / a.zoom, t);
    // Центр ведём так, чтобы цель не «убегала» с экрана при большом приближении
    final k = (b.zoom - a.zoom).abs() < 1e-6 ? t : (1 / a.zoom - 1 / zoom) / (1 / a.zoom - 1 / b.zoom);
    return CameraPose(Offset.lerp(a.center, b.center, k)!, zoom);
  }
}

/// Камера карты. Не знает, что нарисовано: только пределы, преобразования и текущее положение.
class CampusCamera extends ChangeNotifier {
  Size _viewport = Size.zero;
  Rect _world = Rect.zero;
  Rect _home = Rect.zero;
  EdgeInsets _homePadding = EdgeInsets.zero;
  CameraPose _pose = const CameraPose(Offset.zero, 1);

  static const double maxZoomLimit = 12;

  Size get viewport => _viewport;
  double get zoom => _pose.zoom;

  /// Планам этажей нужен больший предел. Когда он опускается, камера не прыгает: сверх него можно только отдаляться.
  double limit = maxZoomLimit;
  double get maxZoom => math.max(limit, _pose.zoom);
  double get minZoom => _homeFit.zoom * 0.85;

  /// Общий вид с учётом краёв территории.
  CameraPose get homePose => _clamped(_homeFit);
  CameraPose get _homeFit => poseFor(_home, padding: _homePadding, unclamped: true);

  CameraPose get pose => _pose;
  set pose(CameraPose value) {
    _pose = _clamped(value);
    notifyListeners();
  }

  /// Возвращает true, если изменились размеры или отступы и вид сброшен к общему.
  bool configure({required Size viewport, required Rect world, required Rect home, EdgeInsets homePadding = EdgeInsets.zero}) {
    if (viewport == _viewport && world == _world && home == _home && homePadding == _homePadding) return false;
    _viewport = viewport;
    _world = world;
    _home = home;
    _homePadding = homePadding;
    _pose = homePose;
    return true;
  }

  Offset get _middle => _viewport.center(Offset.zero);
  Offset toScreen(Offset scene) => (scene - _pose.center) * _pose.zoom + _middle;
  Offset toScene(Offset screen) => (screen - _middle) / _pose.zoom + _pose.center;

  /// Сдвиг экрана, к которому прибавляется точка сцены, умноженная на масштаб.
  Offset get translation => _middle - _pose.center * _pose.zoom;

  void panBy(Offset screenDelta) => pose = CameraPose(_pose.center - screenDelta / _pose.zoom, _pose.zoom);

  void zoomAt(Offset focal, double factor) => pose = zoomedPose(focal, factor);

  CameraPose zoomedPose(Offset focal, double factor) {
    final next = (_pose.zoom * factor).clamp(minZoom, maxZoom);
    final anchor = toScene(focal);
    return CameraPose(anchor - (focal - _middle) / next, next);
  }

  /// Положение, при котором область сцены вписана в экран за вычетом занятых интерфейсом краёв.
  CameraPose poseFor(Rect area, {EdgeInsets padding = EdgeInsets.zero, double? maxZoom, bool unclamped = false}) {
    final free = padding.deflateRect(Offset.zero & _viewport);
    if (area.isEmpty || free.width <= 0 || free.height <= 0) return _pose;
    var zoom = math.min(math.min(free.width / area.width, free.height / area.height), maxZoom ?? limit);
    if (!unclamped) zoom = zoom.clamp(minZoom, math.max(limit, minZoom));
    return CameraPose(area.center - (free.center - _middle) / zoom, zoom);
  }

  CameraPose _clamped(CameraPose value) {
    final zoom = value.zoom.clamp(minZoom, maxZoom);
    double axis(double v, double lo, double hi, double half) => lo + half > hi - half ? (lo + hi) / 2 : v.clamp(lo + half, hi - half);
    return CameraPose(
      Offset(
        axis(value.center.dx, _world.left, _world.right, _viewport.width / 2 / zoom),
        axis(value.center.dy, _world.top, _world.bottom, _viewport.height / 2 / zoom),
      ),
      zoom,
    );
  }
}
