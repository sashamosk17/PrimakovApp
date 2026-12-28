import { Result } from "../../shared/Result";
import { MealType } from "./ICanteenMenuRepository";

/** Место блюда в неделе; порядок внутри приёма пищи — порядок в массиве. */
export interface PlanItem {
  /** 1 — понедельник, 7 — воскресенье. */
  day: number;
  mealType: MealType;
  dishId: string;
}

/** Готовое меню на неделю. */
export interface MenuPreset {
  id: string;
  name: string;
  items: PlanItem[];
}

export interface WeekItem extends Omit<PlanItem, "dishId"> {
  dishId: string | null;
  name: string;
  nameEn: string | null;
}

export interface CanteenWeek {
  /** Понедельник, YYYY-MM-DD. */
  weekStart: string;
  presetId: string | null;
  /** Составлена или изменена вручную: готовое меню её не перезаписывает. */
  isCustomized: boolean;
  items: WeekItem[];
}

export interface WeekPlan {
  weekStart: string;
  presetId: string | null;
  isCustomized: boolean;
  items: PlanItem[];
}

export const PRESET_NAME_TAKEN = "Menu preset with this name already exists";
/** В плане есть id, которого нет в списке блюд. */
export const UNKNOWN_DISH = "Unknown dish";

export interface ICanteenPlanRepository {
  /** По времени создания. */
  getPresets(): Promise<Result<MenuPreset[]>>;
  /** Создаёт или заменяет целиком. PRESET_NAME_TAKEN, UNKNOWN_DISH. */
  savePreset(preset: MenuPreset): Promise<Result<void>>;
  /** Недели с этим меню остаются заполненными и дальше считаются составленными вручную. false — меню нет. */
  deletePreset(id: string): Promise<Result<boolean>>;
  /** Ровно `count` недель подряд, пустые тоже. */
  getWeeks(from: string, count: number): Promise<Result<CanteenWeek[]>>;
  /** Одной транзакцией заменяет дни начиная с `today`; более ранние не меняются. UNKNOWN_DISH. */
  fillWeeks(weeks: WeekPlan[], today: string): Promise<Result<void>>;
  /** Добавляет блюдо в конец приёма пищи; неделя становится изменённой вручную. Возвращает id пункта меню. */
  addItem(date: string, mealType: MealType, dishId: string): Promise<Result<{ id: string }>>;
}
