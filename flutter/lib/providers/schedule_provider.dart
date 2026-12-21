import 'auth_provider.dart';
import 'school_day_provider.dart';

/// Schedule State Management
/// Converted from Redux scheduleSlice.ts

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/api_models.dart';
import '../services/api/schedule_service.dart';
import '../services/cache/offline_cache_service.dart';

/// Schedule State
class ScheduleState {
  final Schedule? currentSchedule;
  final bool isLoading;
  final String? error;
  final bool isFromCache;
  final DateTime? lastCachedAt;

  const ScheduleState({
    this.currentSchedule,
    this.isLoading = false,
    this.error,
    this.isFromCache = false,
    this.lastCachedAt,
  });

  ScheduleState copyWith({
    Schedule? currentSchedule,
    bool? isLoading,
    String? error,
    bool? isFromCache,
    DateTime? lastCachedAt,
  }) {
    return ScheduleState(
      currentSchedule: currentSchedule ?? this.currentSchedule,
      isLoading: isLoading ?? this.isLoading,
      error: error,
      isFromCache: isFromCache ?? this.isFromCache,
      lastCachedAt: lastCachedAt ?? this.lastCachedAt,
    );
  }
}

/// Schedule Notifier
class ScheduleNotifier extends StateNotifier<ScheduleState> {
  final ScheduleService _service;
  final OfflineCacheService? _cacheService;

  ScheduleNotifier(this._service, {OfflineCacheService? cacheService})
      : _cacheService = cacheService,
        super(const ScheduleState());

  (String, String)? _key;
  Future<void>? _pending;
  int _revision = 0;
  Future<void> fetchSchedule(String userId, String date) {
    final key = (userId, date);
    if (_key == key && _pending != null) return _pending!;
    _key = key;
    final id = ++_revision;
    return _pending = _fetch(userId, date, id).whenComplete(() {
      if (id == _revision) _pending = null;
    });
  }

  Future<void> _fetch(String userId, String date, int id) async {
    state = const ScheduleState(isLoading: true);
    if (_cacheService != null) {
      try {
        final cached = await _cacheService!.getSchedule(userId, date);
        if (!mounted || id != _revision) return;
        if (cached != null)
          state = ScheduleState(
              currentSchedule: cached,
              isLoading: true,
              isFromCache: true,
              lastCachedAt:
                  _cacheService!.getScheduleLastUpdated(userId, date));
      } on Exception {/* Continue online. */}
    }
    try {
      final fresh = await _service.getScheduleByDate(userId, date);
      if (!mounted || id != _revision) return;
      state = ScheduleState(currentSchedule: fresh);
      try {
        await _cacheService?.saveSchedule(userId, date, fresh);
      } on Exception {/* Keep fresh data. */}
    } on Exception catch (error) {
      if (mounted && id == _revision)
        state = state.copyWith(isLoading: false, error: error.toString());
    }
  }

  Future<Lesson?> fetchLessonDetails(String lessonId) async {
    try {
      return await _service.getLessonDetails(lessonId);
    } catch (e) {
      state = state.copyWith(error: e.toString());
      return null;
    }
  }

  void setSchedule(Schedule schedule) {
    state = state.copyWith(currentSchedule: schedule);
  }

  void setLoading(bool isLoading) {
    state = state.copyWith(isLoading: isLoading);
  }

  void setError(String? error) {
    state = state.copyWith(error: error);
  }
}

/// Services Provider
final scheduleServiceProvider = Provider((ref) => ScheduleService());

final scheduleDayProvider = StateNotifierProvider.autoDispose
    .family<ScheduleNotifier, ScheduleState, String>((ref, date) {
  final service = ref.watch(scheduleServiceProvider);
  final cache = ref.watch(offlineCacheServiceProvider);
  final userId = ref.watch(userIdProvider);
  final notifier = ScheduleNotifier(service, cacheService: cache);
  if (userId != null) notifier.fetchSchedule(userId, date);
  return notifier;
});

/// Legacy widget adapter

final scheduleProvider =
    StateNotifierProvider<ScheduleNotifier, ScheduleState>((ref) {
  final service = ref.watch(scheduleServiceProvider);
  final cacheService = ref.watch(offlineCacheServiceProvider);
  return ScheduleNotifier(service, cacheService: cacheService);
});

/// Convenience Providers
final currentScheduleProvider = Provider.autoDispose<Schedule?>((ref) {
  return ref
      .watch(scheduleDayProvider(ref.watch(schoolDayProvider)))
      .currentSchedule;
});

final scheduleLoadingProvider = Provider.autoDispose<bool>((ref) {
  return ref.watch(scheduleDayProvider(ref.watch(schoolDayProvider))).isLoading;
});

final scheduleErrorProvider = Provider.autoDispose<String?>((ref) {
  return ref.watch(scheduleDayProvider(ref.watch(schoolDayProvider))).error;
});
