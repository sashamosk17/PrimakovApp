import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';

/// Картинка для места размером [size] под `BoxFit.cover`: декодируется столько точек, сколько видно на этом экране.
/// Снимок 12 Мп в полном размере занимает 48 МБ, а кружок сюжета — 56 точек.
ImageProvider sizedImage(BuildContext context, ImageProvider image, Size size) {
  final ratio = MediaQuery.devicePixelRatioOf(context);
  return CoverImage(image, width: (size.width * ratio).ceil(), height: (size.height * ratio).ceil());
}

/// Как [ResizeImage], но сохраняет пропорции и целиком покрывает место. `ResizeImagePolicy.fit` вписывает
/// снимок внутрь, и при кадрировании он растягивался бы обратно и мутнел.
@immutable
class CoverImage extends ImageProvider<(Object, int, int)> {
  const CoverImage(this.source, {required this.width, required this.height});

  final ImageProvider source;
  final int width;
  final int height;

  @override
  Future<(Object, int, int)> obtainKey(ImageConfiguration configuration) async => (await source.obtainKey(configuration), width, height);

  ui.TargetImageSize targetSize(int sourceWidth, int sourceHeight) {
    final scale = math.min(1.0, math.max(width / sourceWidth, height / sourceHeight));
    return ui.TargetImageSize(width: (sourceWidth * scale).round(), height: (sourceHeight * scale).round());
  }

  @override
  ImageStreamCompleter loadImage((Object, int, int) key, ImageDecoderCallback decode) {
    final completer = source.loadImage(key.$1, (buffer, {getTargetSize}) => decode(buffer, getTargetSize: targetSize));
    // Неудачу не запоминаем: после восстановления сети картинка загрузится снова.
    // Обычный слушатель здесь нельзя: пока он не снят, кадр не освобождается, даже если картинку уже никто не показывает
    completer.addEphemeralErrorListener((_, __) => scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(key)));
    return completer;
  }

  @override
  bool operator ==(Object other) => other is CoverImage && other.source == source && other.width == width && other.height == height;

  @override
  int get hashCode => Object.hash(source, width, height);
}
