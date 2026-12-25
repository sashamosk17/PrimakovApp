import 'dart:convert';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;

const maxAvatarLength = 200000;

/// Квадратное фото профиля в JPEG. Снимок разбирает и поворачивает движок Flutter, а из пакета `image` нужен
/// только кодировщик: его декодеры всех форматов занимали бы в приложении около мегабайта.
Future<String> encodeAvatar(Uint8List bytes) async {
  final (pixels, size) = await _square(bytes);
  return compute(_encode, (pixels, size));
}

Future<(Uint8List, int)> _square(Uint8List bytes) async {
  final ui.Image photo;
  try {
    final codec = await ui.instantiateImageCodec(bytes);
    photo = (await codec.getNextFrame()).image;
    codec.dispose();
  } on Exception {
    throw const FormatException('Invalid photo');
  }
  final side = min(photo.width, photo.height), size = min(512, side);
  // Копируются только точки: EXIF (в том числе GPS) остаётся на устройстве. Прозрачное становится белым
  final recorder = ui.PictureRecorder();
  final target = ui.Rect.fromLTWH(0, 0, size.toDouble(), size.toDouble());
  ui.Canvas(recorder)
    ..drawColor(const ui.Color(0xFFFFFFFF), ui.BlendMode.src)
    ..drawImageRect(
      photo,
      ui.Rect.fromLTWH((photo.width - side) / 2, (photo.height - side) / 2, side.toDouble(), side.toDouble()),
      target,
      ui.Paint()..filterQuality = ui.FilterQuality.medium,
    );
  final picture = recorder.endRecording();
  final square = await picture.toImage(size, size);
  final data = await square.toByteData();
  picture.dispose();
  photo.dispose();
  square.dispose();
  if (data == null) throw const FormatException('Invalid photo');
  return (data.buffer.asUint8List(), size);
}

String _encode((Uint8List, int) photo) {
  final (pixels, size) = photo;
  final avatar = img.Image.fromBytes(width: size, height: size, bytes: pixels.buffer, numChannels: 4);
  for (final quality in const [88, 75, 60, 45, 30]) {
    final jpeg = img.JpegEncoder(quality: quality).encode(avatar);
    final url = 'data:image/jpeg;base64,${base64Encode(jpeg)}';
    if (url.length <= maxAvatarLength) return url;
  }
  throw const FormatException('Photo too large');
}
