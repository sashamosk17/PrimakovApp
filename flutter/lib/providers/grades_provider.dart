import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:primakov_app/models/grades.dart';
import '../services/api/grades_service.dart';
import '../services/cache/offline_cache_service.dart';
import 'session_client_provider.dart';
import 'auth_provider.dart';

class GradesNotifier
    extends StateNotifier<AsyncValue<List<SubjectGradeSummary>>> {
  final GradesService _service;
  final OfflineCacheService? _cacheService;

  bool isServedFromCache = false;
  final String? userId;
  DateTime? lastUpdated;
  String _period = '1 триместр';
  String get currentPeriod => _period;
  final _pending = <String, Future<void>>{};
  final _results = <String, AsyncValue<List<SubjectGradeSummary>>>{};
  final _cached = <String, DateTime?>{};

  void _publish(String key, AsyncValue<List<SubjectGradeSummary>> result) {
    _results[key] = result;
    if (mounted && key == _period) {
      isServedFromCache = _cached.containsKey(key);
      lastUpdated = _cached[key];
      state = result;
    }
  }

  GradesNotifier(this._service, this._cacheService, this.userId)
      : super(const AsyncValue.loading());

  Future<void> loadGrades({String? period}) {
    final key = _period = period ?? currentPeriod;
    if (_pending.containsKey(key)) {
      _publish(key, _results[key] ?? const AsyncValue.loading());
      return _pending[key]!;
    }
    return _pending[key] = _load(key).whenComplete(() {
      _pending.remove(key);
    });
  }

  Future<void> _load(String targetPeriod) async {
    final owner = userId;
    if (owner == null || owner.isEmpty) {
      state = const AsyncValue.data([]);
      return;
    }
    // Уже показанные оценки остаются на экране, пока идёт обновление
    var shown = _results[targetPeriod]?.asData?.value;
    if (shown != null) {
      _publish(targetPeriod, AsyncValue.data(shown));
    } else {
      _publish(targetPeriod, const AsyncValue.loading());
      try {
        shown = await _cacheService?.getCachedGrades(owner, targetPeriod);
      } catch (_) {
        // A local storage failure must not block the network request.
      }
      if (!mounted) return;
      if (shown != null) _publishStale(owner, targetPeriod, shown);
    }

    final List<SubjectGradeSummary> fresh;
    try {
      fresh = await _service.getMyGrades(period: targetPeriod);
    } catch (error, stack) {
      if (!mounted) return;
      if (shown == null) {
        _publish(targetPeriod, AsyncValue.error(error, stack));
      } else {
        _publishStale(owner, targetPeriod, shown);
      }
      return;
    }
    if (!mounted) return;
    _cached.remove(targetPeriod);
    _publish(targetPeriod, AsyncValue.data(fresh));
    try {
      await _cacheService?.saveCachedGrades(owner, targetPeriod, fresh);
    } catch (_) {
      // Keep the confirmed response visible even if Hive is unavailable.
    }
  }

  /// Оценки не подтверждены сервером: экран показывает отметку «офлайн» и дату.
  void _publishStale(
    String owner,
    String period,
    List<SubjectGradeSummary> grades,
  ) {
    _cached[period] = _cacheService?.getGradesLastUpdated(owner, period);
    _publish(period, AsyncValue.data(grades));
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
  return GradesService(ref.watch(sessionClientProvider));
});

final gradesProvider = StateNotifierProvider<GradesNotifier,
    AsyncValue<List<SubjectGradeSummary>>>((ref) {
  final service = ref.watch(gradesServiceProvider);
  final cache = ref.watch(offlineCacheServiceProvider);
  final notifier = GradesNotifier(service, cache, ref.watch(userIdProvider));
  notifier.loadGrades();
  return notifier;
});
