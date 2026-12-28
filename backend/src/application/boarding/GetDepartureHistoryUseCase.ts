import { BoardingDeparture } from "../../domain/entities/BoardingDeparture";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { addDaysToDateKey, moscowDateKey, moscowWallTime } from "../../shared/utils/moscowTime";

const DEFAULT_PERIOD_DAYS = 30;

export interface DepartureHistoryQuery {
  /** Московские дни YYYY-MM-DD, оба включительно. */
  from?: string;
  to?: string;
  group?: string;
  limit: number;
}

export interface DepartureHistory {
  /** Применённый период, московские дни. */
  from: string;
  to: string;
  items: BoardingDeparture[];
  /** Под фильтр попадает больше записей, чем `limit`. */
  truncated: boolean;
}

export class GetDepartureHistoryUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  /** Без `to` — по сегодня, без `from` — 30 дней до `to`. */
  async execute({ from, to, group, limit }: DepartureHistoryQuery): Promise<Result<DepartureHistory>> {
    const last = to ?? moscowDateKey(this.now());
    const first = from ?? addDaysToDateKey(last, 1 - DEFAULT_PERIOD_DAYS);
    try {
      const found = await this.boardingRepository.findDepartures({
        since: moscowWallTime(first, "00:00"),
        before: moscowWallTime(addDaysToDateKey(last, 1), "00:00"),
        groupName: group,
        limit: limit + 1,
      });
      return Result.ok({ from: first, to: last, items: found.slice(0, limit), truncated: found.length > limit });
    } catch (error) {
      return storageFailure("Failed to read departure history", error);
    }
  }
}
