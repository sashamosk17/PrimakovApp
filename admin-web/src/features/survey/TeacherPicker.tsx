import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useLanguage } from "../../context/LanguageContext";
import type { SurveyTeacherOption } from "../../types";
import { INPUT } from "../../components/ui/styles";
import { matchesName } from "./teacherSearch";

type Props = {
  id?: string;
  teachers: SurveyTeacherOption[];
  selected?: SurveyTeacherOption;
  /** undefined — текст изменили, выбор снят. */
  onSelect: (teacher?: SurveyTeacherOption) => void;
};

/** Поле с подсказками: преподаватель ищется по первым буквам. */
export function TeacherPicker({ id, teachers, selected, onSelect }: Props) {
  const { t } = useLanguage();
  const listId = useId();
  const [query, setQuery] = useState(selected?.name ?? "");
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const activeRef = useRef<HTMLLIElement>(null);
  const found = selected ? teachers : teachers.filter(({ name }) => matchesName(name, query));
  useEffect(() => { if (isOpen) activeRef.current?.scrollIntoView({ block: "nearest" }); }, [active, isOpen]);

  const choose = (teacher: SurveyTeacherOption) => {
    setQuery(teacher.name);
    setActive(0);
    setIsOpen(false);
    onSelect(teacher);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) return setIsOpen(true);
      if (found.length) setActive((active + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    } else if (event.key === "Enter" && isOpen) {
      event.preventDefault();
      if (found[active]) choose(found[active]);
    } else if (event.key === "Escape" && isOpen) {
      // Закрывается только список, диалог остаётся
      event.preventDefault();
      setIsOpen(false);
    }
  };

  return (
    <div className="space-y-1">
      <input id={id} type="text" role="combobox" autoComplete="off" autoFocus={!selected} placeholder={t("surveys.teacherHint")}
        aria-autocomplete="list" aria-expanded={isOpen} aria-controls={listId}
        aria-activedescendant={isOpen && found[active] ? `${listId}-${active}` : undefined}
        value={query} className={INPUT} onKeyDown={onKeyDown}
        onFocus={() => setIsOpen(true)} onClick={() => setIsOpen(true)} onBlur={() => setIsOpen(false)}
        onChange={event => {
          setQuery(event.target.value);
          setActive(0);
          setIsOpen(true);
          if (selected) onSelect(undefined);
        }} />
      <ul id={listId} role="listbox" aria-label={t("surveys.teacher")} hidden={!isOpen || !found.length}
        className="max-h-56 overflow-y-auto p-1 border border-slate-200 rounded-xl bg-white">
        {found.map((teacher, index) => (
          <li key={teacher.id} id={`${listId}-${index}`} ref={index === active ? activeRef : undefined} role="option" aria-selected={index === active}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(teacher)}
            className="px-3 py-2 rounded-lg cursor-pointer hover:bg-slate-50 aria-selected:bg-slate-100">
            <span className="block text-sm font-medium text-slate-800">{teacher.name}</span>
            <span className="block text-xs text-slate-600">{teacher.subjects.map(({ name }) => name).join(", ")}</span>
          </li>
        ))}
      </ul>
      {isOpen && !found.length && <p role="status" className="px-1 text-xs text-slate-600">{t("surveys.teacherNotFound")}</p>}
    </div>
  );
}
