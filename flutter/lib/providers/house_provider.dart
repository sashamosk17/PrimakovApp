import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../models/api_models.dart';
import '../services/api/house_service.dart';
import 'session_client_provider.dart';

class HouseNotifier extends StateNotifier<AsyncValue<HouseCupData>> {
  final HouseService _service;

  HouseNotifier(this._service) : super(const AsyncValue.loading());

  Future<void> loadStandings() async {
    state = const AsyncValue.loading();
    try {
      final data = await _service.getStandings();
      if (mounted) state = AsyncValue.data(data);
    } catch (e, st) {
      if (mounted) state = AsyncValue.error(e, st);
    }
  }

  Future<bool> awardPoints({
    required String house,
    required int points,
    required String category,
    required String reason,
    String? studentId,
  }) async {
    try {
      await _service.awardPoints(
        house: house,
        points: points,
        category: category,
        reason: reason,
        studentId: studentId,
      );
      if (mounted) await loadStandings();
      return true;
    } catch (_) {
      return false;
    }
  }
}

final houseServiceProvider = Provider<HouseService>((ref) {
  return HouseService(ref.watch(sessionClientProvider));
});

final houseProvider =
    StateNotifierProvider<HouseNotifier, AsyncValue<HouseCupData>>((ref) {
  final service = ref.watch(houseServiceProvider);
  final notifier = HouseNotifier(service);
  notifier.loadStandings();
  return notifier;
});

