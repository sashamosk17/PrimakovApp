import { useState, type FormEvent } from "react";
import { schoolDate } from "../../api/snapshot";
import { Dialog } from "../../components/ui/Dialog";
import { Field } from "../../components/ui/Field";
import { useLanguage } from "../../context/LanguageContext";
import type { Survey, SurveyInput, SurveyQuestionInput } from "../../types";
import { addDays } from "../canteen/week";
import { ALERT, INPUT, PRIMARY, SECONDARY } from "../../components/ui/styles";
import { surveyError } from "./api";
import { defaultQuestions } from "./defaultQuestions";

// Пределы те же, что в backend surveySchemas.ts
const TITLE_MAX = 200;
const QUESTION_MAX = 500;
const QUESTIONS_MAX = 30;

type Draft = SurveyQuestionInput & { key: number };

type Props = {
  /** Не задан — новый опрос. */
  survey?: Survey;
  onSave: (input: SurveyInput) => Promise<void>;
  onClose: () => void;
};

export function SurveyDialog({ survey, onSave, onClose }: Props) {
  const { t } = useLanguage();
  const [title, setTitle] = useState(survey?.title ?? "");
  const [titleEn, setTitleEn] = useState(survey?.titleEn ?? "");
  const [startsOn, setStartsOn] = useState(survey?.startsOn ?? addDays(schoolDate(), 1));
  const [endsOn, setEndsOn] = useState(survey?.endsOn ?? addDays(schoolDate(), 14));
  const [questions, setQuestions] = useState<Draft[]>(() =>
    (survey?.questions ?? defaultQuestions()).map(({ kind, text, textEn }, key) => ({ kind, text, textEn, key }))
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const change = (key: number, fields: Partial<Draft>) =>
    setQuestions(old => old.map(question => (question.key === key ? { ...question, ...fields } : question)));
  const add = (kind: Draft["kind"]) =>
    setQuestions(old => [...old, { kind, text: "", textEn: "", key: Math.max(-1, ...old.map(({ key }) => key)) + 1 }]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!questions.some(({ kind }) => kind === "RATING")) return setError(t("surveys.needRating"));
    setIsSaving(true);
    setError("");
    try {
      await onSave({
        title: title.trim(), titleEn: titleEn.trim() || null, startsOn, endsOn,
        questions: questions.map(({ kind, text, textEn }) => ({ kind, text: text.trim(), textEn: textEn?.trim() || null })),
      });
      onClose();
    } catch (failure) {
      setError(surveyError(failure, t));
      setIsSaving(false);
    }
  };

  return (
    <Dialog titleId="survey-title" onDismiss={() => { if (!isSaving) onClose(); }}>
      <form onSubmit={event => void submit(event)} className="glass-modal rounded-3xl p-4 sm:p-6 w-[40rem] max-w-full max-h-[90dvh] overflow-y-auto space-y-4">
        <h3 id="survey-title" className="font-bold text-base text-slate-800">{t(survey ? "surveys.editTitle" : "surveys.newTitle")}</h3>
        <Field label={t("surveys.name")}>
          <input type="text" required pattern=".*\S.*" maxLength={TITLE_MAX} value={title} onChange={e => setTitle(e.target.value)} className={INPUT} />
        </Field>
        <Field label={t("surveys.nameEn")}>
          <input type="text" lang="en" maxLength={TITLE_MAX} value={titleEn} onChange={e => setTitleEn(e.target.value)} className={INPUT} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={t("surveys.startsOn")}>
            <input type="date" required value={startsOn} onChange={e => setStartsOn(e.target.value)} className={INPUT} />
          </Field>
          <Field label={t("surveys.endsOn")}>
            <input type="date" required min={startsOn} value={endsOn} onChange={e => setEndsOn(e.target.value)} className={INPUT} />
          </Field>
        </div>
        <ol className="space-y-3">
          {questions.map(({ key, kind, text, textEn }, index) => (
            <li key={key} className="p-4 rounded-2xl bg-slate-50 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
                {index + 1}. {t(`surveys.kind.${kind}`)}
                <button type="button" aria-label={`${t("surveys.removeQuestion")} ${index + 1}`}
                  onClick={() => setQuestions(old => old.filter(question => question.key !== key))}
                  className="px-2 py-1 rounded-lg text-red-800 hover:bg-red-50 cursor-pointer">
                  {t("surveys.removeQuestion")}
                </button>
              </div>
              <Field label={t("surveys.question")}>
                <input type="text" required pattern=".*\S.*" maxLength={QUESTION_MAX} value={text}
                  onChange={e => change(key, { text: e.target.value })} className={INPUT} />
              </Field>
              <Field label={t("surveys.questionEn")}>
                <input type="text" lang="en" maxLength={QUESTION_MAX} value={textEn ?? ""}
                  onChange={e => change(key, { textEn: e.target.value })} className={INPUT} />
              </Field>
            </li>
          ))}
        </ol>
        {questions.length < QUESTIONS_MAX && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => add("RATING")} className={SECONDARY}>+ {t("surveys.addRating")}</button>
            <button type="button" onClick={() => add("TEXT")} className={SECONDARY}>+ {t("surveys.addText")}</button>
          </div>
        )}
        <p className="text-xs text-slate-600">{t("surveys.lockedHint")}</p>
        {error && <p role="alert" className={ALERT}>{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={isSaving} onClick={onClose} className={SECONDARY}>{t("modals.cancel")}</button>
          <button type="submit" disabled={isSaving} className={PRIMARY}>{t(isSaving ? "surveys.saving" : "modals.save")}</button>
        </div>
      </form>
    </Dialog>
  );
}
