import { Result } from "../../shared/Result";
import { CanteenMenu, MealType, ICanteenMenuRepository } from "../../domain/repositories/ICanteenMenuRepository";
import { storageFailure } from "../../shared/storageFailure";

export class GetMenuByDateAndMealTypeUseCase {
  constructor(private canteenMenuRepository: ICanteenMenuRepository) {}

  async execute(date: Date, mealType: MealType): Promise<Result<CanteenMenu | null>> {
    const result = await this.canteenMenuRepository.getByDateAndMealType(date, mealType);
    return result.isFailure ? storageFailure("Failed to get menu by meal type", result.error) : result;
  }
}
