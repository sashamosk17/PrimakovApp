import { useState } from "react";
import type { BoardingRosterItem } from "../../types";
import { useToast } from "../../context/ToastContext";
import { useLanguage } from "../../context/LanguageContext";

interface Props {
  student: BoardingRosterItem;
  onMark: (studentId: string, departed: boolean) => Promise<void>;
}

const IDLE = "bg-slate-100 text-slate-700 hover:bg-slate-200";

/** Отметка «уехал / не уехал» в строке переклички. */
export function DepartureMark({ student, onMark }: Props) {
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const [isSaving, setIsSaving] = useState(false);
  const mark = student.departure;

  const save = async (departed: boolean) => {
    try {
      setIsSaving(true);
      await onMark(student.studentId, departed);
    } catch {
      showToast(t("boarding.markError"), "error");
    } finally {
      setIsSaving(false);
    }
  };

  const button = (departed: boolean, active: string) => (
    <button
      type="button"
      disabled={isSaving}
      aria-pressed={mark?.departed === departed}
      aria-label={`${t(departed ? "boarding.departed" : "boarding.stayed")}: ${student.studentName}`}
      onClick={() => save(departed)}
      className={`px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
        mark?.departed === departed ? active : IDLE
      }`}
    >
      {t(departed ? "boarding.departed" : "boarding.stayed")}
    </button>
  );

  return (
    <div className="space-y-1">
      <div className="flex gap-1.5 whitespace-nowrap">
        {button(true, "bg-blue-700 text-white")}
        {button(false, "bg-slate-600 text-white")}
      </div>
      <p className="text-[10px] text-slate-400">
        {mark
          ? [
              new Date(mark.markedAt).toLocaleTimeString(language === "en" ? "en-US" : "ru-RU", {
                timeZone: "Europe/Moscow",
                hour: "2-digit",
                minute: "2-digit",
              }),
              mark.markedByName,
            ]
              .filter(Boolean)
              .join(" · ")
          : t("boarding.notMarked")}
      </p>
    </div>
  );
}
