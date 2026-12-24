import 'dart:ui';

/// Размытый рисунок, приготовленный один раз в низком разрешении.
///
/// `MaskFilter.blur` по контуру на всю территорию заводит буферы под весь контур в масштабе тайла,
/// и так на каждый тайл: на планшете это давало больше гигабайта видеопамяти.
/// Мелких деталей в размытом нет, поэтому увеличенная картинка неотличима от настоящего размытия.
class SoftPatch {
  SoftPatch._(this._image, this._area);

  /// [area] — область сцены вместе с размытыми краями, [draw] рисует в координатах сцены.
  factory SoftPatch.bake(Rect area, void Function(Canvas canvas) draw) {
    final width = (area.width * _density).ceil(), height = (area.height * _density).ceil();
    final recorder = PictureRecorder();
    draw(Canvas(recorder)
      ..scale(_density)
      ..translate(-area.left, -area.top));
    final picture = recorder.endRecording();
    final image = picture.toImageSync(width, height);
    picture.dispose();
    return SoftPatch._(image, area.topLeft & Size(width / _density, height / _density));
  }

  /// Точек на метр: при размытии в 3–5 метров больше не видно.
  static const double _density = .5;

  final Image _image;
  final Rect _area;

  void paint(Canvas canvas) => canvas.drawImageRect(
        _image,
        Offset.zero & Size(_image.width.toDouble(), _image.height.toDouble()),
        _area,
        Paint()..filterQuality = FilterQuality.low,
      );

  void dispose() => _image.dispose();
}
