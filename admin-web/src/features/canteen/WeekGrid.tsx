import { Icon } from "../../components/ui/Icon";
import { useLanguage } from "../../context/LanguageContext";
import type { MealType } from "../../types";
import { addDays, DAYS, dayLabel, MEALS, weekdayLabel } from "./week";

export interface GridItem { day: number; mealType: MealType; dishId: string | null; name: string }

interface Props {
  items: GridItem[];
  /** Понедельник; без него (готовое меню) — только дни недели. */
  weekStart?: string;
  today?: string;
  /** Без него таблица только для чтения; прошедшие дни не правятся. */
  onPick?: (day: number, mealType: MealType) => void;
  onRemove?: (item: GridItem) => void;
}

/** Неделя: дни — колонки, приёмы пищи — строки. На узком экране дни идут друг под другом. */
export function WeekGrid({ items, weekStart, today, onPick, onRemove }: Props) {
  const { t, language } = useLanguage();
  const dateOf = (day: number) => (weekStart ? addDays(weekStart, day - 1) : undefined);

  return (
    <div className="@container">
      <div className="space-y-4 @3xl:space-y-0 @3xl:grid @3xl:grid-cols-[5.5rem_repeat(7,minmax(0,1fr))] @3xl:grid-rows-[auto_repeat(4,auto)] @3xl:grid-flow-col gap-1.5">
        <div className="hidden @3xl:grid grid-rows-subgrid row-span-5" aria-hidden="true">
          <span />
          {MEALS.map(({ type, icon, time }) => (
            <div key={type} className="p-2 text-slate-700">
              <Icon className="text-primary text-lg" name={icon} />
              <span className="block text-xs font-bold">{t(`canteen.${type.toLowerCase()}`)}</span>
              <span className="block text-[11px] text-slate-500">{time}</span>
            </div>
          ))}
        </div>
        {DAYS.map(day => {
          const date = dateOf(day);
          const isToday = date !== undefined && date === today;
          const isPast = date !== undefined && today !== undefined && date < today;
          return (
            <section key={day} aria-label={weekdayLabel(day, language, "long")}
              className={`space-y-1.5 @3xl:space-y-0 @3xl:grid grid-rows-subgrid row-span-5 min-w-0 ${isPast ? "opacity-70" : ""}`}>
              <h4 className={`px-2 py-1.5 rounded-xl text-xs font-bold capitalize ${isToday ? "bg-primary text-white" : "text-slate-700"}`}>
                {weekdayLabel(day, language)}
                {date && <span className="ml-1 @3xl:ml-0 @3xl:block font-medium normal-case">{dayLabel(date, language)}</span>}
              </h4>
              {MEALS.map(({ type }) => {
                const meal = items.filter(item => item.day === day && item.mealType === type);
                const mealName = t(`canteen.${type.toLowerCase()}`);
                const isEditable = onPick && !isPast;
                return (
                  <div key={type} className={`p-2 rounded-xl min-w-0 ${type === "LUNCH" ? "bg-primary-light/50" : "bg-slate-50"}`}>
                    <h5 className="@3xl:sr-only text-[11px] font-bold text-slate-600 mb-1">{mealName}</h5>
                    <ul className="space-y-1">
                      {meal.map((item, index) => (
                        <li key={item.dishId ?? index} lang="ru" className="text-xs text-slate-800 hyphens-auto wrap-break-word">
                          {isEditable && onRemove && (
                            <button type="button" onClick={() => onRemove(item)} aria-label={`${t("canteen.removeFromMenu")}: ${item.name}`}
                              className="float-right -mt-1 -mr-1 p-1 rounded-lg text-slate-600 hover:bg-red-100 hover:text-red-700 cursor-pointer">
                              <Icon className="text-sm" name="close" />
                            </button>
                          )}
                          {item.name}
                          </li>
                      ))}
                    </ul>
                    {meal.length === 0 && !isEditable && <span className="text-xs text-slate-500">—</span>}
                    {isEditable && (
                      <button type="button" onClick={() => onPick(day, type)}
                        aria-label={`${t("canteen.pickDishes")}: ${weekdayLabel(day, language, "long")}, ${mealName}`}
                        className="mt-1 py-1 text-xs font-bold text-primary hover:underline cursor-pointer">
                        + {t("canteen.dish")}
                      </button>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
