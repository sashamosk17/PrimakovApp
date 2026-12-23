import { Result } from "../../shared/Result";
import { Request, IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { storageFailure } from "../../shared/storageFailure";

export class CreateRequestUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  async execute(request: Request): Promise<Result<void>> {
    const result = await this.requestRepository.save(request);
    return result.isFailure ? storageFailure("Failed to create request", result.error) : result;
  }
}
