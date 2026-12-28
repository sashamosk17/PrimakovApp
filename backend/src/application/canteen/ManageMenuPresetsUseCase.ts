import { randomUUID } from "crypto";
import {
  ICanteenPlanRepository, MenuPreset, PRESET_NAME_TAKEN, UNKNOWN_DISH,
} from "../../domain/repositories/ICanteenPlanRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { MAX_WEEKS_AHEAD, mondayOf } from "./weekDates";

export const PRESET_NOT_FOUND = "Menu preset not found";

type PresetFields = Omit<MenuPreset, "id">;

/** Готовые меню на неделю (BE-291). */
export class ManageMenuPresetsUseCase {
  constructor(private readonly plan: ICanteenPlanRepository) {}

  async list(): Promise<Result<MenuPreset[]>> {
    const result = await this.plan.getPresets();
    return result.isFailure ? storageFailure("Failed to get menu presets", result.error) : result;
  }

  async create(fields: PresetFields): Promise<Result<MenuPreset>> {
    return this.save({ ...fields, id: randomUUID() });
  }

  /** Правка доходит до недель с этим меню: кроме прошедших дней и недель, изменённых вручную. */
  async update(id: string, fields: PresetFields, now = new Date()): Promise<Result<MenuPreset>> {
    const presets = await this.list();
    if (presets.isFailure) return Result.fail(presets.error!);
    if (!presets.value.some((preset) => preset.id === id)) return Result.fail(PRESET_NOT_FOUND);

    const saved = await this.save({ ...fields, id });
    if (saved.isFailure) return saved;

    const today = moscowDateKey(now);
    const weeks = await this.plan.getWeeks(mondayOf(today), MAX_WEEKS_AHEAD + 1);
    if (weeks.isFailure) return storageFailure("Failed to get canteen weeks", weeks.error);
    const linked = weeks.value
      .filter((week) => week.presetId === id && !week.isCustomized)
      .map(({ weekStart }) => ({ weekStart, presetId: id, isCustomized: false, items: fields.items }));
    const filled = await this.plan.fillWeeks(linked, today);
    return filled.isFailure ? storageFailure("Failed to refill canteen weeks", filled.error) : saved;
  }

  async remove(id: string): Promise<Result<void>> {
    const result = await this.plan.deletePreset(id);
    if (result.isFailure) return storageFailure("Failed to delete menu preset", result.error);
    return result.value ? Result.ok() : Result.fail(PRESET_NOT_FOUND);
  }

  private async save(preset: MenuPreset): Promise<Result<MenuPreset>> {
    const result = await this.plan.savePreset(preset);
    return result.isFailure
      ? repositoryFailure("Failed to save menu preset", result.error, [PRESET_NAME_TAKEN, UNKNOWN_DISH])
      : Result.ok(preset);
  }
}
