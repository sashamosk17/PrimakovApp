import { Result } from "../../shared/Result";
import {
  Request,
  IRequestRepository,
  RequestPriority,
  RequestStatus,
} from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { isStatusTransitionAllowed } from "../../domain/services/requestStatusPolicy";
import { Role } from "../../shared/types";

export const REQUEST_NOT_FOUND = "Request not found";
export const REQUEST_FORBIDDEN = "Only staff, an administrator or the assignee can change the request status";
export const REQUEST_TRANSITION_FORBIDDEN = "A completed or cancelled request cannot change its status";

export interface UpdateRequestStatusCommand {
  id: string;
  /** undefined — поле не меняется; null в notes и assigneeId очищает его. */
  status?: RequestStatus;
  notes?: string | null;
  priority?: RequestPriority;
  assigneeId?: string | null;
  actorId: string;
  actorRole: Role;
  actorEmail?: string;
  ipAddress?: string;
}

const REQUEST_HANDLERS: readonly Role[] = ["STAFF", "ADMIN", "SUPERADMIN"];

export class UpdateRequestStatusUseCase {
  constructor(
    private requestRepository: IRequestRepository,
    private auditRepository?: IAuditRepository
  ) {}

  /** Меняет только переданные поля; смену статуса проверяет по правилам переходов и пишет в аудит. */
  async execute(command: UpdateRequestStatusCommand): Promise<Result<Request>> {
    const found = await this.requestRepository.getById(command.id);
    if (found.isFailure) {
      return Result.fail(found.error as string);
    }
    const current = found.value;
    if (!current) {
      return Result.fail(REQUEST_NOT_FOUND);
    }

    const isHandler = REQUEST_HANDLERS.includes(command.actorRole);
    const isAssignee = current.assigneeId !== undefined && current.assigneeId === command.actorId;
    if (!isHandler && !isAssignee) {
      return Result.fail(REQUEST_FORBIDDEN);
    }

    const status = command.status ?? current.status;
    if (!isStatusTransitionAllowed(current.status, status)) {
      return Result.fail(REQUEST_TRANSITION_FORBIDDEN);
    }

    const updated: Request = {
      ...current,
      status,
      priority: command.priority ?? current.priority,
      notes: command.notes === undefined ? current.notes : (command.notes as string | undefined),
      assigneeId:
        command.assigneeId === undefined ? current.assigneeId : (command.assigneeId as string | undefined),
      completedAt: status === "COMPLETED" ? current.completedAt ?? new Date() : current.completedAt,
      updatedAt: new Date(),
    };
    const saved = await this.requestRepository.update(updated);
    if (saved.isFailure) {
      return Result.fail(saved.error as string);
    }
    if (status !== current.status) {
      await this.recordStatusChange(command, current.status, status);
    }
    return Result.ok(updated);
  }

  /** Заметки в журнал не попадают. Сбой журнала не отменяет уже сохранённую смену статуса. */
  private async recordStatusChange(
    command: UpdateRequestStatusCommand,
    from: RequestStatus,
    to: RequestStatus
  ): Promise<void> {
    if (!this.auditRepository) return;
    const recorded = await this.auditRepository.record({
      userId: command.actorId,
      userEmail: command.actorEmail,
      action: "REQUEST_STATUS_CHANGED",
      entity: "REQUEST",
      entityId: command.id,
      details: { from, to },
      ipAddress: command.ipAddress,
    });
    if (recorded.isFailure) {
      console.error("Failed to write request status audit record:", recorded.error);
    }
  }
}
