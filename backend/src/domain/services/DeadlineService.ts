import { IDeadlineRepository } from "../repositories/IDeadlineRepository";
import { Deadline } from "../entities/Deadline";
import { DeadlineStatus } from "../value-objects/DeadlineStatus";
import { Result } from "../../shared/Result";

export const DEADLINE_NOT_FOUND = "Deadline not found";
export const DEADLINE_LIST_FAILED = "Failed to get deadlines";
export const DEADLINE_CREATE_FAILED = "Failed to create deadline";
export const DEADLINE_UPDATE_FAILED = "Failed to update deadline";

export class DeadlineService {
  constructor(private readonly deadlineRepository: IDeadlineRepository) {}

  public async getUserDeadlines(userId: string): Promise<Result<Deadline[]>> {
    return this.deadlineRepository.getByUser(userId);
  }

  public async create(deadline: Deadline): Promise<Result<void>> {
    return this.deadlineRepository.save(deadline);
  }

  public async complete(deadline: Deadline): Promise<Result<void>> {
    return this.deadlineRepository.update(deadline);
  }

  /** Переключает статус; чужой дедлайн неотличим от несуществующего (не раскрываем факт существования). */
  public async toggleComplete(deadlineId: string, ownerId: string): Promise<Result<Deadline>> {
    const deadline = await this.deadlineRepository.findById(deadlineId);
    if (!deadline || deadline.userId !== ownerId) {
      return Result.fail(DEADLINE_NOT_FOUND);
    }

    const toggleResult =
      deadline.status === DeadlineStatus.COMPLETED
        ? deadline.uncomplete()
        : deadline.complete();

    if (toggleResult.isFailure) {
      return Result.fail(toggleResult.error as string);
    }

    const updateResult = await this.deadlineRepository.update(deadline);
    if (updateResult.isFailure) {
      return Result.fail(DEADLINE_UPDATE_FAILED);
    }

    return Result.ok(deadline);
  }
}
