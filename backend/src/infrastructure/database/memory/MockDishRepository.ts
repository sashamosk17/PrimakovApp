import { Dish } from "../../../domain/entities/Dish";
import { DISH_NAME_TAKEN, IDishRepository } from "../../../domain/repositories/IDishRepository";
import { Result } from "../../../shared/Result";

/** Пункты меню мок не хранит: перенос правки в меню проверяют тесты на Postgres. */
export class MockDishRepository implements IDishRepository {
  private dishes: Dish[] = [];

  private isTaken({ id, name }: Dish): boolean {
    return this.dishes.some((dish) => dish.id !== id && dish.name.toLowerCase() === name.toLowerCase());
  }

  async getAll(): Promise<Result<Dish[]>> {
    return Result.ok([...this.dishes].sort((a, b) => a.name.localeCompare(b.name, "ru")));
  }

  async create(dish: Dish): Promise<Result<void>> {
    if (this.isTaken(dish)) return Result.fail(DISH_NAME_TAKEN);
    this.dishes = [...this.dishes, dish];
    return Result.ok();
  }

  async update(dish: Dish, _today: string): Promise<Result<boolean>> {
    if (!this.dishes.some(({ id }) => id === dish.id)) return Result.ok(false);
    if (this.isTaken(dish)) return Result.fail(DISH_NAME_TAKEN);
    this.dishes = this.dishes.map((stored) => (stored.id === dish.id ? dish : stored));
    return Result.ok(true);
  }

  async archive(id: string): Promise<Result<boolean>> {
    const kept = this.dishes.filter((dish) => dish.id !== id);
    const removed = kept.length < this.dishes.length;
    this.dishes = kept;
    return Result.ok(removed);
  }

  async getImageUrls(): Promise<Result<string[]>> {
    return Result.ok(this.dishes.flatMap(({ imageUrl }) => imageUrl ?? []));
  }
}
