import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Выключен ли звук в историях. Выбор хранится на устройстве.
class StoryMutedNotifier extends StateNotifier<bool> {
  static const _prefKey = 'story_muted';
  bool _chosen = false;

  StoryMutedNotifier() : super(false) {
    _load();
  }

  Future<void> _load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getBool(_prefKey);
      if (mounted && !_chosen && saved != null) state = saved;
    } catch (_) {
      // Без сохранённого выбора звук включён
    }
  }

  Future<void> toggle() async {
    _chosen = true;
    state = !state;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_prefKey, state);
    } catch (_) {
      // Выбор действует до перезапуска приложения
    }
  }
}

final storyMutedProvider = StateNotifierProvider<StoryMutedNotifier, bool>((ref) => StoryMutedNotifier());
