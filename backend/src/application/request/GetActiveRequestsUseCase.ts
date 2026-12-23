import { Result } from "../../shared/Result";
import { Request, IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetActiveRequestsUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  async execute(): Promise<Result<Request[]>> {
    const result = await this.requestRepository.getActive();
    return result.isFailure ? storageFailure("Failed to get active requests", result.error) : result;
  }
}
