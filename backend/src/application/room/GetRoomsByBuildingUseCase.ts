import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";
import { isRoomVisible, MapViewer } from "../campus/indoorVisibility";

export class GetRoomsByBuildingUseCase {
  constructor(private roomRepository: IRoomRepository) {}

  async execute(building: string, viewer: MapViewer): Promise<Result<Room[]>> {
    const result = await this.roomRepository.getByBuilding(building);
    if (result.isFailure) return storageFailure("Failed to get rooms by building", result.error);
    return Result.ok(result.value.filter((room) => isRoomVisible(room, viewer)));
  }
}
