import { Pool, QueryResultRow } from "pg";
import { Dish } from "../../../domain/entities/Dish";
import { DISH_NAME_TAKEN, IDishRepository } from "../../../domain/repositories/IDishRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";
import { isUniqueViolation } from "./pgErrors";

export const DISH_COLUMNS = [
  "id", "name", "name_en", "description", "description_en", "category", "calories", "protein", "carbs", "fat",
  "weight", "price", "image_url", "is_vegetarian", "is_vegan", "allergens",
];

/** DECIMAL приходит строкой. */
const decimal = (value: string | null): number | null => (value === null ? null : parseFloat(value));

export const toDish = (row: QueryResultRow): Dish => ({
  id: row.id,
  name: row.name,
  nameEn: row.name_en,
  description: row.description,
  descriptionEn: row.description_en,
  category: row.category,
  calories: row.calories,
  protein: decimal(row.protein),
  carbs: decimal(row.carbs),
  fat: decimal(row.fat),
  weight: row.weight,
  price: decimal(row.price),
  imageUrl: row.image_url,
  isVegetarian: row.is_vegetarian,
  isVegan: row.is_vegan,
  allergens: row.allergens,
});

const toValues = (dish: Dish): unknown[] => [
  dish.id, dish.name, dish.nameEn, dish.description, dish.descriptionEn, dish.category, dish.calories, dish.protein,
  dish.carbs, dish.fat, dish.weight, dish.price, dish.imageUrl, dish.isVegetarian, dish.isVegan, dish.allergens,
];

/** `name = $2, name_en = $3, …`: id — первый параметр. */
const ASSIGNMENTS = DISH_COLUMNS.slice(1).map((column, index) => `${column} = $${index + 2}`).join(", ");
const COPIES = DISH_COLUMNS.slice(1).map((column) => `${column} = d.${column}`).join(", ");

export class PostgresDishRepository implements IDishRepository {
  constructor(private readonly pool: Pool) {}

  async getAll(): Promise<Result<Dish[]>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT ${DISH_COLUMNS.join(", ")} FROM dishes WHERE archived_at IS NULL ORDER BY lower(name), id`
      );
      return Result.ok(rows.map(toDish));
    } catch (error) {
      return this.failure("Failed to get dishes", error);
    }
  }

  async create(dish: Dish): Promise<Result<void>> {
    try {
      const values = toValues(dish);
      await this.pool.query(
        `INSERT INTO dishes (${DISH_COLUMNS.join(", ")}) VALUES (${values.map((_, index) => `$${index + 1}`).join(", ")})`,
        values
      );
      return Result.ok();
    } catch (error) {
      return this.failure("Failed to create dish", error);
    }
  }

  async update(dish: Dish, today: string): Promise<Result<boolean>> {
    try {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        const { rowCount } = await client.query(
          `UPDATE dishes SET ${ASSIGNMENTS}, updated_at = NOW() WHERE id = $1 AND archived_at IS NULL`,
          toValues(dish)
        );
        if (rowCount) {
          await client.query(
            `UPDATE menu_items i SET ${COPIES}
               FROM dishes d, canteen_menu m
              WHERE d.id = $1 AND i.dish_id = d.id AND m.id = i.menu_id AND m.date >= $2`,
            [dish.id, today]
          );
        }
        await client.query("COMMIT");
        return Result.ok(!!rowCount);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      return this.failure("Failed to update dish", error);
    }
  }

  async archive(id: string): Promise<Result<boolean>> {
    try {
      const { rowCount } = await this.pool.query(
        `WITH unlisted AS (DELETE FROM menu_preset_items WHERE dish_id = $1)
         UPDATE dishes SET archived_at = NOW() WHERE id = $1 AND archived_at IS NULL`,
        [id]
      );
      return Result.ok(!!rowCount);
    } catch (error) {
      return this.failure("Failed to remove dish", error);
    }
  }

  async getImageUrls(): Promise<Result<string[]>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT image_url FROM dishes WHERE image_url IS NOT NULL AND archived_at IS NULL
         UNION SELECT image_url FROM menu_items WHERE image_url IS NOT NULL`
      );
      return Result.ok(rows.map((row) => row.image_url));
    } catch (error) {
      return this.failure("Failed to get dish photos", error);
    }
  }

  private failure<T>(message: string, error: unknown): Result<T> {
    if (isUniqueViolation(error)) return Result.fail(DISH_NAME_TAKEN);
    console.error(`${message}:`, describeError(error));
    return Result.fail(message);
  }
}
