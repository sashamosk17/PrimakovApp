import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";
import { isRoomVisible, MapViewer } from "../campus/indoorVisibility";

export class GetRoomsByFloorUseCase {
  constructor(private roomRepository: IRoomRepository) { }

  async execute(building: string, floor: number, viewer: MapViewer): Promise<Result<Room[]>> {
    const result = await this.roomRepository.getByFloor(building, floor);
    if (result.isFailure) return storageFailure("Failed to get rooms by floor", result.error);
    return Result.ok(result.value.filter((room) => isRoomVisible(room, viewer)));
  }
}
