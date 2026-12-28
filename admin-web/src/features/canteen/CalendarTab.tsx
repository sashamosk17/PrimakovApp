import { useCallback, useEffect, useState } from "react";
import { latest, schoolDate } from "../../api/snapshot";
import { Icon } from "../../components/ui/Icon";
import { useLanguage } from "../../context/LanguageContext";
import { useToast } from "../../context/ToastContext";
import type { CanteenWeek, Dish, MenuPreset, PlanItem } from "../../types";
import { AssignDialog } from "./AssignDialog";
import { canteenError, type CanteenApi } from "./api";
import { MenuEditor } from "./MenuEditor";
import { ALERT, PRIMARY, SECONDARY } from "../../components/ui/styles";
import { addDays, mondayOf, weekLabel } from "./week";
import { WeekGrid } from "./WeekGrid";

const PAGE = 6;
/** Больше сервер за один запрос не отдаёт. */
const MAX_WEEKS = 26;

interface Props {
  api: CanteenApi;
  dishes: Dish[];
  presets: MenuPreset[];
  isDirty: boolean;
  onDirtyChange: (isDirty: boolean) => void;
}

export function CalendarTab({ api, dishes, presets, isDirty, onDirtyChange }: Props) {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const today = schoolDate();
  const [range, setRange] = useState({ from: mondayOf(today), count: PAGE });
  const [weeks, setWeeks] = useState<CanteenWeek[]>();
  const [selected, setSelected] = useState(mondayOf(today));
  const [draft, setDraft] = useState<PlanItem[]>();
  const [isSaving, setIsSaving] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [error, setError] = useState("");
  const [nextRequest] = useState(latest);

  const load = useCallback(async () => {
    const isCurrent = nextRequest();
    setError("");
    try {
      const loaded = await api.getWeeks(range.from, range.count);
      if (isCurrent()) setWeeks(loaded);
    } catch (failure) {
      if (!isCurrent()) return;
      // Старое меню рядом с ошибкой приняли бы за действующее
      setWeeks(undefined);
      setError(canteenError(failure, t));
    }
  }, [api, nextRequest, range, t]);
  useEffect(() => { void load(); }, [load]);

  const week = weeks?.find(({ weekStart }) => weekStart === selected);
  const isPastWeek = selected < mondayOf(today);
  const nameOf = (id: string | null) => presets.find(preset => preset.id === id)?.name;
  const statusOf = ({ presetId, isCustomized, items }: CanteenWeek) => {
    const name = nameOf(presetId);
    if (items.length === 0 && !name) return t("canteen.noWeekMenu");
    if (!name) return t("canteen.ownMenu");
    return isCustomized ? `${name} · ${t("canteen.changed")}` : name;
  };
  const stopEditing = () => {
    setDraft(undefined);
    onDirtyChange(false);
  };

  const save = async (items: PlanItem[]) => {
    setIsSaving(true);
    setError("");
    try {
      await api.saveWeek(selected, items);
      stopEditing();
      showToast(t("canteen.weekSaved"), "success");
      await load();
    } catch (failure) {
      setError(canteenError(failure, t));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col xl:flex-row gap-5">
      <nav aria-label={t("canteen.weeks")} className="xl:w-52 shrink-0 space-y-2">
        <button type="button" disabled={!!draft || range.count + 4 > MAX_WEEKS} className={`${SECONDARY} w-full`}
          onClick={() => setRange(({ from, count }) => ({ from: addDays(from, -28), count: count + 4 }))}>
          {t("canteen.earlier")}
        </button>
        <ul className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-1 gap-2">
          {weeks?.map(item => (
            <li key={item.weekStart}>
              <button type="button" disabled={!!draft} aria-pressed={item.weekStart === selected} onClick={() => setSelected(item.weekStart)}
                className="group w-full h-full text-left px-3 py-2.5 rounded-xl cursor-pointer bg-surface-container-lowest border border-slate-100 hover:bg-slate-50 aria-pressed:bg-primary-light disabled:cursor-default disabled:opacity-60">
                <span className="block text-xs font-bold text-slate-800 group-aria-pressed:text-primary">{weekLabel(item.weekStart, language)}</span>
                <span className="block text-[11px] text-slate-600 wrap-break-word">{statusOf(item)}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" disabled={!!draft || range.count + PAGE > MAX_WEEKS} className={`${SECONDARY} w-full`}
          onClick={() => setRange(({ from, count }) => ({ from, count: count + PAGE }))}>
          {t("canteen.showMore")}
        </button>
      </nav>

      <div className="grow min-w-0 bg-surface-container-lowest rounded-3xl border border-slate-100 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-lg font-extrabold font-display text-slate-800">{weekLabel(selected, language)}</h4>
            {week && <p className="text-xs text-slate-600">{statusOf(week)}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {draft ? (
              <>
                <button type="button" disabled={isSaving} className={SECONDARY}
                  onClick={() => { if (!isDirty || confirm(t("canteen.discard"))) stopEditing(); }}>
                  {t("canteen.cancel")}
                </button>
                <button type="button" disabled={isSaving || !isDirty} onClick={() => void save(draft)} className={PRIMARY}>
                  {t(isSaving ? "canteen.saving" : "canteen.save")}
                </button>
              </>
            ) : week && !isPastWeek && (
              <>
                <button type="button" className={SECONDARY}
                  onClick={() => setDraft(week.items.flatMap(({ day, mealType, dishId }) => (dishId ? [{ day, mealType, dishId }] : [])))}>
                  <Icon className="text-base" name="edit" />{t("canteen.edit")}
                </button>
                <button type="button" onClick={() => setIsAssigning(true)} className={PRIMARY}>
                  <Icon className="text-base" name="add" />{t("canteen.addMenu")}
                </button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className={`${ALERT} flex flex-wrap items-center justify-between gap-2`}>
            {error}
            {!weeks && <button type="button" onClick={() => void load()} className={SECONDARY}>{t("canteen.retry")}</button>}
          </div>
        )}
        {!weeks && !error && <p role="status" className="py-12 text-center text-xs text-slate-600">{t("canteen.loading")}</p>}
        {draft && <p className="text-xs text-slate-600">{t("canteen.weekHint")}</p>}
        {week && (draft ? (
          <MenuEditor
            items={draft}
            dishes={dishes}
            names={new Map(week.items.flatMap(({ dishId, name }) => (dishId ? [[dishId, name] as const] : [])))}
            weekStart={selected}
            today={today}
            onChange={items => { setDraft(items); onDirtyChange(true); }}
          />
        ) : (
          <WeekGrid items={week.items} weekStart={selected} today={today} />
        ))}
      </div>

      {isAssigning && (
        <AssignDialog api={api} presets={presets} weekStart={selected} onAssigned={() => void load()} onClose={() => setIsAssigning(false)} />
      )}
    </div>
  );
}
