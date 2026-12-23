import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetRoomByNumberUseCase {
  constructor(private roomRepository: IRoomRepository) {}

  async execute(number: string): Promise<Result<Room | null>> {
    const result = await this.roomRepository.getByNumber(number);
    return result.isFailure ? storageFailure("Failed to get room", result.error) : result;
  }
}
