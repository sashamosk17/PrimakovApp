import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";
import { isRoomVisible, MapViewer } from "../campus/indoorVisibility";

export class GetAllRoomsUseCase {
  constructor(private roomRepository: IRoomRepository) {}

  async execute(viewer: MapViewer): Promise<Result<Room[]>> {
    const result = await this.roomRepository.getAll();
    if (result.isFailure) return storageFailure("Failed to get rooms", result.error);
    return Result.ok(result.value.filter((room) => isRoomVisible(room, viewer)));
  }
}
