import { schoolDate } from "../../api/snapshot";
import type { CanteenWeek, Dish, MealType, MenuPreset, PlanItem } from "../../types";
import type { CanteenApi } from "./api";
import { addDays, mondayOf } from "./week";

const dish = (id: string, name: string, nameEn: string, category: string, calories: number, price: number, allergens: string[] = []): Dish => ({
  id, name, nameEn, category, calories, price, allergens, description: null, descriptionEn: null, protein: null, carbs: null,
  fat: null, weight: 200, imageUrl: null, isVegetarian: false, isVegan: false,
});

const DISHES: Dish[] = [
  dish("oatmeal", "Овсяная каша с ягодами", "Oatmeal with berries", "Каши и завтраки", 260, 130, ["молоко", "глютен"]),
  dish("omelette", "Омлет с сыром", "Cheese omelette", "Каши и завтраки", 310, 160, ["яйца", "молоко"]),
  dish("borscht", "Борщ со сметаной", "Borscht with sour cream", "Супы", 240, 180, ["молоко", "сельдерей"]),
  dish("chicken", "Куриное филе на гриле", "Grilled chicken fillet", "Горячие блюда", 280, 260),
  dish("fish", "Рыба с овощами", "Fish with vegetables", "Горячие блюда", 230, 280, ["рыба"]),
  dish("cheesecakes", "Сырники", "Curd fritters", "Выпечка и десерты", 320, 150, ["молоко", "яйца", "глютен"]),
];

const plan = (meals: [MealType, string[]][]): PlanItem[] =>
  [1, 2, 3, 4, 5].flatMap(day => meals.map(([mealType, ids]) => ({ day, mealType, dishId: ids[day % ids.length] })));

type StoredWeek = { presetId: string | null; isCustomized: boolean; items: PlanItem[] };

/** Столовая без сервера: изменения живут, пока открыта вкладка. */
export function createDemoApi(): CanteenApi {
  let dishes = DISHES;
  let presets: MenuPreset[] = [
    { id: "menu-1", name: "Меню 1", items: plan([["BREAKFAST", ["oatmeal", "omelette"]], ["LUNCH", ["borscht", "chicken"]], ["SNACK", ["cheesecakes"]]]) },
    { id: "menu-2", name: "Меню 2", items: plan([["BREAKFAST", ["omelette"]], ["LUNCH", ["fish", "borscht"]], ["DINNER", ["chicken"]]]) },
  ];
  const today = schoolDate();
  const weeks = new Map<string, StoredWeek>([
    [mondayOf(today), { presetId: "menu-1", isCustomized: false, items: presets[0].items }],
  ]);
  let created = 0;
  const newId = () => `demo-${++created}`;
  const fill = (start: string, week: StoredWeek) => {
    const isPast = ({ day }: PlanItem) => addDays(start, day - 1) < today;
    const kept = (weeks.get(start)?.items ?? []).filter(isPast);
    weeks.set(start, { ...week, items: [...kept, ...week.items.filter(item => !isPast(item))] });
  };

  return {
    getDishes: async () => dishes,
    saveDish: async (id, input) => {
      dishes = id ? dishes.map(old => (old.id === id ? { ...input, id } : old)) : [...dishes, { ...input, id: newId() }];
    },
    removeDish: async id => {
      dishes = dishes.filter(old => old.id !== id);
      presets = presets.map(preset => ({ ...preset, items: preset.items.filter(item => item.dishId !== id) }));
    },
    getPresets: async () => presets,
    savePreset: async (id, input) => {
      const preset = { ...input, id: id ?? newId() };
      presets = id ? presets.map(old => (old.id === id ? preset : old)) : [...presets, preset];
      for (const [start, week] of weeks) {
        if (week.presetId === id && !week.isCustomized && start >= mondayOf(today)) fill(start, { ...week, items: input.items });
      }
      return preset.id;
    },
    removePreset: async id => {
      presets = presets.filter(old => old.id !== id);
      for (const [start, week] of weeks) {
        if (week.presetId === id) weeks.set(start, { ...week, presetId: null, isCustomized: true });
      }
    },
    getWeeks: async (from, count) => Array.from({ length: count }, (_, index): CanteenWeek => {
      const weekStart = addDays(from, index * 7);
      const { items, ...week } = weeks.get(weekStart) ?? { presetId: null, isCustomized: false, items: [] };
      return {
        weekStart, ...week,
        items: items.map(item => {
          const found = dishes.find(({ id }) => id === item.dishId);
          return { ...item, name: found?.name ?? "—", nameEn: found?.nameEn ?? null };
        }),
      };
    }),
    saveWeek: async (weekStart, items) =>
      fill(weekStart, { presetId: weeks.get(weekStart)?.presetId ?? null, isCustomized: true, items }),
    assign: async ({ from, to, presetIds, overwrite }) => {
      const result = { filled: 0, skipped: 0 };
      for (let start = from, index = 0; start <= to; start = addDays(start, 7), index++) {
        if (weeks.get(start)?.isCustomized && !overwrite) {
          result.skipped++;
          continue;
        }
        const preset = presets.find(({ id }) => id === presetIds[index % presetIds.length]);
        fill(start, { presetId: preset?.id ?? null, isCustomized: false, items: preset?.items ?? [] });
        result.filled++;
      }
      return result;
    },
  };
}
