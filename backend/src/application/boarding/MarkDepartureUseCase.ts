import { randomUUID } from "crypto";
import { BoardingDeparture } from "../../domain/entities/BoardingDeparture";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { recordBoardingAudit } from "./recordBoardingAudit";

export const NOT_A_BOARDING_STUDENT = "Boarding student not found";

export interface MarkDepartureDTO {
  studentId: string;
  departed: boolean;
  actorId: string;
  actorEmail?: string;
  ipAddress?: string;
}

export class MarkDepartureUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly auditRepository?: IAuditRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  /** Время и автора задаёт сервер. */
  async execute(dto: MarkDepartureDTO): Promise<Result<BoardingDeparture>> {
    let saved: BoardingDeparture | null;
    try {
      saved = await this.boardingRepository.addDepartureMark({
        id: randomUUID(),
        studentId: dto.studentId,
        departed: dto.departed,
        markedBy: dto.actorId,
        markedAt: this.now(),
      });
    } catch (error) {
      return storageFailure("Failed to save departure mark", error);
    }
    if (!saved) return Result.fail(NOT_A_BOARDING_STUDENT);

    await recordBoardingAudit(this.auditRepository, dto, {
      action: "BOARDING_DEPARTURE_MARKED",
      entityId: saved.id,
      details: { departed: dto.departed },
    });
    return Result.ok(saved);
  }
}
