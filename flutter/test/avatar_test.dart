import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:primakov_app/widgets/profile_avatar.dart';
import 'package:primakov_app/widgets/avatar_sheet.dart';
import 'package:primakov_app/services/avatar_encoder.dart';

void main() {
  testWidgets(
      'cancel keeps photo, preview waits for save and delete sends empty string',
      (tester) async {
    final saved = <String>[];
    String? picked;
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
            body: AvatarSheet(
      current: encodeAvatar(img.encodePng(img.Image(width: 4, height: 4))),
      pick: () async => picked,
      save: (url) async {
        saved.add(url);
      },
    ))));
    await tester.tap(find.byIcon(Icons.photo_library_outlined));
    await tester.pumpAndSettle();
    expect(saved, isEmpty);
    picked = encodeAvatar(img.encodePng(img.Image(width: 8, height: 8)));
    await tester.tap(find.byIcon(Icons.photo_library_outlined));
    await tester.pumpAndSettle();
    expect(saved, isEmpty);
    expect(tester.widget<ProfileAvatar>(find.byType(ProfileAvatar)).avatarUrl,
        picked);
    await tester.tap(find.byIcon(Icons.check));
    await tester.pumpAndSettle();
    expect(saved, [picked]);
    await tester.tap(find.byIcon(Icons.delete_outline));
    await tester.pumpAndSettle();
    expect(saved, [picked, '']);
  });

  testWidgets('a failed upload keeps preview and allows retry', (tester) async {
    final photo = encodeAvatar(img.encodePng(img.Image(width: 8, height: 8)));
    var attempts = 0;
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
            body: AvatarSheet(
      current: null,
      pick: () async => photo,
      save: (url) async {
        if (++attempts == 1) throw Exception('offline');
      },
    ))));
    await tester.tap(find.byIcon(Icons.photo_library_outlined));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.check));
    await tester.pumpAndSettle();
    expect(find.textContaining('Не удалось обновить фото'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.check));
    await tester.pumpAndSettle();
    expect(attempts, 2);
  });

  test('strips camera metadata', () {
    final image = img.Image(width: 16, height: 16);
    image.exif.imageIfd.model = 'test-camera';
    final source = img.encodeJpg(image);
    expect(img.decodeJpg(source)!.exif.imageIfd.model, isNotNull);
    final result = UriData.parse(encodeAvatar(source)).contentAsBytes();
    expect(img.decodeJpg(result)!.exif.imageIfd.model, isNull);
  });

  test('large noisy photo fits the full API limit and remains decodable', () {
    final random = Random(42);
    final photo = img.Image(width: 720, height: 720);
    for (final pixel in photo) {
      pixel.setRgb(
          random.nextInt(256), random.nextInt(256), random.nextInt(256));
    }
    final result = encodeAvatar(img.encodePng(photo));
    expect(result.length, lessThanOrEqualTo(200000));
    expect(result, startsWith('data:image/jpeg;base64,'));
    expect(img.decodeJpg(UriData.parse(result).contentAsBytes()), isNotNull);
  });

  test('rejects invalid photo bytes', () {
    expect(() => encodeAvatar(Uint8List(20)), throwsFormatException);
  });

  testWidgets(
      'renders local image bytes and falls back without network requests',
      (tester) async {
    final png = img.encodePng(img.Image(width: 10, height: 10));
    Future<void> show(String? value) => tester.pumpWidget(MaterialApp(
          home: ProfileAvatar(avatarUrl: value, fallback: const Text('AB')),
        ));
    await show('data:image/png;base64,${base64Encode(png)}');
    final resized =
        tester.widget<Image>(find.byType(Image)).image as ResizeImage;
    final provider = resized.imageProvider as MemoryImage;
    expect(provider.bytes, png);
    for (final bad in [
      null,
      '',
      'https://example.com/a.png',
      'data:image/png;base64,!!!'
    ]) {
      await show(bad);
      expect(find.text('AB'), findsOneWidget);
      expect(find.byType(Image), findsNothing);
    }
  });
}
