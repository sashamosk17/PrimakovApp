import { Result } from "../../shared/Result";

export type MealType = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";

export interface MenuItem {
  id: string;
  menuId: string;
  /** Блюдо из списка (BE-290); у старых пунктов может не быть. */
  dishId?: string;
  name: string;
  nameEn?: string;
  description?: string;
  descriptionEn?: string;
  category?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  weight?: number;
  price?: number;
  imageUrl?: string;
  isVegetarian: boolean;
  isVegan: boolean;
  allergens?: string[];
  displayOrder: number;
  createdAt: Date;
}

export interface CanteenMenu {
  id: string;
  date: Date;
  mealType: MealType;
  isActive: boolean;
  items: MenuItem[];
  createdAt: Date;
  updatedAt: Date;
}

/** Отказ: дату и приём пищи уже занимает другое меню, в том числе скрытое (BE-171). */
export const MENU_SLOT_TAKEN = "Menu for this date and meal type already exists";

/** Меню с таким id нет. */
export const MENU_NOT_FOUND = "Menu not found";
/** Блюда с таким id нет. */
export const MENU_ITEM_NOT_FOUND = "Menu item not found";

/** Поля самого меню, без блюд. `isActive` не передан — остаётся прежним. */
export type CanteenMenuDetails = Pick<CanteenMenu, "date" | "mealType"> & Partial<Pick<CanteenMenu, "isActive">>;

export interface ICanteenMenuRepository {
  findById(id: string): Promise<Result<CanteenMenu | null>>;
  getByDate(date: Date): Promise<Result<CanteenMenu[]>>;
  getByDateAndMealType(date: Date, mealType: MealType): Promise<Result<CanteenMenu | null>>;
  getTodaysMenu(): Promise<Result<CanteenMenu[]>>;
  save(menu: CanteenMenu): Promise<Result<void>>;
  /**
   * Создаёт меню с блюдами, а если дата и приём пищи уже заняты — возвращает существующее меню без изменений,
   * даже скрытое. Атомарно (BE-171).
   */
  createIfAbsent(menu: CanteenMenu): Promise<Result<CanteenMenu>>;
  /** Меняет поля меню, не трогая блюда. Меню нет — null; дата и приём пищи заняты — MENU_SLOT_TAKEN. */
  updateDetails(id: string, details: CanteenMenuDetails): Promise<Result<CanteenMenu | null>>;
  deleteMenu(id: string): Promise<Result<void>>;
  addMenuItem(item: MenuItem): Promise<Result<void>>;
  /** Блюда нет — Result.fail(MENU_ITEM_NOT_FOUND). */
  updateMenuItem(item: MenuItem): Promise<Result<void>>;
  /** Блюда нет — Result.fail(MENU_ITEM_NOT_FOUND). */
  removeMenuItem(itemId: string): Promise<Result<void>>;
}

