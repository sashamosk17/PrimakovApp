import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetRoomsByFloorUseCase {
  constructor(private roomRepository: IRoomRepository) { }

  async execute(building: string, floor: number): Promise<Result<Room[]>> {
    const result = await this.roomRepository.getByFloor(building, floor);
    return result.isFailure ? storageFailure("Failed to get rooms by floor", result.error) : result;
  }
}
