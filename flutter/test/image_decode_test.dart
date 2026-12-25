import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/widgets/sized_image.dart';

const _photo = AssetImage('assets/images/primakov_stories.jpeg'); // 1280×854

void main() {
  testWidgets('размер берётся с учётом плотности экрана', (tester) async {
    late CoverImage image;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(Builder(builder: (context) {
      image = sizedImage(context, _photo, const Size(56, 40)) as CoverImage;
      return const SizedBox();
    }));
    expect((image.width, image.height), (168, 120));
  });

  test('снимок покрывает место, сохраняет пропорции и не увеличивается', () {
    const image = CoverImage(_photo, width: 112, height: 112);
    final wide = image.targetSize(1280, 854), tall = image.targetSize(3000, 4000), small = image.targetSize(64, 48);
    expect((wide.width, wide.height), (168, 112));
    expect((tall.width, tall.height), (112, 149));
    expect((small.width, small.height), (64, 48));
  });

  testWidgets('в памяти лежит уменьшенная картинка', (tester) async {
    final info = await tester.runAsync(() async {
      final done = Completer<ImageInfo>();
      const CoverImage(_photo, width: 112, height: 112)
          .resolve(ImageConfiguration.empty)
          .addListener(ImageStreamListener((i, _) => done.complete(i), onError: done.completeError));
      return done.future;
    });
    expect((info!.image.width, info.image.height), (168, 112));
  });
}
