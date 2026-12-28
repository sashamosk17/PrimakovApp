import { useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/ui/Icon";
import { useLanguage } from "../../context/LanguageContext";
import { useToast } from "../../context/ToastContext";
import type { Dish } from "../../types";
import { canteenError, type CanteenApi } from "./api";
import { DishDialog } from "./DishDialog";
import { INPUT, PRIMARY } from "../../components/ui/styles";

interface Props {
  api: CanteenApi;
  dishes: Dish[];
  /** Перечитать список; убранное блюдо уходит и из готовых меню. */
  onChanged: () => Promise<void>;
}

export function DishesTab({ api, dishes, onChanged }: Props) {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  /** Открытое окно: правка блюда или, без него, новое. */
  const [editing, setEditing] = useState<{ dish?: Dish }>();
  const [removingId, setRemovingId] = useState<string>();

  const needle = query.trim().toLowerCase();
  const categories = [...new Set(dishes.flatMap(dish => dish.category ?? []))].sort((a, b) => a.localeCompare(b, "ru"));
  const shown = dishes.filter(dish =>
    (!category || dish.category === category) && `${dish.name} ${dish.nameEn ?? ""}`.toLowerCase().includes(needle));

  const remove = async (dish: Dish) => {
    if (!confirm(`${t("canteen.confirmDeleteDish")}\n\n${dish.name}`)) return;
    setRemovingId(dish.id);
    try {
      await api.removeDish(dish.id);
      showToast(t("canteen.dishDeleted"), "info");
    } catch (error) {
      showToast(canteenError(error, t), "error");
    } finally {
      setRemovingId(undefined);
      await onChanged();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          aria-label={t("canteen.searchDish")} placeholder={t("canteen.searchDish")} className={`${INPUT} sm:w-64`} />
        <select value={category} onChange={event => setCategory(event.target.value)} aria-label={t("canteen.category")} className={`${INPUT} sm:w-56`}>
          <option value="">{t("canteen.allCategories")}</option>
          {categories.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <span className="text-xs text-slate-600">{t("canteen.totalDishes")}: {shown.length}</span>
        <button type="button" onClick={() => setEditing({})} className={`${PRIMARY} sm:ml-auto`}>
          <Icon className="text-base" name="add" />{t("canteen.addDish")}
        </button>
      </div>

      {shown.length === 0 && (
        <EmptyState icon="restaurant" title={t(dishes.length ? "canteen.notFound" : "canteen.noDishes")}
          description={t(dishes.length ? "canteen.notFoundHint" : "canteen.noDishesHint")} />
      )}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {shown.map(dish => (
          <DishCard key={dish.id} dish={dish} isRemoving={removingId === dish.id}
            onEdit={() => setEditing({ dish })} onRemove={() => void remove(dish)} />
        ))}
      </ul>

      {editing && (
        <DishDialog
          dish={editing.dish}
          onUpload={api.uploadPhoto}
          onSave={async input => {
            await api.saveDish(editing.dish?.id, input);
            await onChanged();
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}

interface CardProps { dish: Dish; isRemoving: boolean; onEdit: () => void; onRemove: () => void }

function DishCard({ dish, isRemoving, onEdit, onRemove }: CardProps) {
  const { t } = useLanguage();
  const facts = [
    dish.calories !== null && `${dish.calories} ${t("canteen.kcal")}`,
    dish.weight !== null && `${dish.weight} ${t("canteen.grams")}`,
    dish.price !== null && `${dish.price} ₽`,
  ].filter(Boolean).join(" · ");

  return (
    <li className="flex flex-col bg-surface-container-lowest rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
      {dish.imageUrl ? (
        <img src={dish.imageUrl} alt="" loading="lazy" width={320} height={176} className="w-full h-36 object-cover bg-slate-100" />
      ) : (
        <div className="h-36 grid place-items-center bg-slate-50 text-slate-400"><Icon className="text-3xl" name="restaurant" /></div>
      )}
      <div className="p-4 flex flex-col grow gap-1">
        <h4 className="text-sm font-bold text-slate-800 wrap-break-word">{dish.name}</h4>
        <p className="text-xs text-slate-500 wrap-break-word" lang={dish.nameEn ? "en" : undefined}>{dish.nameEn ?? t("canteen.noTranslation")}</p>
        {dish.category && <p className="text-xs text-slate-600">{dish.category}</p>}
        {facts && <p className="text-xs font-semibold text-slate-700">{facts}</p>}
        {dish.allergens.length > 0 && <p className="text-xs text-slate-600">{t("canteen.allergens")}: {dish.allergens.join(", ")}</p>}
        <div className="flex justify-end mt-auto -mr-2 -mb-2">
          <button type="button" onClick={onEdit} aria-label={`${t("canteen.editDish")}: ${dish.name}`}
            className="p-3 rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"><Icon name="edit" /></button>
          <button type="button" onClick={onRemove} disabled={isRemoving} aria-label={`${t("canteen.deleteDish")}: ${dish.name}`}
            className="p-3 rounded-xl text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer disabled:opacity-50"><Icon name="delete" /></button>
        </div>
      </div>
    </li>
  );
}
