import { CanteenWeek, ICanteenPlanRepository, PlanItem, UNKNOWN_DISH, WeekPlan } from "../../domain/repositories/ICanteenPlanRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { PRESET_NOT_FOUND } from "./ManageMenuPresetsUseCase";
import { MAX_WEEKS_AHEAD, mondayOf, weeksBetween } from "./weekDates";

export const WEEK_IS_PAST = "This week is already over";
export const TOO_FAR_AHEAD = "The period is too far ahead";

export interface AssignPresetsDTO {
  from: string;
  to: string;
  /** Повторяются по кругу. */
  presetIds: string[];
  /** Заменить и недели, изменённые вручную. */
  overwrite: boolean;
}

/** Календарь меню по неделям (BE-292). Дни до сегодняшнего не меняются никогда. */
export class ManageCanteenWeeksUseCase {
  constructor(private readonly plan: ICanteenPlanRepository) {}

  async list(from: string, count: number): Promise<Result<CanteenWeek[]>> {
    const result = await this.plan.getWeeks(from, count);
    return result.isFailure ? storageFailure("Failed to get canteen weeks", result.error) : result;
  }

  async save(weekStart: string, items: PlanItem[], now = new Date()): Promise<Result<CanteenWeek>> {
    const today = moscowDateKey(now);
    const period = this.checkPeriod(weekStart, weekStart, today);
    if (period.isFailure) return Result.fail(period.error!);
    const current = await this.list(weekStart, 1);
    if (current.isFailure) return Result.fail(current.error!);

    const { presetId } = current.value[0];
    const filled = await this.fill([{ weekStart, presetId, isCustomized: true, items }], today);
    if (filled.isFailure) return Result.fail(filled.error!);
    const saved = await this.list(weekStart, 1);
    return saved.isFailure ? Result.fail(saved.error!) : Result.ok(saved.value[0]);
  }

  async assign(dto: AssignPresetsDTO, now = new Date()): Promise<Result<{ filled: number; skipped: number }>> {
    const today = moscowDateKey(now);
    const period = this.checkPeriod(dto.from, dto.to, today);
    if (period.isFailure) return Result.fail(period.error!);

    const presets = await this.plan.getPresets();
    if (presets.isFailure) return storageFailure("Failed to get menu presets", presets.error);
    const chosen = dto.presetIds.map((id) => presets.value.find((preset) => preset.id === id));
    if (chosen.length === 0 || chosen.includes(undefined)) return Result.fail(PRESET_NOT_FOUND);

    const starts = weeksBetween(dto.from, dto.to);
    const weeks = await this.list(dto.from, starts.length);
    if (weeks.isFailure) return Result.fail(weeks.error!);

    const plans = weeks.value.flatMap((week, index): WeekPlan[] => {
      const { id, items } = chosen[index % chosen.length]!;
      if (week.isCustomized && !dto.overwrite) return [];
      return [{ weekStart: week.weekStart, presetId: id, isCustomized: false, items }];
    });
    const filled = await this.fill(plans, today);
    if (filled.isFailure) return Result.fail(filled.error!);
    return Result.ok({ filled: plans.length, skipped: starts.length - plans.length });
  }

  private checkPeriod(from: string, to: string, today: string): Result<void> {
    const current = mondayOf(today);
    if (from < current) return Result.fail(WEEK_IS_PAST);
    return weeksBetween(current, to).length > MAX_WEEKS_AHEAD + 1 ? Result.fail(TOO_FAR_AHEAD) : Result.ok();
  }

  private async fill(plans: WeekPlan[], today: string): Promise<Result<void>> {
    const result = await this.plan.fillWeeks(plans, today);
    return result.isFailure ? repositoryFailure("Failed to fill canteen weeks", result.error, [UNKNOWN_DISH]) : result;
  }
}
