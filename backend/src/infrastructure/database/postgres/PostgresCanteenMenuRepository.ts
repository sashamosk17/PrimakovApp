/**
 * PostgreSQL implementation of ICanteenMenuRepository
 *
 * Handles canteen menu and menu items with nutritional information.
 */

import { Pool, QueryResultRow, PoolClient } from "pg";
import { Result } from "../../../shared/Result";
import { formatDateColumn } from "./PostgresUserRepository";
import { moscowDateKey } from "../../../shared/utils/moscowTime";
import {
  MealType,
  MenuItem,
  CanteenMenu,
  CanteenMenuDetails,
  ICanteenMenuRepository,
  MENU_ITEM_NOT_FOUND,
  MENU_NOT_FOUND,
  MENU_SLOT_TAKEN,
} from "../../../domain/repositories/ICanteenMenuRepository";
import { linkDish } from "./linkDish";
import { isUuid } from "../../../shared/utils/isUuid";
import { isForeignKeyViolation, isUniqueViolation } from "./pgErrors";
import { describeError } from "../../../shared/describeError";
export { MealType, MenuItem, CanteenMenu, ICanteenMenuRepository };

/** DATE меню в домене — UTC-полночь календарного дня; pg отдаёт DATE как локальную полночь. */
function toUtcDay(value: Date | string): Date {
  return new Date(`${formatDateColumn(value)}T00:00:00.000Z`);
}

export class PostgresCanteenMenuRepository implements ICanteenMenuRepository {
  constructor(private readonly pool: Pool) {}

  async findById(id: string): Promise<Result<CanteenMenu | null>> {
    if (!isUuid(id)) return Result.ok(null);
    try {
      const menuQuery = `
        SELECT id, date, meal_type, is_active, created_at, updated_at
        FROM canteen_menu
        WHERE id = $1
      `;
      const menuResult = await this.pool.query(menuQuery, [id]);
      if (menuResult.rows.length === 0) {
        return Result.ok(null);
      }
      const menuRow = menuResult.rows[0];
      const items = await this.getMenuItems(menuRow.id);
      return Result.ok(this.mapRowToMenu(menuRow, items));
    } catch (error) {
      console.error("Error getting menu by id:", describeError(error));
      return Result.fail("Failed to get menu by id");
    }
  }

  async getByDate(date: Date): Promise<Result<CanteenMenu[]>> {
    try {
      const dateString = date.toISOString().split("T")[0];

      const menuQuery = `
        SELECT id, date, meal_type, is_active, created_at, updated_at
        FROM canteen_menu
        WHERE date = $1 AND is_active = true
        ORDER BY array_position(ARRAY['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']::text[], meal_type::text)
      `;

      const menuResult = await this.pool.query(menuQuery, [dateString]);
      const menus: CanteenMenu[] = [];

      for (const menuRow of menuResult.rows) {
        const items = await this.getMenuItems(menuRow.id);
        menus.push(this.mapRowToMenu(menuRow, items));
      }

      return Result.ok(menus);
    } catch (error) {
      console.error("Error getting menu by date:", describeError(error));
      return Result.fail("Failed to get menu");
    }
  }

  async getByDateAndMealType(date: Date, mealType: MealType): Promise<Result<CanteenMenu | null>> {
    try {
      const dateString = date.toISOString().split("T")[0];

      const menuQuery = `
        SELECT id, date, meal_type, is_active, created_at, updated_at
        FROM canteen_menu
        WHERE date = $1 AND meal_type = $2 AND is_active = true
      `;

      const menuResult = await this.pool.query(menuQuery, [dateString, mealType]);

      if (menuResult.rows.length === 0) {
        return Result.ok(null);
      }

      const menuRow = menuResult.rows[0];
      const items = await this.getMenuItems(menuRow.id);
      const menu = this.mapRowToMenu(menuRow, items);

      return Result.ok(menu);
    } catch (error) {
      console.error("Error getting menu by date and meal type:", describeError(error));
      return Result.fail("Failed to get menu");
    }
  }

  /** «Сегодня» — по московскому календарю, независимо от TZ процесса (BE-109). */
  async getTodaysMenu(): Promise<Result<CanteenMenu[]>> {
    return this.getByDate(new Date(`${moscowDateKey(new Date())}T00:00:00.000Z`));
  }

  async save(menu: CanteenMenu): Promise<Result<void>> {
    try {
      return (await this.insertIfFree(menu)) ? Result.ok() : Result.fail(MENU_SLOT_TAKEN);
    } catch (error) {
      console.error("Error saving menu:", describeError(error));
      return Result.fail("Failed to save menu");
    }
  }

  async createIfAbsent(menu: CanteenMenu): Promise<Result<CanteenMenu>> {
    try {
      if (await this.insertIfFree(menu)) return Result.ok(menu);

      const { rows } = await this.pool.query(
        `SELECT id, date, meal_type, is_active, created_at, updated_at
         FROM canteen_menu
         WHERE date = $1 AND meal_type = $2`,
        [menu.date.toISOString().split("T")[0], menu.mealType]
      );
      if (rows.length === 0) return Result.fail("Failed to create menu");
      return Result.ok(this.mapRowToMenu(rows[0], await this.getMenuItems(rows[0].id)));
    } catch (error) {
      console.error("Error creating menu:", describeError(error));
      return Result.fail("Failed to create menu");
    }
  }

  async updateDetails(id: string, details: CanteenMenuDetails): Promise<Result<CanteenMenu | null>> {
    if (!isUuid(id)) return Result.ok(null);
    try {
      const { rows } = await this.pool.query(
        `UPDATE canteen_menu
         SET date = $2,
             meal_type = $3,
             is_active = COALESCE($4::boolean, is_active),
             updated_at = NOW()
         WHERE id = $1
         RETURNING id, date, meal_type, is_active, created_at, updated_at`,
        [id, details.date.toISOString().split("T")[0], details.mealType, details.isActive ?? null]
      );
      if (rows.length === 0) return Result.ok(null);
      return Result.ok(this.mapRowToMenu(rows[0], await this.getMenuItems(id)));
    } catch (error) {
      if (isUniqueViolation(error)) return Result.fail(MENU_SLOT_TAKEN);
      console.error("Error updating menu:", describeError(error));
      return Result.fail("Failed to update menu");
    }
  }

  /**
   * Вставляет меню с блюдами одной транзакцией; false — дата и приём пищи (или id) уже заняты.
   * ON CONFLICT без цели: параллельные запросы с одним новым id нарушают и первичный ключ.
   */
  private async insertIfFree(menu: CanteenMenu): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO canteen_menu (id, date, meal_type, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING`,
        [
          menu.id,
          menu.date.toISOString().split("T")[0],
          menu.mealType,
          menu.isActive,
          menu.createdAt,
          menu.updatedAt,
        ]
      );
      const created = inserted.rowCount === 1;
      if (created) {
        for (const item of menu.items) {
          await this.saveMenuItem(client, item, menu.id);
        }
      }
      await client.query("COMMIT");
      return created;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteMenu(id: string): Promise<Result<void>> {
    try {
      await this.pool.query("DELETE FROM canteen_menu WHERE id = $1", [id]);
      return Result.ok();
    } catch (error) {
      console.error("Error deleting menu:", describeError(error));
      return Result.fail("Failed to delete menu");
    }
  }

  async addMenuItem(item: MenuItem): Promise<Result<void>> {
    try {
      await this.saveMenuItem(this.pool, item, item.menuId);
      return Result.ok();
    } catch (error) {
      if (isForeignKeyViolation(error)) return Result.fail(MENU_NOT_FOUND);
      console.error("Error adding menu item:", describeError(error));
      return Result.fail("Failed to add menu item");
    }
  }

  async updateMenuItem(item: MenuItem): Promise<Result<void>> {
    if (!isUuid(item.id)) return Result.fail(MENU_ITEM_NOT_FOUND);
    try {
      const query = `
        UPDATE menu_items
        SET name = $2,
            description = $3,
            category = $4,
            calories = $5,
            protein = $6,
            carbs = $7,
            fat = $8,
            weight = $9,
            price = $10,
            image_url = $11,
            is_vegetarian = $12,
            is_vegan = $13,
            allergens = $14,
            display_order = $15
        WHERE id = $1
      `;

      const { rowCount } = await this.pool.query(query, [
        item.id,
        item.name,
        item.description || null,
        item.category || null,
        item.calories ?? null,
        item.protein ?? null,
        item.carbs ?? null,
        item.fat ?? null,
        item.weight ?? null,
        item.price ?? null,
        item.imageUrl || null,
        item.isVegetarian,
        item.isVegan,
        item.allergens || null,
        item.displayOrder,
      ]);

      return rowCount ? Result.ok() : Result.fail(MENU_ITEM_NOT_FOUND);
    } catch (error) {
      console.error("Error updating menu item:", describeError(error));
      return Result.fail("Failed to update menu item");
    }
  }

  async removeMenuItem(itemId: string): Promise<Result<void>> {
    if (!isUuid(itemId)) return Result.fail(MENU_ITEM_NOT_FOUND);
    try {
      const { rowCount } = await this.pool.query("DELETE FROM menu_items WHERE id = $1", [itemId]);
      return rowCount ? Result.ok() : Result.fail(MENU_ITEM_NOT_FOUND);
    } catch (error) {
      console.error("Error removing menu item:", describeError(error));
      return Result.fail("Failed to remove menu item");
    }
  }

  /**
   * Get all items for a menu
   */
  private async getMenuItems(menuId: string): Promise<MenuItem[]> {
    const query = `
      SELECT id, menu_id, name, description, category, calories, protein, carbs, fat,
             weight, price, image_url, is_vegetarian, is_vegan, allergens, display_order, created_at,
             dish_id, name_en, description_en
      FROM menu_items
      WHERE menu_id = $1
      ORDER BY display_order
    `;

    const result = await this.pool.query(query, [menuId]);
    return result.rows.map((row) => this.mapRowToMenuItem(row));
  }

  /**
   * Save a single menu item
   */
  private async saveMenuItem(client: Pool | PoolClient, item: MenuItem, menuId: string): Promise<void> {
    const query = `
      INSERT INTO menu_items (id, menu_id, name, description, category, calories, protein, carbs, fat,
                             weight, price, image_url, is_vegetarian, is_vegan, allergens, display_order, created_at,
                             dish_id, name_en, description_en)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, NOW(), $17, $18, $19)
    `;

    await client.query(query, [
      item.id,
      menuId,
      item.name,
      item.description || null,
      item.category || null,
      item.calories ?? null,
      item.protein ?? null,
      item.carbs ?? null,
      item.fat ?? null,
      item.weight ?? null,
      item.price ?? null,
      item.imageUrl || null,
      item.isVegetarian,
      item.isVegan,
      item.allergens || null,
      item.displayOrder,
      item.dishId ?? (await linkDish(client, item)),
      item.nameEn || null,
      item.descriptionEn || null,
    ]);
  }

  /**
   * Map database row to CanteenMenu object
   */
  private mapRowToMenu(row: QueryResultRow, items: MenuItem[]): CanteenMenu {
    return {
      id: row.id,
      date: toUtcDay(row.date),
      mealType: row.meal_type as MealType,
      isActive: row.is_active,
      items: items,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  /**
   * Map database row to MenuItem object
   */
  private mapRowToMenuItem(row: QueryResultRow): MenuItem {
    return {
      id: row.id,
      menuId: row.menu_id,
      dishId: row.dish_id ?? undefined,
      name: row.name,
      nameEn: row.name_en ?? undefined,
      description: row.description,
      descriptionEn: row.description_en ?? undefined,
      category: row.category,
      calories: row.calories,
      protein: row.protein === null ? undefined : parseFloat(row.protein),
      carbs: row.carbs === null ? undefined : parseFloat(row.carbs),
      fat: row.fat === null ? undefined : parseFloat(row.fat),
      weight: row.weight,
      price: row.price === null ? undefined : parseFloat(row.price),
      imageUrl: row.image_url,
      isVegetarian: row.is_vegetarian,
      isVegan: row.is_vegan,
      allergens: row.allergens,
      displayOrder: row.display_order,
      createdAt: new Date(row.created_at),
    };
  }
}
