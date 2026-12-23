import { useState, type FormEvent } from "react";
import { getFriendlyErrorMessage } from "../api/client";
import { useLanguage } from "../context/LanguageContext";
import type { HomeworkUpdate, Lesson } from "../types";
import { Dialog } from "./ui/Dialog";
import { Field } from "./ui/Field";

const MAX_LENGTH = 5000;

interface Props {
  lesson: Lesson;
  onSave: (lessonId: string, homework: string | null) => Promise<HomeworkUpdate>;
  onClose: () => void;
}

/** Правка ДЗ урока (AW-31): окно закрывается, только когда обновились и дедлайны учеников. */
export function HomeworkModal({ lesson, onSave, onClose }: Props) {
  const { t, language } = useLanguage();
  const en = language === "en";
  const [text, setText] = useState(lesson.homeworkDescription ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  /** ДЗ сохранено, но дедлайны не обновились: что повторить. */
  const [lagging, setLagging] = useState<{ homework: string | null }>();

  const save = async (homework: string | null) => {
    setSaving(true);
    setError(undefined);
    try {
      const { deadlines } = await onSave(lesson.id, homework);
      if (deadlines) return onClose();
      setLagging({ homework });
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save(text.trim() || null);
  };
  const button = "px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50";

  return (
    <Dialog titleId="homework-title" onDismiss={() => { if (!saving) onClose(); }}>
      <form onSubmit={submit} className="glass-modal rounded-3xl p-4 sm:p-6 w-[28rem] max-w-full space-y-4">
        <h3 id="homework-title" className="font-bold text-base text-slate-800">
          {en ? "Homework" : "Домашнее задание"}: {lesson.subject}, {lesson.startTime}
        </h3>
        <Field label={en ? "Assignment" : "Задание"}>
          <textarea
            name="homework"
            rows={5}
            maxLength={MAX_LENGTH}
            value={text}
            onChange={e => { setText(e.target.value); setLagging(undefined); }}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white"
          />
        </Field>
        {error && <p role="alert" className="p-3 rounded-xl bg-red-50 text-red-800 text-xs">{error}</p>}
        {lagging && (
          <div role="alert" className="p-3 rounded-xl bg-amber-50 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
            {en ? "Homework is saved. Student deadlines were not updated." : "ДЗ сохранено. Дедлайны учеников не обновились."}
            <button type="button" disabled={saving} onClick={() => void save(lagging.homework)} className={button + " bg-amber-100"}>
              {en ? "Retry" : "Повторить"}
            </button>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {lesson.homeworkDescription && (
            <button type="button" disabled={saving} onClick={() => void save(null)} className={button + " text-red-700 hover:bg-red-50 mr-auto"}>
              {en ? "Remove homework" : "Убрать ДЗ"}
            </button>
          )}
          <button type="button" disabled={saving} onClick={onClose} className={button + " text-slate-600 hover:bg-slate-100"}>
            {t("modals.cancel")}
          </button>
          <button type="submit" disabled={saving} className={button + " bg-primary text-white"}>
            {saving ? (en ? "Saving..." : "Сохранение...") : (en ? "Save" : "Сохранить")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
