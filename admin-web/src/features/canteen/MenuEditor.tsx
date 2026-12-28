import { useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import type { Dish, MealType, PlanItem } from "../../types";
import { DishPickerDialog } from "./DishPickerDialog";
import { setMeal, weekdayLabel } from "./week";
import { WeekGrid } from "./WeekGrid";

interface Props {
  items: PlanItem[];
  dishes: Dish[];
  /** Названия блюд, которых в списке уже нет. */
  names?: Map<string, string>;
  weekStart?: string;
  today?: string;
  onChange: (items: PlanItem[]) => void;
}

/** Правка недели: одна и та же для календаря и готового меню. */
export function MenuEditor({ items, dishes, names, weekStart, today, onChange }: Props) {
  const { t, language } = useLanguage();
  const [picking, setPicking] = useState<{ day: number; mealType: MealType }>();
  const nameOf = (id: string) => dishes.find(dish => dish.id === id)?.name ?? names?.get(id) ?? "—";
  const idsOf = (day: number, mealType: MealType) =>
    items.filter(item => item.day === day && item.mealType === mealType).map(({ dishId }) => dishId);

  return (
    <>
      <WeekGrid
        items={items.map(item => ({ ...item, name: nameOf(item.dishId) }))}
        weekStart={weekStart}
        today={today}
        onPick={(day, mealType) => setPicking({ day, mealType })}
        onRemove={({ day, mealType, dishId }) =>
          onChange(setMeal(items, day, mealType, idsOf(day, mealType).filter(id => id !== dishId)))}
      />
      {picking && (
        <DishPickerDialog
          place={`${weekdayLabel(picking.day, language, "long")}, ${t(`canteen.${picking.mealType.toLowerCase()}`).toLowerCase()}`}
          dishes={dishes}
          selected={idsOf(picking.day, picking.mealType)}
          onDone={ids => {
            onChange(setMeal(items, picking.day, picking.mealType, ids));
            setPicking(undefined);
          }}
          onClose={() => setPicking(undefined)}
        />
      )}
    </>
  );
}
