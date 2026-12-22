import { Result } from "../../shared/Result";
import { Request, RequestPage, RequestType, IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetRequestsByTypeUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  async execute(type: RequestType, page: RequestPage): Promise<Result<Request[]>> {
    const result = await this.requestRepository.getByType(type, page);
    return result.isFailure ? storageFailure("Failed to get requests by type", result.error) : result;
  }
}
