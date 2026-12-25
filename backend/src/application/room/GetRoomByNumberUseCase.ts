import { Result } from "../../shared/Result";
import { Room, IRoomRepository } from "../../domain/repositories/IRoomRepository";
import { storageFailure } from "../../shared/storageFailure";
import { isRoomVisible, MapViewer } from "../campus/indoorVisibility";

export class GetRoomByNumberUseCase {
  constructor(private roomRepository: IRoomRepository) {}

  /** Номер повторяется в разных корпусах: без `building` — первый видимый в порядке репозитория. */
  async execute(number: string, viewer: MapViewer, building?: string): Promise<Result<Room | null>> {
    const result = await this.roomRepository.getByNumber(number);
    if (result.isFailure) return storageFailure("Failed to get room", result.error);
    const room = result.value.find((item) => isRoomVisible(item, viewer) && (building === undefined || item.building === building));
    return Result.ok(room ?? null);
  }
}
