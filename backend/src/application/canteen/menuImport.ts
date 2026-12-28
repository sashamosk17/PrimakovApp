import type { ICanteenPlanRepository } from "../../domain/repositories/ICanteenPlanRepository";
import type { IDishRepository } from "../../domain/repositories/IDishRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import type { ImportSpec } from "../import/SheetImport";
import { ManageDishesUseCase } from "./ManageDishesUseCase";
import { MENU_IMPORT_COLUMNS, MenuImportColumn, MenuImportData, parseMenuRow } from "./menuImportSheet";
import { addDays, MAX_WEEKS_AHEAD, mondayOf } from "./weekDates";

const nameKey = (name: string) => name.toLowerCase();
const keyOf = (day: string, mealType: string, name: string) => JSON.stringify([day, mealType, nameKey(name)]);

/** Меню из Excel (BE-293): блюда добавляются к тому, что уже есть; незнакомые сначала попадают в список блюд. */
export function menuImport(
  dishes: IDishRepository,
  plan: ICanteenPlanRepository
): ImportSpec<MenuImportColumn, MenuImportData> {
  const list = new ManageDishesUseCase(dishes);
  return {
    columns: MENU_IMPORT_COLUMNS,
    parse: parseMenuRow,
    checker: async () => {
      const stored = await list.list();
      if (stored.isFailure) return Result.fail(stored.error!);
      const known = new Map(stored.value.map(({ id, name }) => [nameKey(name), id]));
      return Result.ok((data: MenuImportData) => ({
        data: { ...data, known },
        errors: [],
        note: known.has(nameKey(data.dish.name)) ? undefined : "new_dish",
      }));
    },
    keyOf: ({ day, mealType, dish }) => keyOf(day, mealType, dish.name),
    takenKeys: async () => {
      const weeks = await plan.getWeeks(mondayOf(moscowDateKey(new Date())), MAX_WEEKS_AHEAD + 1);
      if (weeks.isFailure) return storageFailure("Failed to get canteen weeks", weeks.error);
      return Result.ok(
        weeks.value.flatMap(({ weekStart, items }) =>
          items.map(({ day, mealType, name }) => keyOf(addDays(weekStart, day - 1), mealType, name))
        )
      );
    },
    create: async ({ day, mealType, dish, known }) => {
      let dishId = known.get(nameKey(dish.name));
      if (!dishId) {
        const created = await list.create(dish);
        if (created.isFailure) return Result.fail(created.error!);
        dishId = created.value.id;
        // Следующая строка файла с этим блюдом его уже найдёт
        known.set(nameKey(dish.name), dishId);
      }
      const added = await plan.addItem(day, mealType, dishId);
      return added.isFailure ? storageFailure("Failed to add dish to menu", added.error) : added;
    },
  };
}
