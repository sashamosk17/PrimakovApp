import { IBoardingRepository, BoardingRosterItem } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { BoardingHours, rosterCheckInCutoff } from "./curfewClock";
import { describeError } from "../../shared/describeError";

export const BOARDING_ROSTER_READ_FAILED = "Failed to retrieve boarding roster";

export class GetBoardingRosterUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly hours?: BoardingHours
  ) {}

  public async execute(): Promise<Result<BoardingRosterItem[]>> {
    try {
      const now = this.now();
      const roster = await this.boardingRepository.getBoardingRoster(rosterCheckInCutoff(now, this.hours), now);
      return Result.ok<BoardingRosterItem[]>(roster);
    } catch (error) {
      // Текст ошибки БД — только в серверный лог, не в Result (BE-80)
      console.error(`${BOARDING_ROSTER_READ_FAILED}:`, describeError(error));
      return Result.fail(BOARDING_ROSTER_READ_FAILED);
    }
  }
}
