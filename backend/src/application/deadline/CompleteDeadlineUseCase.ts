import { CompletionStatus, DeadlineService } from "../../domain/services/DeadlineService";
import { Deadline } from "../../domain/entities/Deadline";
import { Result } from "../../shared/Result";

export class CompleteDeadlineUseCase {
  constructor(private readonly deadlineService: DeadlineService) {}

  public async execute(deadline: Deadline): Promise<Result<void>> {
    return this.deadlineService.complete(deadline);
  }

  public async executeById(
    deadlineId: string,
    requesterId: string,
    target?: CompletionStatus
  ): Promise<Result<Deadline>> {
    return this.deadlineService.setCompletion(deadlineId, requesterId, target);
  }
}
