import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/ui_error.dart';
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
}

enum LeaveSubmitResult { sent, conflict, failed }

/// Заявки ученика на выезд, новые сверху (BE-306).
class MyLeavesNotifier extends StateNotifier<AsyncValue<List<WeekendLeaveRequestItem>>> {
  MyLeavesNotifier(this._service) : super(const AsyncValue.loading());

  final BoardingService _service;

  /// Ответ на устаревший запрос не должен убрать только что поданную заявку.
  int _version = 0;

  Future<void> load({bool showLoading = false}) async {
    final version = ++_version;
    if (showLoading) state = const AsyncValue.loading();
    final result = await AsyncValue.guard(_service.getMyLeaveRequests);
    if (mounted && version == _version) state = result;
  }

  Future<LeaveSubmitResult> submit({
    required String departureDate,
    required String returnDate,
    required String transportType,
    required bool guardianConfirmed,
  }) async {
    final WeekendLeaveRequestItem created;
    try {
      created = await _service.createLeaveRequest(
        departureDate: departureDate,
        returnDate: returnDate,
        transportType: transportType,
        guardianConfirmed: guardianConfirmed,
      );
    } on ApiFailure catch (e) {
      return e.statusCode == 409 ? LeaveSubmitResult.conflict : LeaveSubmitResult.failed;
    } on Exception {
      return LeaveSubmitResult.failed;
    }
    if (!mounted) return LeaveSubmitResult.sent;
    if (state case AsyncData(:final value)) {
      _version++;
      state = AsyncValue.data([created, ...value]);
    } else {
      await load(showLoading: true);
    }
    return LeaveSubmitResult.sent;
  }
}

/// Живёт вместе с экраном: при каждом открытии статусы запрашиваются заново.
final myLeavesProvider = StateNotifierProvider.autoDispose<MyLeavesNotifier, AsyncValue<List<WeekendLeaveRequestItem>>>(
  (ref) => MyLeavesNotifier(ref.watch(boardingServiceProvider))..load(),
);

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
