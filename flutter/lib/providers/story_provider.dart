import '../config/ui_error.dart';
/// Story State Management
/// Converted from Redux storySlice.ts

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/api_models.dart';
import '../services/api/story_service.dart';

/// Story State
class StoryState {
  final List<Story> items;
  final bool isLoading;
  final String? error;

  const StoryState({
    this.items = const [],
    this.isLoading = false,
    this.error,
  });

  StoryState copyWith({
    List<Story>? items,
    bool? isLoading,
    String? error,
  }) {
    return StoryState(
      items: items ?? this.items,
      isLoading: isLoading ?? this.isLoading,
      error: error,
    );
  }
}

/// Story Notifier
class StoryNotifier extends StateNotifier<StoryState> {
  final StoryService _service;

  /// Лайки, которые ещё отправляются: id истории → последнее нажатие.
  final _pendingLikes = <String, bool>{};

  StoryNotifier(this._service) : super(const StoryState());

  Future<void> fetchStories() async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final stories = await _service.getAllStories();
      state = state.copyWith(
        items: [
          for (final s in stories) s.copyWith(liked: _pendingLikes[s.id]),
        ],
        isLoading: false,
      );
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        error: uiError(e),
      );
    }
  }

  Future<void> markAsViewed(String storyId) async {
    // Optimistically update UI first
    state = state.copyWith(
      items: [
        for (final s in state.items) s.id == storyId ? s.copyWith(viewed: true) : s,
      ],
    );

    // Try to sync with backend, but don't fail if it's not available
    try {
      await _service.markStoryAsViewed(storyId);
    } catch (e) {
      // Отметка о просмотре не критична; сам отказ уже записал HTTP-клиент
    }
  }

  /// Лайк виден сразу; false — сервер его не принял и прежнее состояние вернулось.
  /// Запросы идут по одному: нажатие во время отправки уйдёт следом.
  Future<bool> setLiked(String storyId, bool liked) async {
    final sending = _pendingLikes.containsKey(storyId);
    _pendingLikes[storyId] = liked;
    _showLiked(storyId, liked);
    if (sending) return true;

    var confirmed = !liked;
    try {
      while (_pendingLikes[storyId] != confirmed) {
        final next = _pendingLikes[storyId]!;
        await _service.setStoryLike(storyId, liked: next);
        confirmed = next;
      }
      return true;
    } catch (_) {
      // Сам отказ уже записал HTTP-клиент
      if (mounted) _showLiked(storyId, confirmed);
      return false;
    } finally {
      _pendingLikes.remove(storyId);
    }
  }

  void _showLiked(String storyId, bool liked) {
    state = state.copyWith(
      items: [
        for (final s in state.items) s.id == storyId ? s.copyWith(liked: liked) : s,
      ],
    );
  }

  void setStories(List<Story> stories) {
    state = state.copyWith(items: stories);
  }

  void setLoading(bool isLoading) {
    state = state.copyWith(isLoading: isLoading);
  }

  void setError(String? error) {
    state = state.copyWith(error: error);
  }
}

/// Services Provider
final storyServiceProvider = Provider((ref) => StoryService());

/// Story State Provider
final storyProvider = StateNotifierProvider<StoryNotifier, StoryState>((ref) {
  final service = ref.watch(storyServiceProvider);
  return StoryNotifier(service);
});

/// Story selectors
final allStoriesProvider = Provider<List<Story>>((ref) =>
    ref.watch(storyProvider).items);

final storyLoadingProvider = Provider<bool>((ref) =>
    ref.watch(storyProvider).isLoading);

final storyErrorProvider = Provider<String?>((ref) =>
    ref.watch(storyProvider).error);
