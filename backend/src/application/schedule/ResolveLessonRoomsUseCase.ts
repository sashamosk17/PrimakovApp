import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { IRoomRepository, RoomRef } from "../../domain/repositories/IRoomRepository";
import { isRoomVisible, MapViewer } from "../campus/indoorVisibility";

/** Находит кабинет урока на опубликованном плане по корпусу и номеру. Уроки не меняются. */
export class ResolveLessonRoomsUseCase {
  constructor(private readonly roomRepository: IRoomRepository) {}

  /** Функция «корпус и номер → id кабинета»; кабинеты, которых роль не видит, не находятся. */
  async execute(refs: RoomRef[], viewer: MapViewer): Promise<Result<(ref: RoomRef) => string | undefined>> {
    if (refs.length === 0) return Result.ok(() => undefined);
    const result = await this.roomRepository.findOnPublishedPlans(refs);
    if (result.isFailure) return storageFailure("Failed to find lesson rooms", result.error);
    const rooms = result.value.filter((room) => isRoomVisible(room, viewer));
    return Result.ok((ref) => rooms.find((room) => room.building === ref.building && room.number === ref.number)?.id);
  }
}
