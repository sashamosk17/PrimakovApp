import { useId, useState } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { useLanguage } from "../../context/LanguageContext";
import type { Dish } from "../../types";
import { INPUT, PRIMARY, SECONDARY } from "../../components/ui/styles";

interface Props {
  /** «Понедельник, обед». */
  place: string;
  dishes: Dish[];
  selected: string[];
  onDone: (dishIds: string[]) => void;
  onClose: () => void;
}

export function DishPickerDialog({ place, dishes, selected, onDone, onClose }: Props) {
  const { t } = useLanguage();
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(selected);
  const needle = query.trim().toLowerCase();
  const found = dishes.filter(({ name, nameEn }) => `${name} ${nameEn ?? ""}`.toLowerCase().includes(needle));
  const toggle = (id: string) => setChosen(ids => (ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id]));

  return (
    <Dialog titleId={titleId} onDismiss={onClose}>
      <div className="glass-modal rounded-3xl p-4 sm:p-6 w-[28rem] max-w-full space-y-4">
        <div>
          <h3 id={titleId} className="font-bold text-base text-slate-800">{t("canteen.pickDishes")}</h3>
          <p className="text-xs text-slate-600 mt-1">{place}</p>
        </div>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          aria-label={t("canteen.searchDish")} placeholder={t("canteen.searchDish")} className={INPUT} />
        <ul className="max-h-[45dvh] overflow-y-auto space-y-1">
          {found.map(dish => (
            <li key={dish.id}>
              <label className="flex items-center gap-3 p-2.5 rounded-xl text-sm cursor-pointer hover:bg-slate-50 has-checked:bg-primary-light/50">
                <input type="checkbox" checked={chosen.includes(dish.id)} onChange={() => toggle(dish.id)} className="w-4 h-4 accent-primary" />
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-800 wrap-break-word">{dish.name}</span>
                  {dish.category && <span className="block text-xs text-slate-500">{dish.category}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {found.length === 0 && <p className="text-xs text-slate-600">{t(dishes.length ? "canteen.notFound" : "canteen.noDishes")}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className={SECONDARY}>{t("canteen.cancel")}</button>
          <button type="button" onClick={() => onDone(chosen)} className={PRIMARY}>{t("canteen.done")}</button>
        </div>
      </div>
    </Dialog>
  );
}
