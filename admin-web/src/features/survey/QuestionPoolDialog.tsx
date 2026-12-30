import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { Field } from "../../components/ui/Field";
import { ALERT, INPUT, PRIMARY, SECONDARY } from "../../components/ui/styles";
import { useLanguage } from "../../context/LanguageContext";
import type { BankQuestion, BankQuestionInput } from "../../types";
import { surveyError, type SurveyApi } from "./api";
import { localText } from "./format";
import { QUESTION_MAX } from "./SurveyDetails";

type Edited = { id?: string; input: BankQuestionInput };
const NEW: Edited = { input: { kind: "RATING", text: "", textEn: null, isDefault: true } };

/** Пул вопросов (BE-305): из него собирается заготовка нового опроса. */
export function QuestionPoolDialog({ api, onClose }: { api: SurveyApi; onClose: () => void }) {
  const { t, language } = useLanguage();
  const [questions, setQuestions] = useState<BankQuestion[]>();
  const [edited, setEdited] = useState<Edited>();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  const run = useCallback(async (action?: () => Promise<void>) => {
    setIsBusy(true);
    setError("");
    try {
      await action?.();
      setEdited(undefined);
      setQuestions(await api.getQuestions());
    } catch (failure) {
      setError(surveyError(failure, t));
    } finally {
      setIsBusy(false);
    }
  }, [api, t]);
  useEffect(() => { void run(); }, [run]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { id, input } = edited!;
    void run(() => api.saveQuestion(id, { ...input, text: input.text.trim(), textEn: input.textEn?.trim() || null }));
  };
  const change = (fields: Partial<BankQuestionInput>) => setEdited(old => old && { ...old, input: { ...old.input, ...fields } });

  return (
    <Dialog titleId="pool-title" onDismiss={() => { if (!isBusy) onClose(); }}>
      <div className="glass-modal rounded-3xl p-4 sm:p-6 w-[40rem] max-w-full max-h-[90dvh] overflow-y-auto space-y-4">
        <h3 id="pool-title" className="font-bold text-base text-slate-800">{t("surveys.pool")}</h3>
        <p className="text-xs text-slate-600">{t("surveys.poolHint")}</p>
        {error && (
          <div role="alert" className={`${ALERT} flex flex-wrap items-center justify-between gap-2`}>
            {error}
            {!edited && <button type="button" onClick={() => void run()} className={SECONDARY}>{t("surveys.retry")}</button>}
          </div>
        )}
        {!questions && !error && <p role="status" className="py-8 text-center text-xs text-slate-600">{t("surveys.loading")}</p>}
        {edited && (
          <form onSubmit={submit} className="p-4 rounded-2xl bg-slate-50 space-y-3">
            <Field label={t("surveys.kind")}>
              <select value={edited.input.kind} onChange={e => change({ kind: e.target.value as BankQuestionInput["kind"] })} className={INPUT}>
                <option value="RATING">{t("surveys.kind.RATING")}</option>
                <option value="TEXT">{t("surveys.kind.TEXT")}</option>
              </select>
            </Field>
            <Field label={t("surveys.question")}>
              <input type="text" required autoFocus pattern=".*\S.*" maxLength={QUESTION_MAX} value={edited.input.text}
                onChange={e => change({ text: e.target.value })} className={INPUT} />
            </Field>
            <Field label={t("surveys.questionEn")}>
              <input type="text" lang="en" maxLength={QUESTION_MAX} value={edited.input.textEn ?? ""}
                onChange={e => change({ textEn: e.target.value })} className={INPUT} />
            </Field>
            <label className="flex items-center gap-2 py-1 text-sm text-slate-800 cursor-pointer">
              <input type="checkbox" checked={edited.input.isDefault} onChange={e => change({ isDefault: e.target.checked })} className="size-4 accent-primary" />
              {t("surveys.isDefault")}
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={isBusy} onClick={() => setEdited(undefined)} className={SECONDARY}>{t("modals.cancel")}</button>
              <button type="submit" disabled={isBusy} className={PRIMARY}>{t(isBusy ? "surveys.saving" : "modals.save")}</button>
            </div>
          </form>
        )}
        {!edited && questions?.length === 0 && <p className="py-8 text-center text-sm text-slate-600">{t("surveys.poolEmpty")}</p>}
        {!edited && questions && (
          <ul className="space-y-2">
            {questions.map(({ id, ...input }) => (
              <li key={id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-50">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 break-words">{localText(input.text, input.textEn, language)}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{t(`surveys.kind.${input.kind}`)}{input.isDefault && ` · ${t("surveys.inPreset")}`}</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" disabled={isBusy} onClick={() => setEdited({ id, input })} className={SECONDARY}>{t("surveys.edit")}</button>
                  <button type="button" disabled={isBusy} className={SECONDARY}
                    onClick={() => { if (confirm(t("surveys.confirmRemoveQuestion"))) void run(() => api.removeQuestion(id)); }}>
                    {t("surveys.removeQuestion")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!edited && (
          <div className="flex flex-wrap justify-end gap-2">
            {questions && <button type="button" disabled={isBusy} onClick={() => setEdited(NEW)} className={SECONDARY}>{t("surveys.newQuestion")}</button>}
            <button type="button" onClick={onClose} className={PRIMARY}>{t("surveys.close")}</button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
