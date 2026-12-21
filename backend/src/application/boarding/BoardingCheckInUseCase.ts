import { randomUUID } from "crypto";
import { BoardingCheckIn, CheckInStatus } from "../../domain/entities/BoardingCheckIn";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { errorMessage } from "../../shared/errorMessage";
import { isLateCheckIn } from "./curfewClock";

export interface BoardingCheckInRequest {
  studentId: string;
  notes?: string;
  latitude?: number;
  longitude?: number;
}

export class BoardingCheckInUseCase {
  constructor(private readonly boardingRepository: IBoardingRepository) {}

  public async execute(request: BoardingCheckInRequest): Promise<Result<BoardingCheckIn>> {
    try {
      if (!request.studentId) {
        return Result.fail("Student ID is required");
      }

      const now = new Date();
      const status: CheckInStatus = isLateCheckIn(now) ? "LATE" : "PRESENT";

      const checkIn = new BoardingCheckIn(
        randomUUID(),
        request.studentId,
        now,
        status,
        request.notes || "Кампус Раздоры"
      );

      await this.boardingRepository.checkIn(checkIn);

      return Result.ok<BoardingCheckIn>(checkIn);
    } catch (err) {
      return Result.fail(errorMessage(err) || "Failed to record boarding check-in");
    }
  }
}

