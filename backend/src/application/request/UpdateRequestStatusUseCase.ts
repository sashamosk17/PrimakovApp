import { Result } from "../../shared/Result";
import {
  REQUEST_CONFLICT,
  Request,
  IRequestRepository,
  RequestPriority,
  RequestStatus,
} from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { isStatusTransitionAllowed } from "../../domain/services/requestStatusPolicy";
import { Role } from "../../shared/types";

export const REQUEST_NOT_FOUND = "Request not found";
export const REQUEST_FORBIDDEN = "Only staff, an administrator or the assignee can change the request status";
export const REQUEST_TRANSITION_FORBIDDEN = "A completed or cancelled request cannot change its status";
export const INVALID_ASSIGNEE = "Invalid assignee";
export const REQUEST_UPDATE_FAILED = "Failed to update request";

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
    private auditRepository?: IAuditRepository,
    /** Нужен только для назначения исполнителя; без него новый исполнитель отклоняется. */
    private userRepository?: IUserRepository
  ) {}

  /** Меняет только переданные поля, если статус не успели изменить (иначе REQUEST_CONFLICT); смену статуса проверяет по правилам переходов и пишет в аудит. */
  async execute(command: UpdateRequestStatusCommand): Promise<Result<Request>> {
    const found = await this.requestRepository.getById(command.id);
    if (found.isFailure) {
      return this.failUpdate(command.id, found.error);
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

    // Неизменённый исполнитель не проверяется: иначе заявку уволенного сотрудника нельзя было бы закрыть
    if (command.assigneeId && command.assigneeId !== current.assigneeId) {
      const checked = await this.checkAssignee(command.id, command.assigneeId);
      if (checked.isFailure) {
        return Result.fail(checked.error as string);
      }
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
    const saved = await this.requestRepository.update(updated, current.status);
    if (saved.isFailure) {
      if (saved.error === REQUEST_CONFLICT) return Result.fail(REQUEST_CONFLICT);
      return this.failUpdate(command.id, saved.error);
    }
    if (status !== current.status) {
      await this.recordStatusChange(command, current.status, status);
    }
    return Result.ok(updated);
  }

  /** Исполнитель — существующий активный сотрудник, который вправе обрабатывать заявки. */
  private async checkAssignee(requestId: string, assigneeId: string): Promise<Result<void>> {
    if (!this.userRepository) return Result.fail(INVALID_ASSIGNEE);
    const found = await this.userRepository.findById(assigneeId);
    if (found.isFailure) {
      return this.failUpdate(requestId, found.error);
    }
    const user = found.value;
    const canHandle = user !== null && user.isActive && REQUEST_HANDLERS.includes(user.role);
    return canHandle ? Result.ok() : Result.fail(INVALID_ASSIGNEE);
  }

  /** Причина сбоя БД остаётся в серверном логе, клиенту уходит фиксированный текст. */
  private failUpdate<T>(requestId: string, cause?: string): Result<T> {
    console.error("Failed to update request:", requestId, cause);
    return Result.fail(REQUEST_UPDATE_FAILED);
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
