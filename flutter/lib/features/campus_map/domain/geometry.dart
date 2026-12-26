import 'dart:math' as math;
import 'dart:ui';

/// Чистые функции над многоугольниками. Координаты любые: метры территории или сцена.

double cross(Offset a, Offset b) => a.dx * b.dy - a.dy * b.dx;
double dot(Offset a, Offset b) => a.dx * b.dx + a.dy * b.dy;

double signedArea(List<Offset> polygon) {
  var sum = 0.0;
  for (var i = 0; i < polygon.length; i++) {
    sum += cross(polygon[i], polygon[(i + 1) % polygon.length]);
  }
  return sum / 2;
}

/// Тот же контур с положительной площадью: тогда внешняя нормаль ребра (dx, dy) — это (dy, -dx).
List<Offset> normalized(List<Offset> polygon) => signedArea(polygon) < 0 ? polygon.reversed.toList() : polygon;

Offset centroid(List<Offset> polygon) {
  final area = signedArea(polygon);
  if (area.abs() < 1e-9) return polygon.first;
  var sum = Offset.zero;
  for (var i = 0; i < polygon.length; i++) {
    final a = polygon[i], b = polygon[(i + 1) % polygon.length];
    sum += (a + b) * cross(a, b);
  }
  return sum / (6 * area);
}

/// Точка внутри контура, удобная для метки: центр масс, а у вогнутого — середина самого широкого среза.
Offset polygonCenter(List<Offset> polygon) {
  final c = centroid(polygon);
  if (containsPoint(polygon, c)) return c;
  final xs = <double>[];
  for (var i = 0; i < polygon.length; i++) {
    final a = polygon[i], b = polygon[(i + 1) % polygon.length];
    if ((a.dy > c.dy) != (b.dy > c.dy)) xs.add(a.dx + (c.dy - a.dy) / (b.dy - a.dy) * (b.dx - a.dx));
  }
  xs.sort();
  var best = c, width = 0.0;
  for (var i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > width) {
      width = xs[i + 1] - xs[i];
      best = Offset((xs[i] + xs[i + 1]) / 2, c.dy);
    }
  }
  return best;
}

/// Самое просторное место фигуры с вырезами: точка на сетке, дальше всех от стен. Для подписи точнее не нужно.
Offset roomiestPoint(List<Offset> polygon, List<List<Offset>> holes) {
  const cells = 24;
  final rings = [polygon, ...holes], box = boundsOf(polygon);
  double clearance(Offset p) {
    var least = double.infinity;
    for (final ring in rings) {
      for (var i = 0; i < ring.length; i++) {
        final a = ring[i], d = ring[(i + 1) % ring.length] - a;
        final t = d.distanceSquared == 0 ? 0.0 : (((p - a).dx * d.dx + (p - a).dy * d.dy) / d.distanceSquared).clamp(0.0, 1.0);
        least = math.min(least, (p - a - d * t).distance);
      }
    }
    return least;
  }

  var best = polygonCenter(polygon), room = -1.0;
  for (var i = 1; i < cells; i++) {
    for (var j = 1; j < cells; j++) {
      final p = Offset(box.left + box.width * i / cells, box.top + box.height * j / cells);
      if (!containsPoint(polygon, p) || holes.any((h) => containsPoint(h, p))) continue;
      final space = clearance(p);
      if (space > room) (best, room) = (p, space);
    }
  }
  return best;
}

bool containsPoint(List<Offset> polygon, Offset p) {
  var inside = false;
  for (var i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    final a = polygon[i], b = polygon[j];
    if ((a.dy > p.dy) != (b.dy > p.dy) && p.dx < (b.dx - a.dx) * (p.dy - a.dy) / (b.dy - a.dy) + a.dx) {
      inside = !inside;
    }
  }
  return inside;
}

List<Offset> convexHull(List<Offset> points) {
  final sorted = [...points]..sort((a, b) => a.dx != b.dx ? a.dx.compareTo(b.dx) : a.dy.compareTo(b.dy));
  List<Offset> half(Iterable<Offset> source) {
    final hull = <Offset>[];
    for (final p in source) {
      while (hull.length >= 2 && cross(hull.last - hull[hull.length - 2], p - hull.last) <= 0) {
        hull.removeLast();
      }
      hull.add(p);
    }
    return hull..removeLast();
  }

  return [...half(sorted), ...half(sorted.reversed)];
}

Rect boundsOf(Iterable<Offset> points) {
  var l = double.infinity, t = double.infinity, r = -double.infinity, b = -double.infinity;
  for (final p in points) {
    l = math.min(l, p.dx);
    t = math.min(t, p.dy);
    r = math.max(r, p.dx);
    b = math.max(b, p.dy);
  }
  return Rect.fromLTRB(l, t, r, b);
}

/// Сглаживание Катмулла — Рома: по нескольким точкам получается плавная дорожка или край газона.
List<Offset> smooth(List<Offset> points, {bool closed = false, int steps = 6}) {
  if (points.length < 3) return points;
  final n = points.length;
  Offset at(int i) => closed ? points[(i + n) % n] : points[i.clamp(0, n - 1)];
  final result = <Offset>[];
  for (var i = 0; i < (closed ? n : n - 1); i++) {
    final p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (var s = 0; s < steps; s++) {
      final t = s / steps, t2 = t * t, t3 = t2 * t;
      result.add((p1 * 2 + (p2 - p0) * t + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * t2 + (p1 * 3 - p0 - p2 * 3 + p3) * t3) * 0.5);
    }
  }
  if (!closed) result.add(points.last);
  return result;
}

double polylineLength(List<Offset> line) {
  var sum = 0.0;
  for (var i = 0; i + 1 < line.length; i++) {
    sum += (line[i + 1] - line[i]).distance;
  }
  return sum;
}

/// Точки, делящие линию на [parts] равных отрезков, и направление линии в каждой.
List<(Offset, Offset)> alongPolyline(List<Offset> line, int parts) {
  final step = polylineLength(line) / parts;
  final result = <(Offset, Offset)>[];
  var i = 0;
  var passed = 0.0;
  for (var k = 0; k <= parts; k++) {
    while (i + 2 < line.length && passed + (line[i + 1] - line[i]).distance < k * step) {
      passed += (line[i + 1] - line[i]).distance;
      i++;
    }
    final direction = (line[i + 1] - line[i]) / (line[i + 1] - line[i]).distance;
    result.add((line[i] + direction * (k * step - passed), direction));
  }
  return result;
}

/// Лента постоянной ширины вдоль линии.
List<Offset> ribbon(List<Offset> line, double width) {
  final left = <Offset>[], right = <Offset>[];
  for (var i = 0; i < line.length; i++) {
    final d = line[math.min(i + 1, line.length - 1)] - line[math.max(i - 1, 0)];
    final n = Offset(-d.dy, d.dx) / d.distance * (width / 2);
    left.add(line[i] + n);
    right.add(line[i] - n);
  }
  return [...left, ...right.reversed];
}

/// Повторяемое «случайное» число 0..1: одинаковый рисунок на всех платформах.
double hash01(int a, int b) {
  final v = math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - v.floorToDouble();
}

/// Часть многоугольника внутри [area]. У невыпуклого контура по краю области могут остаться соединяющие линии.
List<Offset> clippedTo(Rect area, List<Offset> polygon) {
  List<Offset> cut(List<Offset> points, double Function(Offset) depth) {
    final result = <Offset>[];
    for (var i = 0; i < points.length; i++) {
      final a = points[i], b = points[(i + 1) % points.length], from = depth(a), to = depth(b);
      if (from >= 0) result.add(a);
      if ((from >= 0) != (to >= 0)) result.add(Offset.lerp(a, b, from / (from - to))!);
    }
    return result;
  }

  return [
    (Offset p) => p.dx - area.left,
    (Offset p) => area.right - p.dx,
    (Offset p) => p.dy - area.top,
    (Offset p) => area.bottom - p.dy,
  ].fold(polygon, cut);
}
