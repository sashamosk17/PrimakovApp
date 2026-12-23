import { useLanguage } from "../context/LanguageContext";

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** «Живёт в пансионе»: показывается только для роли STUDENT, иначе сервер отвечает 400 (BE-259). */
export function BoardingCheckbox({ checked, onChange }: Props) {
  const { language } = useLanguage();
  return (
    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
      <input name="isBoarding" type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      {language === "en" ? "Lives in boarding house" : "Живёт в пансионе"}
    </label>
  );
}
