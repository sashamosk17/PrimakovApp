import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../features/campus_map/data/indoor_repository.dart';
import '../models/api_models.dart';

enum RoomsFailure { offline, server }

class RoomState {
  const RoomState({this.rooms, this.isLoading = false, this.failure});

  /// null — ещё ни разу не загрузились. Неудачное обновление прежний список не стирает.
  final List<Room>? rooms;
  final bool isLoading;

  /// Чем кончилась последняя загрузка, если не удалась.
  final RoomsFailure? failure;
}

class RoomNotifier extends StateNotifier<RoomState> {
  RoomNotifier(this._repository) : super(const RoomState());

  final IndoorRepository _repository;

  Future<void> fetchRooms() async {
    if (state.isLoading) return;
    state = RoomState(rooms: state.rooms, isLoading: true);
    RoomsFailure? failure;
    List<Room>? rooms;
    try {
      rooms = await _repository.rooms();
    } on DioException catch (e) {
      failure = e.response == null ? RoomsFailure.offline : RoomsFailure.server;
    } on Object {
      // Ответ не разобрался
      failure = RoomsFailure.server;
    }
    if (mounted) state = RoomState(rooms: rooms ?? state.rooms, failure: failure);
  }
}

/// Живёт до выхода из аккаунта: другому пользователю видны другие кабинеты.
final roomProvider = StateNotifierProvider.autoDispose<RoomNotifier, RoomState>((ref) {
  ref.keepAlive();
  return RoomNotifier(ref.watch(indoorRepositoryProvider));
});
