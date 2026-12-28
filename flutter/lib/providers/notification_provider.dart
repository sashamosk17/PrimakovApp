import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/ui_error.dart';
import '../services/api/notification_service.dart';
import '../services/notifications/push_notification_service.dart';
import 'session_client_provider.dart';

class NotificationState {
  const NotificationState({
    this.notifications = const [],
    this.unreadCount = 0,
    this.isLoading = false,
    this.hasMore = false,
    this.error,
  });

  final List<FormattedNotification> notifications;

  /// По всему списку на сервере, а не по загруженной части.
  final int unreadCount;
  final bool isLoading;
  final bool hasMore;
  final String? error;

  /// [error] не переносится: не передали — ошибки нет.
  NotificationState copyWith({
    List<FormattedNotification>? notifications,
    int? unreadCount,
    bool? isLoading,
    bool? hasMore,
    String? error,
  }) =>
      NotificationState(
        notifications: notifications ?? this.notifications,
        unreadCount: unreadCount ?? this.unreadCount,
        isLoading: isLoading ?? this.isLoading,
        hasMore: hasMore ?? this.hasMore,
        error: error,
      );
}

/// Уведомления с сервера: список, счётчик и отметки о прочтении.
class NotificationNotifier extends StateNotifier<NotificationState> {
  NotificationNotifier(this._service) : super(const NotificationState()) {
    refresh();
  }

  final NotificationService _service;

  Future<void> refresh() => _load(offset: 0);

  Future<void> loadMore() async {
    if (state.isLoading || !state.hasMore) return;
    await _load(offset: state.notifications.length);
  }

  Future<void> _load({required int offset}) async {
    if (state.isLoading) return;
    state = state.copyWith(isLoading: true);
    try {
      final page = await _service.getPage(offset: offset);
      if (!mounted) return;
      final before = offset == 0 ? const <FormattedNotification>[] : state.notifications;
      // Новое уведомление сдвигает страницы, и запись может прийти второй раз
      final known = {for (final item in before) item.id};
      state = NotificationState(
        notifications: [...before, ...page.items.where((item) => !known.contains(item.id))],
        unreadCount: page.unreadCount,
        hasMore: page.items.length == NotificationService.pageSize,
      );
    } catch (error) {
      if (mounted) state = state.copyWith(isLoading: false, error: uiError(error));
    }
  }

  /// Отмечает сразу; если сервер не принял отметку, возвращает запись в непрочитанные.
  Future<void> markAsRead(String id) async {
    if (!state.notifications.any((item) => item.id == id && !item.isRead)) return;
    _setRead(id, true);
    try {
      await _service.markAsRead(id);
    } catch (_) {
      if (mounted) _setRead(id, false);
    }
  }

  /// false — сервер не принял отметку, список не изменился.
  Future<bool> markAllAsRead() async {
    try {
      await _service.markAllAsRead();
      if (mounted) {
        state = state.copyWith(
          notifications: [for (final item in state.notifications) item.withRead(true)],
          unreadCount: 0,
        );
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  void _setRead(String id, bool isRead) {
    final count = state.unreadCount + (isRead ? -1 : 1);
    state = state.copyWith(
      notifications: [for (final item in state.notifications) item.id == id ? item.withRead(isRead) : item],
      unreadCount: count < 0 ? 0 : count,
    );
  }
}

final notificationServiceProvider =
    Provider<NotificationService>((ref) => NotificationService(ref.watch(sessionClientProvider)));

final notificationProvider = StateNotifierProvider<NotificationNotifier, NotificationState>((ref) {
  final notifier = NotificationNotifier(ref.watch(notificationServiceProvider));
  // Пока приложение было свёрнуто, могли прийти новые
  final lifecycle = AppLifecycleListener(onResume: notifier.refresh);
  ref.onDispose(lifecycle.dispose);
  return notifier;
});
