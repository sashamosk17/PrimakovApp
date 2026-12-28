import { useCallback, useEffect, useState } from "react";
import { menuImportApi } from "../../api/importApi";
import { schoolDate } from "../../api/snapshot";
import { ExcelImportDialog } from "../../components/ExcelImportDialog";
import { Icon } from "../../components/ui/Icon";
import { useLanguage } from "../../context/LanguageContext";
import type { Dish, MenuPreset } from "../../types";
import { AssignDialog } from "./AssignDialog";
import { canteenApi, canteenError } from "./api";
import { CalendarTab } from "./CalendarTab";
import { createDemoApi } from "./demoApi";
import { DishesTab } from "./DishesTab";
import { PresetsTab } from "./PresetsTab";
import { ALERT, SECONDARY } from "../../components/ui/styles";
import { mondayOf } from "./week";

const TABS = ["calendar", "dishes", "presets"] as const;

/** Столовая: календарь недель, список блюд и готовые меню (BE-290…BE-293). */
export function CanteenView({ isDemoMode }: { isDemoMode: boolean }) {
  const { t } = useLanguage();
  const [api] = useState(() => (isDemoMode ? createDemoApi() : canteenApi));
  const [tab, setTab] = useState<(typeof TABS)[number]>("calendar");
  const [lists, setLists] = useState<{ dishes: Dish[]; presets: MenuPreset[] }>();
  const [error, setError] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  /** Растёт после импорта: календарь перечитывает недели. */
  const [version, setVersion] = useState(0);

  const reload = useCallback(async () => {
    setError("");
    try {
      const [dishes, presets] = await Promise.all([api.getDishes(), api.getPresets()]);
      setLists({ dishes, presets });
    } catch (failure) {
      setError(canteenError(failure, t));
    }
  }, [api, t]);
  useEffect(() => { void reload(); }, [reload]);

  const openTab = (next: typeof tab) => {
    if (next === tab || (isDirty && !confirm(t("canteen.discard")))) return;
    setIsDirty(false);
    setTab(next);
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight flex items-center gap-3">
            <Icon className="text-primary text-3xl" name="restaurant_menu" />
            {t("canteen.title")}
          </h3>
          <p className="text-xs text-secondary mt-1">{t("canteen.subtitle")}</p>
        </div>
        {!isDemoMode && (
          <button type="button" disabled={isDirty} onClick={() => setIsImportOpen(true)} className={SECONDARY}>{t("canteen.import")}</button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map(id => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => openTab(id)}
            className="px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer text-slate-700 hover:bg-slate-100 aria-pressed:bg-primary aria-pressed:text-white">
            {t(`canteen.tab.${id}`)}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className={`${ALERT} flex flex-wrap items-center justify-between gap-2`}>
          {error}
          <button type="button" onClick={() => void reload()} className={SECONDARY}>{t("canteen.retry")}</button>
        </div>
      )}
      {!lists && !error && <p role="status" className="py-12 text-center text-xs text-slate-600">{t("canteen.loading")}</p>}
      {lists && tab === "calendar" && <CalendarTab key={version} api={api} {...lists} isDirty={isDirty} onDirtyChange={setIsDirty} />}
      {lists && tab === "dishes" && <DishesTab api={api} dishes={lists.dishes} onChanged={reload} />}
      {lists && tab === "presets" && (
        <PresetsTab api={api} {...lists} isDirty={isDirty} onDirtyChange={setIsDirty} onChanged={reload} onAssign={() => setIsAssigning(true)} />
      )}

      {isAssigning && lists && (
        <AssignDialog api={api} presets={lists.presets} weekStart={mondayOf(schoolDate())}
          onAssigned={() => setTab("calendar")} onClose={() => setIsAssigning(false)} />
      )}
      {isImportOpen && (
        <ExcelImportDialog
          title={t("canteen.importTitle")}
          templateName="canteen-menu-template.xlsx"
          api={menuImportApi}
          describeResult={({ created, skipped }) => `${t("canteen.importDone")}: ${created}. ${t("canteen.importSkipped")}: ${skipped}.`}
          onImported={() => { void reload(); setVersion(old => old + 1); }}
          onClose={() => setIsImportOpen(false)}
        />
      )}
    </div>
  );
}
