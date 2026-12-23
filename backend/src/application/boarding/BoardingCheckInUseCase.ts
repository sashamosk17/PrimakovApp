import { randomUUID } from "crypto";
import { BoardingCheckIn, CheckInStatus } from "../../domain/entities/BoardingCheckIn";
import { CampusZone, campusPresence } from "../../domain/value-objects/CampusZone";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { isLateCheckIn } from "./curfewClock";
import { storageFailure } from "../../shared/storageFailure";

export interface BoardingCheckInRequest {
  studentId: string;
  notes?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export class BoardingCheckInUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly campus?: CampusZone
  ) {}

  /** Отметка вне кампуса не запрещается, а помечается; координаты дальше этого метода не идут (BE-137). */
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
        request.notes || "Кампус Раздоры",
        campusPresence(request, this.campus)
      );

      await this.boardingRepository.checkIn(checkIn);

      return Result.ok<BoardingCheckIn>(checkIn);
    } catch (err) {
      return storageFailure("Failed to record boarding check-in", err);
    }
  }
}

