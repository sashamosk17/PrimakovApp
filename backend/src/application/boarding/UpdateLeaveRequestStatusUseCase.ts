import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { IBoardingRepository, LeaveDecision } from "../../domain/repositories/IBoardingRepository";
import { NotifyLeaveDecisionUseCase } from "../notification/NotifyLeaveDecisionUseCase";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { describeError } from "../../shared/describeError";

export const LEAVE_REQUEST_NOT_FOUND = "Leave request not found";
export const LEAVE_REQUEST_OWN = "You cannot decide your own leave request";
export const LEAVE_REQUEST_ALREADY_DECIDED = "Leave request has already been approved or rejected";
export const LEAVE_REQUEST_EXPIRED = "Leave request return date has already passed";

export interface UpdateLeaveRequestStatusDTO {
  requestId: string;
  status: LeaveDecision;
  actorId: string;
  actorEmail?: string;
  ipAddress?: string;
}

export class UpdateLeaveRequestStatusUseCase {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly auditRepository?: IAuditRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly notifyDecision?: NotifyLeaveDecisionUseCase
  ) {}

  /** Решение по заявке окончательное: меняется только PENDING и не самим автором, исполнитель пишется в аудит. */
  async execute(dto: UpdateLeaveRequestStatusDTO): Promise<Result<void>> {
    if (!dto.requestId) {
      return Result.fail("Request ID is required");
    }

    if (dto.status !== "APPROVED" && dto.status !== "REJECTED") {
      return Result.fail("Status must be either APPROVED or REJECTED");
    }

    try {
      const outcome = await this.boardingRepository.updateLeaveRequestStatus(
        dto.requestId,
        dto.status,
        dto.actorId,
        this.now()
      );
      if (outcome === "NOT_FOUND") {
        return Result.fail(LEAVE_REQUEST_NOT_FOUND);
      }
      if (outcome === "OWN_REQUEST") {
        return Result.fail(LEAVE_REQUEST_OWN);
      }
      if (outcome === "ALREADY_DECIDED") {
        return Result.fail(LEAVE_REQUEST_ALREADY_DECIDED);
      }
      if (outcome === "EXPIRED") {
        return Result.fail(LEAVE_REQUEST_EXPIRED);
      }
    } catch (error) {
      return storageFailure("Failed to update leave request status", error);
    }

    await this.recordDecision(dto);
    await this.notifyDecision?.execute({ requestIds: [dto.requestId], decision: dto.status });
    return Result.ok();
  }

  /** Ученик и даты выезда в журнал не попадают. Сбой журнала не отменяет сохранённое решение. */
  private async recordDecision(dto: UpdateLeaveRequestStatusDTO): Promise<void> {
    if (!this.auditRepository) return;
    try {
      const recorded = await this.auditRepository.record({
        userId: dto.actorId,
        userEmail: dto.actorEmail,
        action: "LEAVE_REQUEST_STATUS_CHANGED",
        entity: "BOARDING",
        entityId: dto.requestId,
        details: { from: "PENDING", to: dto.status },
        ipAddress: dto.ipAddress,
      });
      if (recorded.isFailure) {
        console.error("Failed to write leave request audit record:", recorded.error);
      }
    } catch (error) {
      console.error("Failed to write leave request audit record:", describeError(error));
    }
  }
}
