import { Result } from "../../shared/Result";
import { Request, IRequestRepository, RequestStatus } from "../../domain/repositories/IRequestRepository";
import { Role } from "../../shared/types";

export const REQUEST_NOT_FOUND = "Request not found";
export const REQUEST_FORBIDDEN = "Only staff, an administrator or the assignee can change the request status";

export interface UpdateRequestStatusCommand {
  id: string;
  status: RequestStatus;
  notes?: string;
  actorId: string;
  actorRole: Role;
}

const REQUEST_HANDLERS: readonly Role[] = ["STAFF", "ADMIN", "SUPERADMIN"];

export class UpdateRequestStatusUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  /** Меняет только статус и заметки; остальные поля берутся из сохранённой заявки. */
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

    const updated: Request = {
      ...current,
      status: command.status,
      notes: command.notes ?? current.notes,
      completedAt: command.status === "COMPLETED" ? current.completedAt ?? new Date() : undefined,
      updatedAt: new Date(),
    };
    const saved = await this.requestRepository.update(updated);
    if (saved.isFailure) {
      return Result.fail(saved.error as string);
    }
    return Result.ok(updated);
  }
}
