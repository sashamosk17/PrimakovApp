import { Result } from "../../shared/Result";
import { Request, IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetUserRequestsUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  async execute(userId: string): Promise<Result<Request[]>> {
    const result = await this.requestRepository.getByCreator(userId);
    return result.isFailure ? storageFailure("Failed to get user requests", result.error) : result;
  }
}
