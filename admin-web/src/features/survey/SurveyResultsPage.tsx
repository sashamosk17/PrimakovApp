import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import type { Survey, SurveyResults, TeacherSurveyResults } from "../../types";
import { ALERT, PRIMARY, SECONDARY } from "../../components/ui/styles";
import { surveyError, type SurveyApi } from "./api";
import { audience, localText, period, targetName, targetSubject } from "./format";

type Props = { api: SurveyApi; survey: Survey; onBack: () => void; onPublished: () => void };

export function SurveyResultsPage({ api, survey, onBack, onPublished }: Props) {
  const { t, language } = useLanguage();
  const [results, setResults] = useState<SurveyResults>();
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => setResults(await api.getResults(survey.id)), [api, survey.id]);
  const run = useCallback(async (action: () => Promise<void>) => {
    setIsBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(surveyError(failure, t));
    } finally {
      setIsBusy(false);
    }
  }, [t]);
  useEffect(() => { void run(load); }, [run, load]);

  const { download } = api;
  const publish = async () => {
    if (!confirm(t("surveys.confirmPublish"))) return;
    await api.publish(survey.id);
    await load();
    onPublished();
  };

  return (
    <div className="space-y-4 pb-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight">{localText(survey.title, survey.titleEn, language)}</h3>
          <p className="text-sm font-medium text-slate-700 mt-1">{targetName(survey, t)} · {targetSubject(survey, t)} · {audience(survey, t)}</p>
          <p className="text-xs text-secondary mt-1">
            {period(survey)} · {t(results?.publishedAt ? "surveys.publishedHint" : "surveys.notPublishedHint")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onBack} className={SECONDARY}>{t("surveys.back")}</button>
          {download && results && (
            <button type="button" disabled={isBusy} onClick={() => void run(() => download(survey.id, language))} className={SECONDARY}>
              {t("surveys.download")}
            </button>
          )}
          {results && !results.publishedAt && (
            <button type="button" disabled={isBusy} onClick={() => void run(publish)} className={PRIMARY}>{t("surveys.publish")}</button>
          )}
        </div>
      </div>
      {error && (
        <div role="alert" className={`${ALERT} flex flex-wrap items-center justify-between gap-2`}>
          {error}
          {!results && <button type="button" onClick={() => void run(load)} className={SECONDARY}>{t("surveys.retry")}</button>}
        </div>
      )}
      {!results && !error && <p role="status" className="py-12 text-center text-xs text-slate-600">{t("surveys.loading")}</p>}
      {results?.teachers.length === 0 && <p className="py-12 text-center text-sm text-slate-600">{t("surveys.noForms")}</p>}
      {results?.teachers.map(teacher => (
        <TeacherCard key={teacher.teacherId} teacher={teacher} questions={results.questions} isBusy={isBusy}
          onToggle={(id, isHidden) => void run(async () => {
            await api.setCommentHidden(survey.id, id, isHidden);
            await load();
          })} />
      ))}
    </div>
  );
}

type CardProps = {
  teacher: TeacherSurveyResults;
  questions: SurveyResults["questions"];
  isBusy: boolean;
  onToggle: (commentId: string, isHidden: boolean) => void;
};

function TeacherCard({ teacher, questions, isBusy, onToggle }: CardProps) {
  const { t, language } = useLanguage();
  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const open = questions.filter(({ id }) => teacher.comments.some(({ questionId }) => questionId === id));
  return (
    <section aria-label={teacher.teacherName} className="p-5 rounded-3xl border border-slate-200 bg-white space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <h4 className="text-lg font-bold font-display text-slate-900">{teacher.teacherName}</h4>
        <span className="text-xs font-medium text-slate-600 whitespace-nowrap">{t("surveys.forms")}: {teacher.forms}</span>
      </div>
      {teacher.isWithheld && <p className="text-sm text-slate-600">{t("surveys.withheld")}</p>}
      {teacher.questions.map(({ id, text, textEn, average, rated, unsure }) => (
        <div key={id} className="grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,20rem)_16rem_6rem_1fr] items-center gap-x-4 gap-y-1">
          <span className="text-sm font-medium text-slate-800">{localText(text, textEn, language)}</span>
          <span aria-hidden className="hidden md:block h-2 rounded bg-slate-100 overflow-hidden">
            {average !== null && <span className="block h-full rounded bg-primary" style={{ width: `${(average - 1) * 25}%` }} />}
          </span>
          {average === null
            ? <span className="text-xs font-bold text-slate-600">{t("surveys.few")}</span>
            : <span className="font-bold text-slate-900 tabular-nums">{number.format(average)}</span>}
          <span className="col-span-2 md:col-span-1 text-xs text-slate-600">
            {t("surveys.rated")}: {rated}{unsure > 0 && `, ${t("surveys.unsure")}: ${unsure}`}
          </span>
        </div>
      ))}
      {open.map(question => (
        <div key={question.id} className="space-y-2">
          <h5 className="pt-1 text-xs font-bold text-slate-600">{localText(question.text, question.textEn, language)}</h5>
          <ul className="space-y-2">
            {teacher.comments.filter(({ questionId }) => questionId === question.id).map(({ id, text, isHidden }) => (
              <li key={id} className="flex items-start justify-between gap-4 px-4 py-2.5 rounded-2xl bg-slate-50">
                <p className={`min-w-0 py-2 text-sm break-words whitespace-pre-wrap ${isHidden ? "text-slate-600 line-through" : "text-slate-800"}`}>{text}</p>
                <button type="button" disabled={isBusy} onClick={() => onToggle(id, !isHidden)} className={SECONDARY}>
                  {t(isHidden ? "surveys.show" : "surveys.hide")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
