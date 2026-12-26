import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'diagnostics/app_log.dart';

/// Музыка открытой истории.
abstract class StoryMusic {
  /// Нужное состояние: какой трек и звучит ли он. Повтор того же — без изменений.
  void update(String? url, {required bool playing});

  void dispose();
}

/// Плеер создаётся с первым треком: истории без музыки его не трогают.
class AudioStoryMusic implements StoryMusic {
  AudioPlayer? _player;
  String? _url;
  bool _playing = false;

  /// На iPhone музыка молчит в беззвучном режиме; на Android чужая музыка продолжится после истории.
  static final _context = AudioContext(
    android: const AudioContextAndroid(audioFocus: AndroidAudioFocus.gainTransient),
    iOS: AudioContextIOS(category: AVAudioSessionCategory.ambient),
  );

  @override
  void update(String? url, {required bool playing}) {
    if (url == _url && playing == _playing) return;
    final changed = url != _url;
    _url = url;
    _playing = playing;
    if (changed) _drop();
    if (url == null) return;
    final player = _player;
    if (player != null) {
      unawaited(_guard(playing ? player.resume : player.pause));
    } else if (playing) {
      unawaited(_guard(() => _start(url)));
    }
  }

  @override
  void dispose() => update(null, playing: false);

  Future<void> _start(String url) async {
    // Свои сообщения плеер пишет вместе со ссылкой; сбой запишет _guard
    AudioLogger.logLevel = AudioLogLevel.none;
    final player = _player = AudioPlayer()..positionUpdater = null;
    await player.setAudioContext(_context);
    await player.setReleaseMode(ReleaseMode.loop);
    await player.setSource(UrlSource(url));
    // Пока трек грузился, историю могли сменить, закрыть или остановить
    if (identical(player, _player) && _playing) await player.resume();
  }

  void _drop() {
    final player = _player;
    _player = null;
    if (player != null) unawaited(_guard(player.dispose));
  }

  /// Без музыки история показывается как обычно, поэтому сбой только пишется в журнал.
  Future<void> _guard(Future<void> Function() action) async {
    try {
      await action();
    } catch (e) {
      AppLog.failure('story-music', e);
    }
  }
}

final storyMusicProvider = Provider<StoryMusic Function()>((ref) => AudioStoryMusic.new);
