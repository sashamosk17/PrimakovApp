import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetAllRoomsUseCase {
  constructor(private roomRepository: IRoomRepository) {}

  async execute(): Promise<Result<Room[]>> {
    const result = await this.roomRepository.getAll();
    return result.isFailure ? storageFailure("Failed to get rooms", result.error) : result;
  }
}
