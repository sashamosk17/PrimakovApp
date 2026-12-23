import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:image/image.dart' as img;

const maxAvatarLength = 200000;

String encodeAvatar(Uint8List bytes) {
  final decoded = img.decodeImage(bytes, frame: 0);
  if (decoded == null) throw const FormatException('Invalid photo');
  final photo = img.bakeOrientation(decoded);
  final size = min(512, min(photo.width, photo.height));
  final square = img.copyResizeCropSquare(photo,
      size: size, interpolation: img.Interpolation.linear);

  // Only copy pixels so EXIF (including GPS) stays on the device.
  final avatar = img.Image(width: size, height: size);
  img.fill(avatar, color: img.ColorRgb8(255, 255, 255));
  img.compositeImage(avatar, square);
  for (final quality in [88, 75, 60, 45, 30]) {
    final jpeg = img.encodeJpg(avatar, quality: quality);
    final url = 'data:image/jpeg;base64,${base64Encode(jpeg)}';
    if (url.length <= maxAvatarLength) return url;
  }
  throw const FormatException('Photo too large');
}
