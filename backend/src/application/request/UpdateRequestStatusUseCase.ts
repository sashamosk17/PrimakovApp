import { Result } from "../../shared/Result";
import {
  REQUEST_CONFLICT,
  Request,
  RequestChanges,
  RequestExpectation,
  IRequestRepository,
  RequestPriority,
  RequestStatus,
} from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { isStatusTransitionAllowed } from "../../domain/services/requestStatusPolicy";
import { isRequestHandler } from "../../domain/services/requestAccessPolicy";
import { TicketAutoRouter } from "../../domain/services/TicketAutoRouter";
import { Role } from "../../shared/types";
import { storageFailure } from "../../shared/storageFailure";

export const REQUEST_NOT_FOUND = "Request not found";
export const REQUEST_FORBIDDEN = "Only staff or an administrator can change the request status";
export const REQUEST_TRANSITION_FORBIDDEN = "A completed or cancelled request cannot change its status";
export const INVALID_ASSIGNEE = "Invalid assignee";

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

export class UpdateRequestStatusUseCase {
  constructor(
    private requestRepository: IRequestRepository,
    private auditRepository?: IAuditRepository,
    /** Нужен только для назначения исполнителя; без него новый исполнитель отклоняется. */
    private userRepository?: IUserRepository
  ) {}

  /** Пишет только поля, отличающиеся от прочитанных, если статус не успели изменить (иначе REQUEST_CONFLICT); смену статуса проверяет по правилам переходов и пишет в аудит. */
  async execute(command: UpdateRequestStatusCommand): Promise<Result<Request>> {
    // Назначение не даёт права: исполнителя могли перевести в STUDENT или TEACHER (BE-187).
    // Роль проверяется до поиска заявки, чтобы отказ не раскрывал её существование (BE-220)
    if (!isRequestHandler(command.actorRole)) {
      return Result.fail(REQUEST_FORBIDDEN);
    }

    const found = await this.requestRepository.getById(command.id);
    if (found.isFailure) {
      return storageFailure(`Failed to update request ${command.id}`, found.error);
    }
    const current = found.value;
    if (!current) {
      return Result.fail(REQUEST_NOT_FOUND);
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

    const saved = await this.requestRepository.update(
      command.id,
      this.changedFields(command, current),
      this.expectation(command, current),
      command.actorId
    );
    if (saved.isFailure) {
      if (saved.error === REQUEST_CONFLICT) return Result.fail(REQUEST_CONFLICT);
      return storageFailure(`Failed to update request ${command.id}`, saved.error);
    }
    if (status !== current.status) {
      await this.recordStatusChange(command, current.status, status);
    }
    return Result.ok(saved.value);
  }

  /** Неизменённое не пишется: иначе по устаревшей копии откатилась бы чужая правка (BE-200). */
  private changedFields(command: UpdateRequestStatusCommand, current: Request): RequestChanges {
    const changed = <T>(next: T | undefined, previous: T): T | undefined => (next === previous ? undefined : next);
    return {
      status: changed(command.status, current.status),
      priority: changed(command.priority, current.priority),
      notes: changed(command.notes, current.notes),
      assigneeId: changed(command.assigneeId, current.assigneeId),
      completedAt: command.status === "COMPLETED" && !current.completedAt ? new Date() : undefined,
      slaDeadlineAt: this.movedSlaDeadline(command, current),
    };
  }

  /** Срок считается от создания заявки; у закрытой остаётся прежним. Отметка о нарушении не снимается (BE-230). */
  private movedSlaDeadline({ priority, status }: UpdateRequestStatusCommand, current: Request): Date | undefined {
    const nextStatus = status ?? current.status;
    const isClosed = nextStatus === "COMPLETED" || nextStatus === "CANCELLED";
    if (!priority || priority === current.priority || isClosed) return undefined;
    return TicketAutoRouter.calculateSlaDeadline(current.createdAt, priority);
  }

  /** Сотрудник, бывший исполнителем на момент чтения, не пишет после переназначения (BE-200). */
  private expectation(command: UpdateRequestStatusCommand, current: Request): RequestExpectation {
    const writesAsAssignee = command.actorRole === "STAFF" && current.assigneeId === command.actorId;
    return { status: current.status, assigneeId: writesAsAssignee ? command.actorId : undefined };
  }

  /** Исполнитель — существующий активный сотрудник, который вправе обрабатывать заявки. */
  private async checkAssignee(requestId: string, assigneeId: string): Promise<Result<void>> {
    if (!this.userRepository) return Result.fail(INVALID_ASSIGNEE);
    const found = await this.userRepository.findById(assigneeId);
    if (found.isFailure) {
      return storageFailure(`Failed to update request ${requestId}`, found.error);
    }
    const user = found.value;
    const canHandle = user !== null && user.isActive && isRequestHandler(user.role);
    return canHandle ? Result.ok() : Result.fail(INVALID_ASSIGNEE);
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
