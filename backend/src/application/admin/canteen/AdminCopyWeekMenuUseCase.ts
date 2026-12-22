import { randomUUID } from "crypto";
import { CanteenMenu, ICanteenMenuRepository } from "../../../domain/repositories/ICanteenMenuRepository";
import { Result } from "../../../shared/Result";
import { storageFailure } from "../../../shared/storageFailure";

export interface CopyWeekMenuDTO {
  fromWeekStart: Date;
  toWeekStart: Date;
}

export interface CopyWeekResult {
  copiedMenusCount: number;
  copiedItemsCount: number;
  /** Приёмы пищи, которые в целевой неделе уже есть: их меню не меняется. */
  skippedMenusCount: number;
}

const DAYS_IN_WEEK = 7;
const COPY_FAILED = "Failed to copy week menu";

function addUtcDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function cloneMenu(source: CanteenMenu, date: Date): CanteenMenu {
  const id = randomUUID();
  const now = new Date();
  return {
    id,
    date,
    mealType: source.mealType,
    isActive: source.isActive,
    items: source.items.map((item, index) => ({
      ...item,
      id: randomUUID(),
      menuId: id,
      allergens: [...(item.allergens ?? [])],
      displayOrder: item.displayOrder ?? index + 1,
      createdAt: now,
    })),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Копирует меню недели. Приём пищи, уже заведённый на целевую дату (даже скрытый), пропускается (BE-94):
 * повтор не создаёт дубли, а после сбоя на середине докопирует остаток.
 */
export class AdminCopyWeekMenuUseCase {
  constructor(private readonly canteenRepository: ICanteenMenuRepository) {}

  async execute(dto: CopyWeekMenuDTO): Promise<Result<CopyWeekResult>> {
    const total: CopyWeekResult = { copiedMenusCount: 0, copiedItemsCount: 0, skippedMenusCount: 0 };

    for (let offset = 0; offset < DAYS_IN_WEEK; offset++) {
      const day = await this.copyDay(addUtcDays(dto.fromWeekStart, offset), addUtcDays(dto.toWeekStart, offset));
      if (day.isFailure) return day;
      total.copiedMenusCount += day.value.copiedMenusCount;
      total.copiedItemsCount += day.value.copiedItemsCount;
      total.skippedMenusCount += day.value.skippedMenusCount;
    }

    return Result.ok(total);
  }

  private async copyDay(from: Date, to: Date): Promise<Result<CopyWeekResult>> {
    const source = await this.canteenRepository.getByDate(from);
    if (source.isFailure) return storageFailure(COPY_FAILED, source.error);

    const day: CopyWeekResult = { copiedMenusCount: 0, copiedItemsCount: 0, skippedMenusCount: 0 };
    for (const menu of source.value ?? []) {
      const copy = cloneMenu(menu, to);
      const created = await this.canteenRepository.createIfAbsent(copy);
      if (created.isFailure) return storageFailure(COPY_FAILED, created.error);
      if (created.value.id === copy.id) {
        day.copiedMenusCount++;
        day.copiedItemsCount += copy.items.length;
      } else {
        day.skippedMenusCount++;
      }
    }
    return Result.ok(day);
  }
}
