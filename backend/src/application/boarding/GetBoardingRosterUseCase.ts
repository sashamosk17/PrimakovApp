import { IBoardingRepository, BoardingRosterItem } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { rosterCheckInCutoff } from "./curfewClock";

export class GetBoardingRosterUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute(): Promise<Result<BoardingRosterItem[]>> {
    try {
      const roster = await this.boardingRepository.getBoardingRoster(rosterCheckInCutoff(this.now()));
      return Result.ok<BoardingRosterItem[]>(roster);
    } catch (err: any) {
      return Result.fail(err.message || "Failed to retrieve boarding roster");
    }
  }
}
