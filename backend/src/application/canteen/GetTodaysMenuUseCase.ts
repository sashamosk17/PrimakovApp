import { Result } from "../../shared/Result";
import { CanteenMenu, ICanteenMenuRepository } from "../../domain/repositories/ICanteenMenuRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetTodaysMenuUseCase {
  constructor(private canteenMenuRepository: ICanteenMenuRepository) { }

  async execute(): Promise<Result<CanteenMenu[]>> {
    const result = await this.canteenMenuRepository.getTodaysMenu();

    if (result.isFailure) {
      return storageFailure("Failed to get today's menu", result.error);
    }

    const menus = result.value || [];
    return Result.ok(menus);
  }
}
