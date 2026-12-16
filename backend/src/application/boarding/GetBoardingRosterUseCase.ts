import { IBoardingRepository, BoardingRosterItem } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { rosterCheckInCutoff } from "./curfewClock";
import { errorMessage } from "../../shared/errorMessage";

export class GetBoardingRosterUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute(): Promise<Result<BoardingRosterItem[]>> {
    try {
      const roster = await this.boardingRepository.getBoardingRoster(rosterCheckInCutoff(this.now()));
      return Result.ok<BoardingRosterItem[]>(roster);
    } catch (err) {
      return Result.fail(errorMessage(err) || "Failed to retrieve boarding roster");
    }
  }
}
