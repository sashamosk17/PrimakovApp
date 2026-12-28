import { useState } from "react";
import { Field } from "../../components/ui/Field";
import { Icon } from "../../components/ui/Icon";
import { useLanguage } from "../../context/LanguageContext";
import { useToast } from "../../context/ToastContext";
import type { Dish, MenuPreset } from "../../types";
import { canteenError, type CanteenApi, type PresetInput } from "./api";
import { MenuEditor } from "./MenuEditor";
import { ALERT, DANGER, INPUT, PRIMARY, SECONDARY } from "../../components/ui/styles";

interface Props {
  api: CanteenApi;
  dishes: Dish[];
  presets: MenuPreset[];
  isDirty: boolean;
  onDirtyChange: (isDirty: boolean) => void;
  onChanged: () => Promise<void>;
  onAssign: () => void;
}

export function PresetsTab({ api, dishes, presets, isDirty, onDirtyChange, onChanged, onAssign }: Props) {
  const { t } = useLanguage();
  const { showToast } = useToast();
  /** undefined — новое меню. */
  const [selectedId, setSelectedId] = useState<string | undefined>(presets[0]?.id);
  const [draft, setDraft] = useState<PresetInput>(presets[0] ?? { name: "", items: [] });
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  const open = (preset?: MenuPreset) => {
    if (isDirty && !confirm(t("canteen.discard"))) return;
    setSelectedId(preset?.id);
    setDraft(preset ?? { name: "", items: [] });
    setError("");
    onDirtyChange(false);
  };
  const change = (patch: Partial<PresetInput>) => {
    setDraft(old => ({ ...old, ...patch }));
    onDirtyChange(true);
  };
  const run = async (work: () => Promise<void>) => {
    setIsBusy(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      setError(canteenError(failure, t));
    } finally {
      setIsBusy(false);
    }
  };

  const save = () => run(async () => {
    const name = draft.name.trim();
    if (!name) return setError(t("canteen.presetNameRequired"));
    setSelectedId(await api.savePreset(selectedId, { name, items: draft.items }));
    onDirtyChange(false);
    showToast(t("canteen.presetSaved"), "success");
    await onChanged();
  });
  const remove = (id: string) => {
    if (!confirm(`${t("canteen.confirmDeletePreset")}\n\n${draft.name}`)) return;
    void run(async () => {
      await api.removePreset(id);
      const next = presets.find(preset => preset.id !== id);
      setSelectedId(next?.id);
      setDraft(next ?? { name: "", items: [] });
      onDirtyChange(false);
      await onChanged();
    });
  };

  return (
    <div className="flex flex-col xl:flex-row gap-5">
      <div className="xl:w-56 shrink-0 space-y-2">
        <ul className="flex flex-wrap xl:flex-col gap-2">
          {presets.map(preset => (
            <li key={preset.id}>
              <button type="button" disabled={isBusy} aria-pressed={preset.id === selectedId} onClick={() => open(preset)}
                className="w-full text-left px-4 py-3 rounded-xl text-xs font-bold cursor-pointer bg-surface-container-lowest border border-slate-100 text-slate-700 hover:bg-slate-50 aria-pressed:bg-primary-light aria-pressed:text-primary wrap-break-word">
                {preset.name}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" disabled={isBusy} onClick={() => open()} className={`${SECONDARY} w-full`}>
          <Icon className="text-base" name="add" />{t("canteen.newPreset")}
        </button>
        <button type="button" disabled={isBusy || isDirty || presets.length === 0} onClick={onAssign} className={`${SECONDARY} w-full`}>
          {t("canteen.assignToWeeks")}
        </button>
      </div>

      <div className="grow min-w-0 bg-surface-container-lowest rounded-3xl border border-slate-100 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grow max-w-sm">
            <Field label={t("canteen.presetName")}>
              <input maxLength={100} value={draft.name} onChange={event => change({ name: event.target.value })} className={INPUT} />
            </Field>
          </div>
          <div className="flex gap-2 ml-auto">
            {selectedId && <button type="button" disabled={isBusy} onClick={() => remove(selectedId)} className={DANGER}>{t("canteen.deletePreset")}</button>}
            <button type="button" disabled={isBusy || !isDirty} onClick={() => void save()} className={PRIMARY}>
              {t(isBusy ? "canteen.saving" : "canteen.save")}
            </button>
          </div>
        </div>
        {error && <p role="alert" className={ALERT}>{error}</p>}
        {selectedId && <p className="text-xs text-slate-600">{t("canteen.presetHint")}</p>}
        <MenuEditor items={draft.items} dishes={dishes} onChange={items => change({ items })} />
      </div>
    </div>
  );
}
