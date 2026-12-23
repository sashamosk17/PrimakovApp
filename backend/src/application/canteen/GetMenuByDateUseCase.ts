import { Result } from "../../shared/Result";
import { CanteenMenu, ICanteenMenuRepository } from "../../domain/repositories/ICanteenMenuRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetMenuByDateUseCase {
  constructor(private canteenMenuRepository: ICanteenMenuRepository) {}

  async execute(date: Date): Promise<Result<CanteenMenu[]>> {
    const result = await this.canteenMenuRepository.getByDate(date);
    return result.isFailure ? storageFailure("Failed to get menu", result.error) : result;
  }
}
