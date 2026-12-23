import { Result } from "../../shared/Result";
import { Request, RequestPage, IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetAssignedRequestsUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  async execute(assigneeId: string, page: RequestPage): Promise<Result<Request[]>> {
    const result = await this.requestRepository.getByAssignee(assigneeId, page);
    return result.isFailure ? storageFailure("Failed to get assigned requests", result.error) : result;
  }
}
