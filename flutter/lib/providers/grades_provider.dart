import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/api_config.dart';
import '../../models/api_models.dart';
import '../services/api/grades_service.dart';
import '../services/cache/offline_cache_service.dart';
import 'auth_provider.dart';

class GradesNotifier
    extends StateNotifier<AsyncValue<List<SubjectGradeSummary>>> {
  final GradesService _service;
  final OfflineCacheService? _cacheService;

  bool isServedFromCache = false;
  final String? userId;
  DateTime? lastUpdated;
  String currentPeriod = '1 триместр';

  GradesNotifier(this._service, this._cacheService, this.userId)
      : super(const AsyncValue.loading());

  Future<void> loadGrades({String? period}) async {
    final targetPeriod = period ?? currentPeriod;
    currentPeriod = targetPeriod;

    final owner = userId;
    isServedFromCache = false;
    if (owner == null || owner.isEmpty) {
      state = const AsyncValue.data([]);
      return;
    }
    state = const AsyncValue.loading();
    List<SubjectGradeSummary>? cached;
    try {
      cached = await _cacheService?.getCachedGrades(owner, targetPeriod);
    } catch (_) {
      // A local storage failure must not block the network request.
    }
    if (!mounted) return;
    if (cached != null) {
      lastUpdated = _cacheService?.getGradesLastUpdated(owner, targetPeriod);
      isServedFromCache = true;
      state = AsyncValue.data(cached);
    }

    final List<SubjectGradeSummary> fresh;
    try {
      fresh = await _service.getMyGrades(period: targetPeriod);
    } catch (error, stack) {
      if (mounted && cached == null) state = AsyncValue.error(error, stack);
      return;
    }
    if (!mounted) return;
    isServedFromCache = false;
    state = AsyncValue.data(fresh);
    try {
      await _cacheService?.saveCachedGrades(owner, targetPeriod, fresh);
    } catch (_) {
      // Keep the confirmed response visible even if Hive is unavailable.
    }
  }

  double get overallGpa {
    final list = state.asData?.value ?? [];
    if (list.isEmpty) return 0.0;
    double total = 0;
    int count = 0;
    for (final s in list) {
      if (s.averageScore > 0) {
        total += s.averageScore;
        count++;
      }
    }
    if (count == 0) return 0.0;
    return (total / count * 100).round() / 100.0;
  }
}

final gradesServiceProvider = Provider<GradesService>((ref) {
  final dio = Dio(BaseOptions(
    baseUrl: ApiConfig.baseUrl,
    connectTimeout: const Duration(seconds: 10),
    receiveTimeout: const Duration(seconds: 10),
  ));

  final token = ref.watch(tokenProvider);
  if (token != null) dio.options.headers['Authorization'] = 'Bearer $token';

  return GradesService(dio);
});

final gradesProvider = StateNotifierProvider<GradesNotifier,
    AsyncValue<List<SubjectGradeSummary>>>((ref) {
  final service = ref.watch(gradesServiceProvider);
  final cache = ref.watch(offlineCacheServiceProvider);
  final notifier = GradesNotifier(service, cache, ref.watch(userIdProvider));
  notifier.loadGrades();
  return notifier;
});
