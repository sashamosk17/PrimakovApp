import { randomUUID } from "crypto";
import { Dish, DishFields } from "../../domain/entities/Dish";
import { DISH_NAME_TAKEN, IDishRepository } from "../../domain/repositories/IDishRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";

export const DISH_NOT_FOUND = "Dish not found";

/** Список блюд столовой (BE-290). Правка доходит до меню с сегодняшнего дня: аллергены в нём должны быть верными. */
export class ManageDishesUseCase {
  constructor(private readonly dishes: IDishRepository) {}

  async list(): Promise<Result<Dish[]>> {
    const result = await this.dishes.getAll();
    return result.isFailure ? storageFailure("Failed to get dishes", result.error) : result;
  }

  async create(fields: DishFields): Promise<Result<Dish>> {
    const dish = { ...fields, id: randomUUID() };
    const result = await this.dishes.create(dish);
    return result.isFailure ? repositoryFailure("Failed to create dish", result.error, [DISH_NAME_TAKEN]) : Result.ok(dish);
  }

  async update(id: string, fields: DishFields, now = new Date()): Promise<Result<Dish>> {
    const dish = { ...fields, id };
    const result = await this.dishes.update(dish, moscowDateKey(now));
    if (result.isFailure) return repositoryFailure("Failed to update dish", result.error, [DISH_NAME_TAKEN]);
    return result.value ? Result.ok(dish) : Result.fail(DISH_NOT_FOUND);
  }

  async remove(id: string): Promise<Result<void>> {
    const result = await this.dishes.archive(id);
    if (result.isFailure) return storageFailure("Failed to remove dish", result.error);
    return result.value ? Result.ok() : Result.fail(DISH_NOT_FOUND);
  }
}
