import { ICanteenMenuRepository } from "../../../domain/repositories/ICanteenMenuRepository";
import { Result } from "../../../shared/Result";
import { storageFailure } from "../../../shared/storageFailure";

export class AdminDeleteMenuItemUseCase {
  constructor(private readonly canteenRepository: ICanteenMenuRepository) {}

  async execute(itemId: string): Promise<Result<void>> {
    try {
      if (!itemId || !itemId.trim()) {
        return Result.fail("Item ID cannot be empty");
      }

      const removeRes = await this.canteenRepository.removeMenuItem(itemId.trim());
      if (removeRes.isFailure) {
        return storageFailure("Failed to remove menu item", removeRes.error);
      }

      return Result.ok();
    } catch (error) {
      return storageFailure("Failed to delete menu item", error);
    }
  }
}
