import {
  CanteenWeek, ICanteenPlanRepository, MenuPreset, PlanItem, PRESET_NAME_TAKEN, UNKNOWN_DISH, WeekPlan,
} from "../../../domain/repositories/ICanteenPlanRepository";
import { MealType } from "../../../domain/repositories/ICanteenMenuRepository";
import { Result } from "../../../shared/Result";

const DAY_MS = 24 * 60 * 60 * 1000;
const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

export class MockCanteenPlanRepository implements ICanteenPlanRepository {
  private presets: MenuPreset[] = [];
  private weeks = new Map<string, WeekPlan>();

  /** `dishes` — названия по id. */
  constructor(private readonly dishes: Record<string, string> = {}) {}

  private hasUnknown(items: PlanItem[]): boolean {
    return items.some(({ dishId }) => !(dishId in this.dishes));
  }

  async getPresets(): Promise<Result<MenuPreset[]>> {
    return Result.ok([...this.presets]);
  }

  async savePreset(preset: MenuPreset): Promise<Result<void>> {
    const { id, name, items } = preset;
    if (this.hasUnknown(items)) return Result.fail(UNKNOWN_DISH);
    if (this.presets.some((other) => other.id !== id && other.name.toLowerCase() === name.toLowerCase())) {
      return Result.fail(PRESET_NAME_TAKEN);
    }
    const exists = this.presets.some((other) => other.id === id);
    this.presets = exists ? this.presets.map((other) => (other.id === id ? preset : other)) : [...this.presets, preset];
    return Result.ok();
  }

  async deletePreset(id: string): Promise<Result<boolean>> {
    if (!this.presets.some((preset) => preset.id === id)) return Result.ok(false);
    this.presets = this.presets.filter((preset) => preset.id !== id);
    for (const [start, week] of this.weeks) {
      if (week.presetId === id) this.weeks.set(start, { ...week, presetId: null, isCustomized: true });
    }
    return Result.ok(true);
  }

  async getWeeks(from: string, count: number): Promise<Result<CanteenWeek[]>> {
    return Result.ok(
      Array.from({ length: count }, (_, index) => {
        const weekStart = plusDays(from, index * 7);
        const { presetId, isCustomized, items } = this.weeks.get(weekStart) ?? { presetId: null, isCustomized: false, items: [] };
        return {
          weekStart, presetId, isCustomized,
          items: items.map((item) => ({ ...item, name: this.dishes[item.dishId], nameEn: null })),
        };
      })
    );
  }

  async addItem(date: string, mealType: MealType, dishId: string): Promise<Result<{ id: string }>> {
    const day = ((new Date(date).getUTCDay() + 6) % 7) + 1;
    const weekStart = plusDays(date, 1 - day);
    const week = this.weeks.get(weekStart) ?? { weekStart, presetId: null, items: [] };
    this.weeks.set(weekStart, { ...week, isCustomized: true, items: [...week.items, { day, mealType, dishId }] });
    return Result.ok({ id: `${date}-${mealType}-${dishId}` });
  }

  async fillWeeks(weeks: WeekPlan[], today: string): Promise<Result<void>> {
    if (weeks.some(({ items }) => this.hasUnknown(items))) return Result.fail(UNKNOWN_DISH);
    for (const week of weeks) {
      const isPast = ({ day }: PlanItem) => plusDays(week.weekStart, day - 1) < today;
      const kept = (this.weeks.get(week.weekStart)?.items ?? []).filter(isPast);
      const items = [...kept, ...week.items.filter((item) => !isPast(item))];
      if (week.isCustomized && items.length === 0) this.weeks.delete(week.weekStart);
      else this.weeks.set(week.weekStart, { ...week, items });
    }
    return Result.ok();
  }
}
