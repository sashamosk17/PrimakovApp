import { Field } from "../../components/ui/Field";
import { INPUT, SECONDARY } from "../../components/ui/styles";
import { useLanguage } from "../../context/LanguageContext";
import type { BankQuestion, SurveyQuestionInput } from "../../types";
import { localText } from "./format";

// Пределы те же, что в backend surveySchemas.ts
const TITLE_MAX = 200;
export const QUESTION_MAX = 500;
export const QUESTIONS_MAX = 30;

export type DraftQuestion = SurveyQuestionInput & { key: number };
export type Details = { title: string; titleEn: string; startsOn: string; endsOn: string; questions: DraftQuestion[] };

type Props = { value: Details; bank: BankQuestion[]; onChange: (value: Details) => void };

/** Название, сроки и вопросы опроса: по умолчанию заполнены, поэтому в диалоге свёрнуты. */
export function SurveyDetails({ value, bank, onChange }: Props) {
  const { t, language } = useLanguage();
  const { title, titleEn, startsOn, endsOn, questions } = value;
  const set = (fields: Partial<Details>) => onChange({ ...value, ...fields });
  const change = (key: number, fields: Partial<DraftQuestion>) =>
    set({ questions: questions.map(question => (question.key === key ? { ...question, ...fields } : question)) });
  const add = ({ kind, text, textEn }: SurveyQuestionInput) =>
    set({ questions: [...questions, { kind, text, textEn, key: Math.max(-1, ...questions.map(({ key }) => key)) + 1 }] });
  const unused = bank.filter(({ text }) => !questions.some(question => question.text === text));

  return (
    <div className="space-y-4">
      <Field label={t("surveys.name")}>
        <input type="text" required pattern=".*\S.*" maxLength={TITLE_MAX} value={title} onChange={e => set({ title: e.target.value })} className={INPUT} />
      </Field>
      <Field label={t("surveys.nameEn")}>
        <input type="text" lang="en" maxLength={TITLE_MAX} value={titleEn} onChange={e => set({ titleEn: e.target.value })} className={INPUT} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={t("surveys.startsOn")}>
          <input type="date" required value={startsOn} onChange={e => set({ startsOn: e.target.value })} className={INPUT} />
        </Field>
        <Field label={t("surveys.endsOn")}>
          <input type="date" required min={startsOn} value={endsOn} onChange={e => set({ endsOn: e.target.value })} className={INPUT} />
        </Field>
      </div>
      <ol className="space-y-3">
        {questions.map(({ key, kind, text, textEn }, index) => (
          <li key={key} className="p-4 rounded-2xl bg-slate-50 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
              {index + 1}. {t(`surveys.kind.${kind}`)}
              <button type="button" aria-label={`${t("surveys.removeQuestion")} ${index + 1}`}
                onClick={() => set({ questions: questions.filter(question => question.key !== key) })}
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
        <div className="space-y-3">
          {unused.length > 0 && (
            <Field label={t("surveys.fromPool")}>
              <select value="" onChange={e => { const found = bank.find(({ id }) => id === e.target.value); if (found) add(found); }} className={INPUT}>
                <option value="">{t("surveys.choose")}</option>
                {unused.map(({ id, text, textEn }) => <option key={id} value={id}>{localText(text, textEn, language)}</option>)}
              </select>
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => add({ kind: "RATING", text: "", textEn: "" })} className={SECONDARY}>+ {t("surveys.addRating")}</button>
            <button type="button" onClick={() => add({ kind: "TEXT", text: "", textEn: "" })} className={SECONDARY}>+ {t("surveys.addText")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
