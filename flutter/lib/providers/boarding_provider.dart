import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../models/api_models.dart';
import '../services/api/boarding_service.dart';
import 'session_client_provider.dart';

class BoardingNotifier
    extends StateNotifier<AsyncValue<BoardingStatusResponse>> {
  final BoardingService _service;

  BoardingNotifier(this._service) : super(const AsyncValue.loading());

  Future<void> loadStatus() async {
    state = const AsyncValue.loading();
    try {
      final status = await _service.getMyStatus();
      if (mounted) state = AsyncValue.data(status);
    } catch (e, st) {
      if (mounted) state = AsyncValue.error(e, st);
    }
  }

  Future<bool>? _pending;
  Future<bool> submitCheckIn({String? notes}) =>
      _pending ??= _checkIn(notes).whenComplete(() {
        _pending = null;
      });
  Future<bool> _checkIn(String? notes) async {
    try {
      await _service.checkIn(notes: notes);
      if (mounted) await loadStatus();
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<bool> submitLeaveRequest({
    required String departureDate,
    required String returnDate,
    required String transportType,
    bool guardianConfirmed = false,
  }) async {
    try {
      await _service.createLeaveRequest(
        departureDate: departureDate,
        returnDate: returnDate,
        transportType: transportType,
        guardianConfirmed: guardianConfirmed,
      );
      if (mounted) await loadStatus();
      return true;
    } catch (_) {
      return false;
    }
  }
}

final boardingServiceProvider = Provider<BoardingService>((ref) {
  return BoardingService(ref.watch(sessionClientProvider));
});

final boardingProvider =
    StateNotifierProvider<BoardingNotifier, AsyncValue<BoardingStatusResponse>>(
        (ref) {
  final service = ref.watch(boardingServiceProvider);
  final notifier = BoardingNotifier(service);
  notifier.loadStatus();
  return notifier;
});
