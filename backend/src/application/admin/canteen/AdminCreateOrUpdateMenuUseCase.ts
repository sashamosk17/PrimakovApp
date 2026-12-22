import { randomUUID } from "crypto";
import {
  CanteenMenu,
  ICanteenMenuRepository,
  MENU_SLOT_TAKEN,
  MealType,
} from "../../../domain/repositories/ICanteenMenuRepository";
import { Result } from "../../../shared/Result";
import { repositoryFailure, storageFailure } from "../../../shared/storageFailure";

export interface CreateOrUpdateMenuDTO {
  id?: string;
  date: Date;
  mealType: MealType;
  isActive?: boolean;
}

/**
 * Создаёт меню на дату и приём пищи или меняет существующее; блюда не трогает (BE-171).
 * Меню уже есть, в том числе скрытое, — возвращается оно же с запрошенной видимостью (по умолчанию видимое).
 */
export class AdminCreateOrUpdateMenuUseCase {
  constructor(private readonly canteenRepository: ICanteenMenuRepository) {}

  async execute(dto: CreateOrUpdateMenuDTO): Promise<Result<CanteenMenu>> {
    try {
      if (dto.id) {
        const updated = await this.update(dto.id, dto);
        if (updated.isFailure) return Result.fail(updated.error!);
        if (updated.value) return Result.ok(updated.value);
      }

      const now = new Date();
      const isActive = dto.isActive ?? true;
      const created = await this.canteenRepository.createIfAbsent({
        id: dto.id || randomUUID(),
        date: dto.date,
        mealType: dto.mealType,
        isActive,
        items: [],
        createdAt: now,
        updatedAt: now,
      });
      if (created.isFailure) return storageFailure("Failed to save menu", created.error);
      if (created.value.isActive === isActive) return created;

      const updated = await this.update(created.value.id, { ...dto, isActive });
      if (updated.isFailure) return Result.fail(updated.error!);
      return updated.value
        ? Result.ok(updated.value)
        : storageFailure("Failed to update menu", "menu was deleted concurrently");
    } catch (error) {
      return storageFailure("Failed to create or update menu", error);
    }
  }

  private async update(id: string, dto: CreateOrUpdateMenuDTO): Promise<Result<CanteenMenu | null>> {
    const { date, mealType, isActive } = dto;
    const updated = await this.canteenRepository.updateDetails(id, { date, mealType, isActive });
    return updated.isFailure ? repositoryFailure("Failed to update menu", updated.error, [MENU_SLOT_TAKEN]) : updated;
  }
}
