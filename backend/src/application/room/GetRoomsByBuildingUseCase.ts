import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetRoomsByBuildingUseCase {
  constructor(private roomRepository: IRoomRepository) {}

  async execute(building: string): Promise<Result<Room[]>> {
    const result = await this.roomRepository.getByBuilding(building);
    return result.isFailure ? storageFailure("Failed to get rooms by building", result.error) : result;
  }
}
