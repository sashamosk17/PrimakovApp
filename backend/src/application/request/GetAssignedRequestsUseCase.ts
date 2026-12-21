import { Result } from "../../shared/Result";
import { Request, IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetAssignedRequestsUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  async execute(assigneeId: string): Promise<Result<Request[]>> {
    const result = await this.requestRepository.getByAssignee(assigneeId);
    return result.isFailure ? storageFailure("Failed to get assigned requests", result.error) : result;
  }
}
