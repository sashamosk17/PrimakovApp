import { Result } from "../../shared/Result";
import { Dish } from "../entities/Dish";

/** Блюдо с таким названием (без учёта регистра) уже есть в списке. */
export const DISH_NAME_TAKEN = "Dish with this name already exists";

export interface IDishRepository {
  /** Блюда списка по названию, без убранных. */
  getAll(): Promise<Result<Dish[]>>;
  /** Название занято — DISH_NAME_TAKEN. */
  create(dish: Dish): Promise<Result<void>>;
  /** Меняет блюдо и его пункты в меню начиная с `today` (YYYY-MM-DD). false — блюда нет; название занято — DISH_NAME_TAKEN. */
  update(dish: Dish, today: string): Promise<Result<boolean>>;
  /** Убирает из списка и готовых меню; в уже составленных меню блюдо остаётся. false — блюда нет. */
  archive(id: string): Promise<Result<boolean>>;
  /** Все ссылки на фото, которые кому-то ещё нужны: списка и меню. */
  getImageUrls(): Promise<Result<string[]>>;
}
