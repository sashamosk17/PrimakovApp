import { useId, useState, type FormEvent } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { Field } from "../../components/ui/Field";
import { useLanguage } from "../../context/LanguageContext";
import type { Dish, DishInput } from "../../types";
import { canteenError } from "./api";
import { PhotoField } from "./PhotoField";
import { ALERT, INPUT, PRIMARY, SECONDARY } from "../../components/ui/styles";

const ALLERGENS = ["глютен", "молоко", "яйца", "орехи", "рыба", "соя", "морепродукты", "сельдерей"];
const CATEGORIES = [
  "Каши и завтраки", "Супы", "Горячие блюда", "Гарниры", "Салаты", "Напитки", "Выпечка и десерты", "Закуски",
];
/** Пределы и шаг колонок таблицы dishes. */
const NUMBERS = [
  { key: "calories", max: 100000, step: 1 },
  { key: "protein", max: 999.9, step: 0.1 },
  { key: "fat", max: 999.9, step: 0.1 },
  { key: "carbs", max: 999.9, step: 0.1 },
  { key: "weight", max: 100000, step: 1 },
  { key: "price", max: 100000, step: 0.01 },
] as const;

const EMPTY: DishInput = {
  name: "", nameEn: null, description: null, descriptionEn: null, category: null, calories: null, protein: null, carbs: null,
  fat: null, weight: null, price: null, imageUrl: null, isVegetarian: false, isVegan: false, allergens: [],
};

interface Props {
  /** Не задано — новое блюдо. */
  dish?: Dish;
  onUpload?: (file: File) => Promise<string>;
  onSave: (input: DishInput) => Promise<void>;
  onClose: () => void;
}

export function DishDialog({ dish, onUpload, onSave, onClose }: Props) {
  const { t } = useLanguage();
  const titleId = useId();
  const [form, setForm] = useState<DishInput>(() => {
    if (!dish) return EMPTY;
    const { id: _id, ...fields } = dish;
    return fields;
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<DishInput>) => setForm(old => ({ ...old, ...patch }));
  const toggleAllergen = (name: string) =>
    set({ allergens: form.allergens.includes(name) ? form.allergens.filter(other => other !== name) : [...form.allergens, name] });
  // Категория и аллергены из импорта могут отличаться от готовых вариантов
  const categories = form.category && !CATEGORIES.includes(form.category) ? [form.category, ...CATEGORIES] : CATEGORIES;
  const allergens = [...new Set([...ALLERGENS, ...(dish?.allergens ?? [])])];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) return setError(t("canteen.nameRequired"));
    setIsSaving(true);
    setError("");
    try {
      await onSave(form);
      onClose();
    } catch (failure) {
      setError(canteenError(failure, t));
      setIsSaving(false);
    }
  };
  const text = (key: "nameEn" | "description" | "descriptionEn") => ({
    value: form[key] ?? "",
    onChange: (event: { target: { value: string } }) => set({ [key]: event.target.value || null }),
    className: INPUT,
  });
  const check = "flex items-center gap-2 text-xs text-slate-700 cursor-pointer";

  return (
    <Dialog titleId={titleId} onDismiss={() => { if (!isSaving) onClose(); }}>
      <form onSubmit={event => void submit(event)} className="glass-modal rounded-3xl p-4 sm:p-6 w-[36rem] max-w-full space-y-4">
        <h3 id={titleId} className="font-bold text-base text-slate-800">{t(dish ? "canteen.editDish" : "canteen.newDish")}</h3>
        {onUpload && (
          <PhotoField value={form.imageUrl} onChange={imageUrl => set({ imageUrl })} onUpload={onUpload} onUploadingChange={setIsUploading} />
        )}
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={t("canteen.dishName")}>
            <input required maxLength={255} value={form.name} onChange={event => set({ name: event.target.value })} className={INPUT} />
          </Field>
          <Field label={t("canteen.dishNameEn")}>
            <input lang="en" maxLength={255} {...text("nameEn")} />
          </Field>
          <Field label={t("canteen.desc")}>
            <textarea rows={2} maxLength={2000} {...text("description")} />
          </Field>
          <Field label={t("canteen.descEn")}>
            <textarea lang="en" rows={2} maxLength={2000} {...text("descriptionEn")} />
          </Field>
        </div>
        <Field label={t("canteen.category")}>
          <select value={form.category ?? ""} onChange={event => set({ category: event.target.value || null })} className={INPUT}>
            <option value="">{t("canteen.noCategory")}</option>
            {categories.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {NUMBERS.map(({ key, max, step }) => (
            <Field key={key} label={t(`canteen.${key}`)}>
              <input type="number" min={0} max={max} step={step} value={form[key] ?? ""} className={INPUT}
                onChange={event => set({ [key]: event.target.value === "" ? null : event.target.valueAsNumber })} />
            </Field>
          ))}
        </div>
        <fieldset>
          <legend className="text-[11px] font-bold text-slate-600 uppercase mb-2">{t("canteen.allergens")}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {allergens.map(name => (
              <label key={name} className={check}>
                <input type="checkbox" checked={form.allergens.includes(name)} onChange={() => toggleAllergen(name)} className="w-4 h-4 accent-primary" />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-4">
          <label className={check}>
            <input type="checkbox" checked={form.isVegetarian} className="w-4 h-4 accent-primary"
              onChange={event => set({ isVegetarian: event.target.checked, isVegan: form.isVegan && event.target.checked })} />
            {t("canteen.vegetarian")}
          </label>
          <label className={check}>
            <input type="checkbox" checked={form.isVegan} className="w-4 h-4 accent-primary"
              onChange={event => set({ isVegan: event.target.checked, isVegetarian: form.isVegetarian || event.target.checked })} />
            {t("canteen.vegan")}
          </label>
        </div>
        {error && <p role="alert" className={ALERT}>{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={isSaving} onClick={onClose} className={SECONDARY}>{t("canteen.cancel")}</button>
          <button type="submit" disabled={isSaving || isUploading} className={PRIMARY}>{t(isSaving ? "canteen.saving" : "canteen.save")}</button>
        </div>
      </form>
    </Dialog>
  );
}
