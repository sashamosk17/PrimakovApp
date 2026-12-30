import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../components/ui/Icon";
import { useLanguage } from "../../context/LanguageContext";
import type { Survey } from "../../types";
import { ALERT, PRIMARY, SECONDARY } from "../../components/ui/styles";
import { surveyApi, surveyError } from "./api";
import { createDemoApi } from "./demoApi";
import { audience, localText, period, targetName, targetSubject } from "./format";
import { QuestionPoolDialog } from "./QuestionPoolDialog";
import { SurveyDialog } from "./SurveyDialog";
import { SurveyResultsPage } from "./SurveyResultsPage";

const STATUS_STYLES: Record<Survey["status"], string> = {
  SCHEDULED: "bg-slate-100 text-slate-700",
  OPEN: "bg-emerald-50 text-emerald-800",
  CLOSED: "bg-blue-50 text-blue-700",
};

/** СОП: опросы, их сроки и результаты (BE-295, BE-296, BE-305). */
export function SurveysView({ isDemoMode }: { isDemoMode: boolean }) {
  const { t, language } = useLanguage();
  const [api] = useState(() => (isDemoMode ? createDemoApi() : surveyApi));
  const [surveys, setSurveys] = useState<Survey[]>();
  const [error, setError] = useState("");
  /** "new" — новый опрос. */
  const [edited, setEdited] = useState<Survey | "new">();
  const [isPoolOpen, setIsPoolOpen] = useState(false);
  const [opened, setOpened] = useState<Survey>();

  const load = useCallback(async () => {
    setError("");
    try {
      setSurveys(await api.list());
    } catch (failure) {
      setError(surveyError(failure, t));
    }
  }, [api, t]);
  useEffect(() => { void load(); }, [load]);

  const remove = async ({ id, forms }: Survey) => {
    if (!confirm(t(forms > 0 ? "surveys.confirmDeleteAnswers" : "surveys.confirmDelete"))) return;
    try {
      await api.remove(id);
      await load();
    } catch (failure) {
      setError(surveyError(failure, t));
    }
  };

  if (opened) {
    return <SurveyResultsPage api={api} survey={opened} onBack={() => setOpened(undefined)} onPublished={() => void load()} />;
  }

  return (
    <div className="space-y-4 pb-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight flex items-center gap-3">
            <Icon className="text-primary text-3xl" name="assignment" />
            {t("surveys.title")}
          </h3>
          <p className="text-xs text-secondary mt-1">{t("surveys.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setIsPoolOpen(true)} className={SECONDARY}>{t("surveys.pool")}</button>
          <button type="button" onClick={() => setEdited("new")} className={PRIMARY}>{t("surveys.add")}</button>
        </div>
      </div>
      {error && (
        <div role="alert" className={`${ALERT} flex flex-wrap items-center justify-between gap-2`}>
          {error}
          <button type="button" onClick={() => void load()} className={SECONDARY}>{t("surveys.retry")}</button>
        </div>
      )}
      {!surveys && !error && <p role="status" className="py-12 text-center text-xs text-slate-600">{t("surveys.loading")}</p>}
      {surveys?.length === 0 && <p className="py-12 text-center text-sm text-slate-600">{t("surveys.empty")}</p>}
      <ul className="space-y-4">
        {surveys?.map(survey => (
          <li key={survey.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl border border-slate-200 bg-white">
            <div className="min-w-0">
              <h4 className="flex flex-wrap items-center gap-2 font-bold font-display text-slate-800 break-words">
                {targetName(survey, t)}
                <span className={`px-2.5 py-1 rounded-full text-[11px] ${STATUS_STYLES[survey.status]}`}>{t(`surveys.status.${survey.status}`)}</span>
              </h4>
              <p className="mt-1 text-sm font-medium text-slate-700 break-words">{targetSubject(survey, t)}</p>
              <p className="mt-1.5 text-xs text-slate-600 break-words">{audience(survey, t)} · {period(survey)}</p>
              <p className="mt-0.5 text-xs text-slate-600 break-words">
                {localText(survey.title, survey.titleEn, language)} · {survey.status === "SCHEDULED"
                  ? `${t("surveys.questions")}: ${survey.questions.length}`
                  : `${t("surveys.forms")}: ${survey.forms}`}
                {survey.status === "CLOSED" && ` · ${t(survey.publishedAt ? "surveys.published" : "surveys.notPublished")}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {survey.status === "SCHEDULED" && (
                <button type="button" onClick={() => setEdited(survey)} className={SECONDARY}>{t("surveys.edit")}</button>
              )}
              {survey.status === "CLOSED" && (
                <button type="button" onClick={() => setOpened(survey)} className={PRIMARY}>{t("surveys.results")}</button>
              )}
              <button type="button" onClick={() => void remove(survey)} className={SECONDARY}>{t("surveys.delete")}</button>
            </div>
          </li>
        ))}
      </ul>
      {isPoolOpen && <QuestionPoolDialog api={api} onClose={() => setIsPoolOpen(false)} />}
      {edited && (
        <SurveyDialog api={api} survey={edited === "new" ? undefined : edited} onClose={() => setEdited(undefined)}
          onSave={async input => {
            await api.save(edited === "new" ? undefined : edited.id, input);
            await load();
          }} />
      )}
    </div>
  );
}
