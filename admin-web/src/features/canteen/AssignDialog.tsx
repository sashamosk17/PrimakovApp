import { useId, useState } from "react";
import { schoolDate } from "../../api/snapshot";
import { Dialog } from "../../components/ui/Dialog";
import { Field } from "../../components/ui/Field";
import { useLanguage } from "../../context/LanguageContext";
import { useToast } from "../../context/ToastContext";
import type { MenuPreset } from "../../types";
import { canteenError, type CanteenApi } from "./api";
import { ALERT, INPUT, PRIMARY, SECONDARY } from "../../components/ui/styles";
import { addDays, mondayOf, weekLabel } from "./week";

/** Предел сервера: на столько недель вперёд заполняется календарь. */
const WEEKS_AHEAD = 60;

interface Props {
  api: CanteenApi;
  presets: MenuPreset[];
  /** Неделя, с которой открыли окно. */
  weekStart: string;
  onAssigned: () => void;
  onClose: () => void;
}

/** «Добавить меню»: одно готовое меню на неделю или несколько по очереди на период. */
export function AssignDialog({ api, presets, weekStart, onAssigned, onClose }: Props) {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const titleId = useId();
  const current = mondayOf(schoolDate());
  const start = weekStart < current ? current : weekStart;
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(start);
  /** По порядку выбора: в нём меню и чередуются. */
  const [chosen, setChosen] = useState<string[]>([]);
  const [overwrite, setOverwrite] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const weeks = Array.from({ length: WEEKS_AHEAD + 1 }, (_, index) => addDays(current, index * 7));

  const submit = async () => {
    setIsSaving(true);
    setError("");
    try {
      const { filled, skipped } = await api.assign({ from, to, presetIds: chosen, overwrite });
      showToast(`${t("canteen.weeksFilled")}: ${filled}.${skipped ? ` ${t("canteen.weeksSkipped")}: ${skipped}.` : ""}`, "success");
      onAssigned();
      onClose();
    } catch (failure) {
      setError(canteenError(failure, t));
      setIsSaving(false);
    }
  };
  const options = (list: string[]) => list.map(week => <option key={week} value={week}>{weekLabel(week, language)}</option>);

  return (
    <Dialog titleId={titleId} onDismiss={() => { if (!isSaving) onClose(); }}>
      <form onSubmit={event => { event.preventDefault(); void submit(); }} className="glass-modal rounded-3xl p-4 sm:p-6 w-[30rem] max-w-full space-y-4">
        <h3 id={titleId} className="font-bold text-base text-slate-800">{t("canteen.addMenu")}</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={t("canteen.fromWeek")}>
            <select value={from} className={INPUT}
              onChange={event => { setFrom(event.target.value); if (event.target.value > to) setTo(event.target.value); }}>
              {options(weeks)}
            </select>
          </Field>
          <Field label={t("canteen.toWeek")}>
            <select value={to} onChange={event => setTo(event.target.value)} className={INPUT}>{options(weeks.filter(week => week >= from))}</select>
          </Field>
        </div>
        <fieldset>
          <legend className="text-[11px] font-bold text-slate-600 uppercase mb-2">{t("canteen.presetsInOrder")}</legend>
          {presets.length === 0 && <p className="text-xs text-slate-600">{t("canteen.noPresets")}</p>}
          <div className="space-y-1 max-h-[30dvh] overflow-y-auto">
            {presets.map(({ id, name }) => (
              <label key={id} className="flex items-center gap-3 p-2.5 rounded-xl text-sm cursor-pointer hover:bg-slate-50 has-checked:bg-primary-light/50">
                <input type="checkbox" checked={chosen.includes(id)} className="w-4 h-4 accent-primary"
                  onChange={() => setChosen(ids => (ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id]))} />
                <span className="grow min-w-0 wrap-break-word">{name}</span>
                {chosen.includes(id) && <span className="text-xs font-bold text-primary">{chosen.indexOf(id) + 1}</span>}
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-600 mt-2">{t("canteen.orderHint")}</p>
        </fieldset>
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input type="checkbox" checked={overwrite} onChange={event => setOverwrite(event.target.checked)} className="w-4 h-4 accent-primary" />
          {t("canteen.overwrite")}
        </label>
        <p className="text-xs text-slate-600">{t("canteen.pastKept")}</p>
        {error && <p role="alert" className={ALERT}>{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={isSaving} onClick={onClose} className={SECONDARY}>{t("canteen.cancel")}</button>
          <button type="submit" disabled={isSaving || chosen.length === 0} className={PRIMARY}>{t(isSaving ? "canteen.saving" : "canteen.assign")}</button>
        </div>
      </form>
    </Dialog>
  );
}
