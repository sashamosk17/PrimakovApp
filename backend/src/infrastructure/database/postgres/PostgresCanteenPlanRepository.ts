import { Pool, PoolClient } from "pg";
import {
  CanteenWeek, ICanteenPlanRepository, MenuPreset, PlanItem, PRESET_NAME_TAKEN, UNKNOWN_DISH, WeekPlan,
} from "../../../domain/repositories/ICanteenPlanRepository";
import { MealType } from "../../../domain/repositories/ICanteenMenuRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";
import { isUniqueViolation } from "./pgErrors";
import { DISH_COLUMNS } from "./PostgresDishRepository";

const DISH_COPY = DISH_COLUMNS.slice(1);

class UnknownDishError extends Error {}

const columns = (items: PlanItem[]) => [
  items.map(({ day }) => day),
  items.map(({ mealType }) => mealType),
  items.map(({ dishId }) => dishId),
];

export class PostgresCanteenPlanRepository implements ICanteenPlanRepository {
  constructor(private readonly pool: Pool) {}

  async getPresets(): Promise<Result<MenuPreset[]>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT p.id, p.name, COALESCE(
                  json_agg(json_build_object('day', i.day, 'mealType', i.meal_type, 'dishId', i.dish_id)
                           ORDER BY i.display_order) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
           FROM menu_presets p
           LEFT JOIN menu_preset_items i ON i.preset_id = p.id
          GROUP BY p.id
          ORDER BY p.created_at, p.id`
      );
      return Result.ok(rows.map(({ id, name, items }) => ({ id, name, items })));
    } catch (error) {
      return this.failure("Failed to get menu presets", error);
    }
  }

  async savePreset({ id, name, items }: MenuPreset): Promise<Result<void>> {
    return this.transaction("Failed to save menu preset", async (client) => {
      await client.query(
        "INSERT INTO menu_presets (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name",
        [id, name]
      );
      await client.query("DELETE FROM menu_preset_items WHERE preset_id = $1", [id]);
      const { rowCount } = await client.query(
        `INSERT INTO menu_preset_items (id, preset_id, day, meal_type, dish_id, display_order)
         SELECT gen_random_uuid(), $1, t.day, t.meal, d.id, t.ord
           FROM unnest($2::int[], $3::text[], $4::uuid[]) WITH ORDINALITY AS t(day, meal, dish_id, ord)
           JOIN dishes d ON d.id = t.dish_id AND d.archived_at IS NULL`,
        [id, ...columns(items)]
      );
      if (rowCount !== items.length) throw new UnknownDishError();
    });
  }

  async deletePreset(id: string): Promise<Result<boolean>> {
    return this.transaction("Failed to delete menu preset", async (client) => {
      await client.query("UPDATE canteen_weeks SET is_customized = true WHERE preset_id = $1", [id]);
      return !!(await client.query("DELETE FROM menu_presets WHERE id = $1", [id])).rowCount;
    });
  }

  async getWeeks(from: string, count: number): Promise<Result<CanteenWeek[]>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT s.week_start::text AS week_start, w.preset_id,
                -- Меню без записи о неделе составлено до появления календаря: тоже вручную
                COALESCE(w.is_customized, EXISTS (
                  SELECT 1 FROM canteen_menu m JOIN menu_items i ON i.menu_id = m.id
                   WHERE m.date BETWEEN s.week_start AND s.week_start + 6 AND m.is_active)) AS is_customized,
                COALESCE((
                  SELECT json_agg(json_build_object('day', m.date - s.week_start + 1, 'mealType', m.meal_type,
                                                    'dishId', i.dish_id, 'name', i.name, 'nameEn', i.name_en)
                                  ORDER BY m.date, i.display_order, i.id)
                    FROM canteen_menu m JOIN menu_items i ON i.menu_id = m.id
                   WHERE m.date BETWEEN s.week_start AND s.week_start + 6 AND m.is_active), '[]') AS items
           FROM (SELECT $1::date + 7 * n AS week_start FROM generate_series(0, $2::int - 1) n) s
           LEFT JOIN canteen_weeks w ON w.week_start = s.week_start
          ORDER BY s.week_start`,
        [from, count]
      );
      return Result.ok(
        rows.map((row) => ({
          weekStart: row.week_start, presetId: row.preset_id, isCustomized: row.is_customized, items: row.items,
        }))
      );
    } catch (error) {
      return this.failure("Failed to get canteen weeks", error);
    }
  }

  async fillWeeks(weeks: WeekPlan[], today: string): Promise<Result<void>> {
    return this.transaction("Failed to fill canteen weeks", async (client) => {
      for (const week of weeks) await this.fillWeek(client, week, today);
    });
  }

  async addItem(date: string, mealType: MealType, dishId: string): Promise<Result<{ id: string }>> {
    return this.transaction("Failed to add dish to menu", async (client) => {
      const { rows: [menu] } = await client.query(
        `INSERT INTO canteen_menu (id, date, meal_type, is_active) VALUES (gen_random_uuid(), $1, $2, true)
         ON CONFLICT (date, meal_type) DO UPDATE SET is_active = true, updated_at = NOW()
         RETURNING id`,
        [date, mealType]
      );
      const { rows: [item] } = await client.query(
        `INSERT INTO menu_items (id, menu_id, dish_id, display_order, ${DISH_COPY.join(", ")})
         SELECT gen_random_uuid(), $1, d.id, (SELECT COALESCE(max(display_order), 0) + 1 FROM menu_items WHERE menu_id = $1),
                ${DISH_COPY.map((column) => `d.${column}`).join(", ")}
           FROM dishes d WHERE d.id = $2
         RETURNING id`,
        [menu.id, dishId]
      );
      if (!item) throw new UnknownDishError();
      await client.query(
        `INSERT INTO canteen_weeks (id, week_start, is_customized) VALUES (gen_random_uuid(), date_trunc('week', $1::date)::date, true)
         ON CONFLICT (week_start) DO UPDATE SET is_customized = true`,
        [date]
      );
      return { id: item.id };
    });
  }

  private async fillWeek(client: PoolClient, week: WeekPlan, today: string): Promise<void> {
    const { weekStart, presetId, isCustomized, items } = week;
    await client.query("DELETE FROM canteen_menu WHERE date BETWEEN $1::date AND $1::date + 6 AND date >= $2::date", [
      weekStart, today,
    ]);
    const { rows: [{ known }] } = await client.query(
      "SELECT count(*)::int AS known FROM unnest($1::uuid[]) t(id) JOIN dishes d ON d.id = t.id",
      [items.map(({ dishId }) => dishId)]
    );
    if (known !== items.length) throw new UnknownDishError();
    await client.query(
      `WITH planned AS (
         SELECT $1::date + t.day - 1 AS date, t.meal, t.dish_id, t.ord
           FROM unnest($2::int[], $3::text[], $4::uuid[]) WITH ORDINALITY AS t(day, meal, dish_id, ord)
          WHERE $1::date + t.day - 1 >= $5::date
       ), menus AS (
         INSERT INTO canteen_menu (id, date, meal_type, is_active)
         SELECT gen_random_uuid(), date, meal, true FROM planned GROUP BY date, meal
         RETURNING id, date, meal_type
       )
       INSERT INTO menu_items (id, menu_id, dish_id, display_order, ${DISH_COPY.join(", ")})
       SELECT gen_random_uuid(), menus.id, d.id, planned.ord, ${DISH_COPY.map((column) => `d.${column}`).join(", ")}
         FROM planned
         JOIN menus ON menus.date = planned.date AND menus.meal_type = planned.meal
         JOIN dishes d ON d.id = planned.dish_id`,
      [weekStart, ...columns(items), today]
    );
    // Очищенная вручную неделя — снова пустая, а не «изменённая»
    const { rows: [{ empty }] } = await client.query(
      "SELECT NOT EXISTS (SELECT 1 FROM canteen_menu WHERE date BETWEEN $1::date AND $1::date + 6) AS empty",
      [weekStart]
    );
    if (isCustomized && empty) {
      await client.query("DELETE FROM canteen_weeks WHERE week_start = $1", [weekStart]);
      return;
    }
    await client.query(
      `INSERT INTO canteen_weeks (id, week_start, preset_id, is_customized) VALUES (gen_random_uuid(), $1, $2, $3)
       ON CONFLICT (week_start) DO UPDATE SET preset_id = EXCLUDED.preset_id, is_customized = EXCLUDED.is_customized`,
      [weekStart, presetId, isCustomized]
    );
  }

  /** Записи плана идут по одной: два одновременных заполнения недели столкнулись бы на (date, meal_type). */
  private async transaction<T>(message: string, work: (client: PoolClient) => Promise<T>): Promise<Result<T>> {
    try {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext('canteen_plan'))");
        const value = await work(client);
        await client.query("COMMIT");
        return Result.ok(value);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      return this.failure(message, error);
    }
  }

  private failure<T>(message: string, error: unknown): Result<T> {
    if (error instanceof UnknownDishError) return Result.fail(UNKNOWN_DISH);
    if (isUniqueViolation(error)) return Result.fail(PRESET_NAME_TAKEN);
    console.error(`${message}:`, describeError(error));
    return Result.fail(message);
  }
}
