import { Result } from "../../shared/Result";
import { Request, RequestPage, IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetUserRequestsUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  async execute(userId: string, page: RequestPage): Promise<Result<Request[]>> {
    const result = await this.requestRepository.getByCreator(userId, page);
    return result.isFailure ? storageFailure("Failed to get user requests", result.error) : result;
  }
}
