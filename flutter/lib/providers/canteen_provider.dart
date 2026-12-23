import '../config/ui_error.dart';
import 'school_day_provider.dart';
import '../config/school_time.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../models/api_models.dart';
import '../../services/api/canteen_service.dart';
import '../../services/cache/offline_cache_service.dart';
import 'session_client_provider.dart';

class CanteenState {
  final List<CanteenMenu>? todayMenu;
  final bool isLoading;
  final String? error;
  final bool isFromCache;
  final DateTime? lastCachedAt;

  CanteenState({
    this.todayMenu,
    this.isLoading = false,
    this.error,
    this.isFromCache = false,
    this.lastCachedAt,
  });

  CanteenState copyWith({
    List<CanteenMenu>? todayMenu,
    bool? isLoading,
    String? error,
    bool? isFromCache,
    DateTime? lastCachedAt,
  }) {
    return CanteenState(
      todayMenu: todayMenu ?? this.todayMenu,
      isLoading: isLoading ?? this.isLoading,
      error: error,
      isFromCache: isFromCache ?? this.isFromCache,
      lastCachedAt: lastCachedAt ?? this.lastCachedAt,
    );
  }
}

class CanteenNotifier extends StateNotifier<CanteenState> {
  final CanteenService _canteenService;
  final OfflineCacheService? _cacheService;

  CanteenNotifier(this._canteenService, {OfflineCacheService? cacheService})
      : _cacheService = cacheService,
        super(CanteenState());

  Future<void>? _pending;
  Future<void> fetchTodayMenu() => _pending ??= _fetch().whenComplete(() {
        _pending = null;
      });

  Future<void> _fetch() async {
    final date = schoolDate();
    state = CanteenState(isLoading: true);
    try {
      final cached = await _cacheService?.getMenuForDate(date);
      if (!mounted) return;
      if (cached != null)
        state = CanteenState(
            todayMenu: cached,
            isLoading: true,
            isFromCache: true,
            lastCachedAt: _cacheService?.getCanteenLastUpdated(date));
    } on Exception {/* Network remains available without cache. */}
    try {
      final menus = await _canteenService.getMenuByDate(date);
      if (!mounted || schoolDate() != date) return;
      state = CanteenState(todayMenu: menus);
      try {
        await _cacheService?.saveMenuForDate(date, menus);
      } on Exception {/* Keep confirmed menu. */}
    } on Exception catch (error) {
      if (mounted)
        state = state.copyWith(isLoading: false, error: uiError(error));
    }
  }
}

final canteenServiceProvider = Provider<CanteenService>((ref) {
  return CanteenService(ref.watch(sessionClientProvider));
});

final canteenProvider =
    StateNotifierProvider<CanteenNotifier, CanteenState>((ref) {
  final service = ref.watch(canteenServiceProvider);
  final cacheService = ref.watch(offlineCacheServiceProvider);
  ref.watch(schoolDayProvider);
  return CanteenNotifier(service, cacheService: cacheService)..fetchTodayMenu();
});
