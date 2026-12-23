import '../config/ui_error.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../models/api_models.dart';
import '../../services/api/request_service.dart';
import 'session_client_provider.dart';

class RequestState {
  final List<SupportRequest> requests;
  final bool isLoading;
  final String? error;
  final bool hasMore;

  RequestState({
    this.requests = const [],
    this.isLoading = false,
    this.error,
    this.hasMore = false,
  });

  RequestState copyWith({
    List<SupportRequest>? requests,
    bool? isLoading,
    String? error,
    bool? hasMore,
  }) {
    return RequestState(
      requests: requests ?? this.requests,
      isLoading: isLoading ?? this.isLoading,
      error: error,
      hasMore: hasMore ?? this.hasMore,
    );
  }
}

class RequestNotifier extends StateNotifier<RequestState> {
  final RequestService _requestService;

  RequestNotifier(this._requestService) : super(RequestState());

  Future<void> fetchUserRequests({bool more = false}) async {
    if (state.isLoading) return;
    state = state.copyWith(isLoading: true, error: null);
    try {
      const limit = 50;
      final previous = more ? state.requests : const <SupportRequest>[];
      final page = await _requestService.getUserRequests(
          offset: previous.length, limit: limit);
      final requests = {
        for (final item in [...previous, ...page]) item.id: item
      }.values.toList();
      if (mounted)
        state = state.copyWith(
            requests: requests,
            hasMore: page.length == limit,
            isLoading: false);
    } catch (e) {
      if (mounted) state = state.copyWith(error: uiError(e), isLoading: false);
    }
  }

  Future<void> createRequest({
    required String title,
    required String description,
    required RequestType type,
    RequestPriority priority = RequestPriority.LOW,
    String? roomId,
  }) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final request = await _requestService.createRequest(
        title: title,
        description: description,
        type: type,
        priority: priority,
        roomId: roomId,
      );
      if (mounted)
        state = state.copyWith(
          requests: [
            request,
            ...state.requests.where((r) => r.id != request.id)
          ],
          isLoading: false,
        );
    } catch (e) {
      if (mounted) state = state.copyWith(error: uiError(e), isLoading: false);
      rethrow;
    }
  }
}

final requestServiceProvider = Provider<RequestService>((ref) {
  return RequestService(ref.watch(sessionClientProvider));
});

final requestProvider =
    StateNotifierProvider.autoDispose<RequestNotifier, RequestState>((ref) {
  final service = ref.watch(requestServiceProvider);
  return RequestNotifier(service);
});

final requestCommentsProvider =
    FutureProvider.autoDispose.family<List<String>, String>((ref, id) {
  return ref.watch(requestServiceProvider).getComments(id);
});
