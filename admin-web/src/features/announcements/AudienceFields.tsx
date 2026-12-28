import { useId } from "react";
import { useLanguage } from "../../context/LanguageContext";
import { audienceSummary, roleName, ROLES, type Audience } from "./audience";

interface AudienceFieldsProps {
  value: Audience;
  classes: string[];
  /** Самая ранняя дата окончания; при правке не задаётся, чтобы истёкшее можно было сохранить. */
  minDate?: string;
  onChange: (value: Audience) => void;
}

const toggle = (list: string[], item: string) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

export function AudienceFields({ value, classes, minDate, onChange }: AudienceFieldsProps) {
  const { language } = useLanguage();
  const dateId = useId();
  const en = language === "en";
  // выбранный раньше класс остаётся в списке, даже если в нём больше нет учеников
  const options = [...new Set([...classes, ...value.classes])];

  const chip = (key: string, label: string, checked: boolean, flip: () => void) => (
    <label key={key} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
      <input type="checkbox" checked={checked} onChange={flip} className="accent-primary" />
      {label}
    </label>
  );

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
          {en ? "Audience" : "Кто видит"}
        </legend>
        <p className="text-xs text-secondary mb-2" aria-live="polite">
          {value.roles.length || value.classes.length
            ? `${en ? "Visible to" : "Увидят"}: ${audienceSummary(value.roles, value.classes, language)}`
            : en ? "Visible to everyone" : "Увидят все"}
        </p>
        <div className="flex flex-wrap gap-2">
          {ROLES.map((role) => chip(role, roleName(role, language), value.roles.includes(role),
            () => onChange({ ...value, roles: toggle(value.roles, role) })))}
        </div>
        {options.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2 max-h-28 overflow-y-auto" role="group" aria-label={en ? "Classes" : "Классы"}>
            {options.map((name) => chip(name, name, value.classes.includes(name),
              () => onChange({ ...value, classes: toggle(value.classes, name) })))}
          </div>
        )}
      </fieldset>
      <div>
        <label htmlFor={dateId} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
          {en ? "Show until (inclusive)" : "Показывать до (включительно)"}
        </label>
        <input
          id={dateId}
          type="date"
          min={minDate}
          value={value.expiresOn}
          onChange={(e) => onChange({ ...value, expiresOn: e.target.value })}
          className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
        />
      </div>
    </div>
  );
}
