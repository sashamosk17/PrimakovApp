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

  testWidgets('кадр освобождается, когда картинку никто не показывает', (tester) async {
    await tester.runAsync(() async {
      imageCache
        ..clear()
        ..clearLiveImages();
      final done = Completer<void>();
      final stream = const CoverImage(_photo, width: 56, height: 56).resolve(ImageConfiguration.empty);
      final listener = ImageStreamListener((info, _) {
        info.dispose();
        done.complete();
      }, onError: done.completeError);
      stream.addListener(listener);
      await done.future;
      stream.removeListener(listener);
      imageCache.clear();
      expect(imageCache.liveImageCount, 0);
    });
  });

  testWidgets('неудача не запоминается: картинка загружается снова', (tester) async {
    await tester.runAsync(() async {
      final source = _BrokenImage();
      for (var i = 1; i <= 2; i++) {
        final failed = Completer<void>();
        CoverImage(source, width: 56, height: 56)
            .resolve(ImageConfiguration.empty)
            .addListener(ImageStreamListener((_, __) {}, onError: (_, __) => failed.complete()));
        await failed.future;
        await Future<void>.delayed(Duration.zero);
        expect(source.loads, i);
      }
    });
  });
}

class _BrokenImage extends ImageProvider<_BrokenImage> {
  int loads = 0;

  @override
  Future<_BrokenImage> obtainKey(ImageConfiguration configuration) async => this;

  @override
  ImageStreamCompleter loadImage(_BrokenImage key, ImageDecoderCallback decode) {
    loads++;
    return OneFrameImageStreamCompleter(Future.error(StateError('нет сети')));
  }
}
