import { useCallback, useEffect, useState, type FormEvent } from "react";
import { schoolDate } from "../../api/snapshot";
import { Dialog } from "../../components/ui/Dialog";
import { Field } from "../../components/ui/Field";
import { useLanguage } from "../../context/LanguageContext";
import type { BankQuestion, Survey, SurveyInput, SurveyOptions, SurveyTeacherOption } from "../../types";
import { addDays } from "../canteen/week";
import { ALERT, INPUT, PRIMARY, SECONDARY } from "../../components/ui/styles";
import { surveyError, type SurveyApi } from "./api";
import { DEFAULT_TITLE } from "./defaultQuestions";
import { period } from "./format";
import { QUESTIONS_MAX, SurveyDetails, type Details } from "./SurveyDetails";
import { TeacherPicker } from "./TeacherPicker";

/** Меньше анкет — результаты скрыты (backend MIN_ANSWERS_TO_SHOW). */
const MIN_FORMS = 5;
const CHIP = "px-3.5 py-2.5 rounded-xl text-xs font-bold cursor-pointer bg-slate-100 text-slate-700 hover:bg-slate-200 aria-pressed:bg-primary aria-pressed:text-white";

type Props = {
  api: SurveyApi;
  /** Не задан — новый опрос. */
  survey?: Survey;
  onSave: (input: SurveyInput) => Promise<void>;
  onClose: () => void;
};
type Choices = { options: SurveyOptions; bank: BankQuestion[] };

export function SurveyDialog({ api, survey, onSave, onClose }: Props) {
  const { t } = useLanguage();
  const [choices, setChoices] = useState<Choices>();
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [options, bank] = await Promise.all([api.getOptions(), api.getQuestions()]);
      setChoices({ options, bank });
    } catch (failure) {
      setError(surveyError(failure, t));
    }
  }, [api, t]);
  useEffect(() => { void load(); }, [load]);

  const save = async (input: SurveyInput) => {
    setIsSaving(true);
    setError("");
    try {
      await onSave(input);
      onClose();
    } catch (failure) {
      setError(surveyError(failure, t));
      setIsSaving(false);
    }
  };

  return (
    <Dialog titleId="survey-title" onDismiss={() => { if (!isSaving) onClose(); }}>
      <div className="glass-modal rounded-3xl p-4 sm:p-6 w-[40rem] max-w-full max-h-[90dvh] overflow-y-auto space-y-4">
        <h3 id="survey-title" className="font-bold text-base text-slate-800">{t(survey ? "surveys.editTitle" : "surveys.newTitle")}</h3>
        {choices
          ? <SurveyForm {...choices} survey={survey} isSaving={isSaving} error={error} onError={setError} onSubmit={input => void save(input)} onClose={onClose} />
          : (
            <>
              {error ? <p role="alert" className={ALERT}>{error}</p> : <p role="status" className="py-8 text-center text-xs text-slate-600">{t("surveys.loading")}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={onClose} className={SECONDARY}>{t("modals.cancel")}</button>
                {error && <button type="button" onClick={() => void load()} className={PRIMARY}>{t("surveys.retry")}</button>}
              </div>
            </>
          )}
      </div>
    </Dialog>
  );
}

type FormProps = Choices & {
  survey?: Survey;
  isSaving: boolean;
  error: string;
  onError: (text: string) => void;
  onSubmit: (input: SurveyInput) => void;
  onClose: () => void;
};

function SurveyForm({ options, bank, survey, isSaving, error, onError, onSubmit, onClose }: FormProps) {
  const { t } = useLanguage();
  const [isOne, setIsOne] = useState(!survey || survey.teacherId !== null);
  const [teacher, setTeacher] = useState(() => teacherOf(survey, options));
  const [subject, setSubject] = useState(survey?.subject ?? "");
  const [groups, setGroups] = useState<string[]>(survey?.groups ?? []);
  const [isDetailed, setIsDetailed] = useState(false);
  const [details, setDetails] = useState<Details>(() => initialDetails(survey, bank));

  const chooseSubject = (name: string, from = teacher) => {
    setSubject(name);
    setGroups(from?.subjects.find(item => item.name === name)?.groups ?? []);
  };
  const chooseTeacher = (chosen?: SurveyTeacherOption) => {
    setTeacher(chosen);
    chooseSubject(chosen?.subjects.length === 1 ? chosen.subjects[0].name : "", chosen);
  };
  const chooseMode = (one: boolean) => {
    if (one === isOne) return;
    setIsOne(one);
    chooseTeacher(undefined);
  };

  const available = isOne ? teacher?.subjects.find(({ name }) => name === subject)?.groups ?? [] : options.groups.map(({ name }) => name);
  const isReady = !isOne || (teacher !== undefined && subject !== "" && groups.length > 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = detailsProblem(details);
    if (problem) {
      setIsDetailed(true);
      return onError(t(problem));
    }
    onSubmit({
      title: details.title.trim(), titleEn: details.titleEn.trim() || null, startsOn: details.startsOn, endsOn: details.endsOn,
      teacherId: isOne ? teacher!.id : null, subject: isOne ? subject : null, groups,
      questions: details.questions.map(({ kind, text, textEn }) => ({ kind, text: text.trim(), textEn: textEn?.trim() || null })),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={isOne} onClick={() => chooseMode(true)} className={CHIP}>{t("surveys.oneTeacher")}</button>
        <button type="button" aria-pressed={!isOne} onClick={() => chooseMode(false)} className={CHIP}>{t("surveys.allTeachers")}</button>
      </div>
      {isOne && (
        <Field label={t("surveys.teacher")}>
          <TeacherPicker teachers={options.teachers} selected={teacher} onSelect={chooseTeacher} />
        </Field>
      )}
      {isOne && teacher && (
        <Field label={t("surveys.subject")}>
          <select required value={subject} onChange={e => chooseSubject(e.target.value)} className={INPUT}>
            <option value="" disabled>{t("surveys.choose")}</option>
            {teacher.subjects.map(({ name }) => <option key={name}>{name}</option>)}
          </select>
        </Field>
      )}
      {available.length > 0 && <Audience options={options} available={available} groups={groups} isAllByDefault={!isOne} onChange={setGroups} />}
      <div className="px-4 py-3 rounded-2xl bg-slate-50 space-y-2">
        <p className="text-xs text-slate-700">{t("surveys.questionCount")}: {details.questions.length}. {t("surveys.runs")}: {period(details)}</p>
        <button type="button" aria-expanded={isDetailed} onClick={() => setIsDetailed(open => !open)}
          className="py-1 text-xs font-bold text-primary cursor-pointer hover:underline">
          {t(isDetailed ? "surveys.collapse" : "surveys.customize")}
        </button>
      </div>
      {isDetailed && <SurveyDetails value={details} bank={bank} onChange={setDetails} />}
      <p className="text-xs text-slate-600">{t("surveys.lockedHint")}</p>
      {error && <p role="alert" className={ALERT}>{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={isSaving} onClick={onClose} className={SECONDARY}>{t("modals.cancel")}</button>
        <button type="submit" disabled={isSaving || !isReady} className={PRIMARY}>
          {t(isSaving ? "surveys.saving" : details.startsOn <= schoolDate() ? "surveys.send" : "modals.save")}
        </button>
      </div>
    </form>
  );
}

type AudienceProps = {
  options: SurveyOptions;
  available: string[];
  groups: string[];
  /** Ничего не выбрано — опрос виден всем классам. */
  isAllByDefault: boolean;
  onChange: (groups: string[]) => void;
};

function Audience({ options, available, groups, isAllByDefault, onChange }: AudienceProps) {
  const { t } = useLanguage();
  const isAll = isAllByDefault && groups.length === 0;
  const students = options.groups.filter(({ name }) => isAll || groups.includes(name)).reduce((sum, item) => sum + item.students, 0);
  return (
    <fieldset>
      <legend className="text-[11px] font-bold text-slate-600 uppercase mb-1">{t("surveys.audience")}</legend>
      <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
        {available.map(name => (
          <button key={name} type="button" aria-pressed={groups.includes(name)} className={CHIP}
            onClick={() => onChange(available.filter(item => (item === name) !== groups.includes(item)))}>
            {name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-600">
        {isAll && `${t("surveys.allGroups")}. `}
        {t("surveys.students")}: {students}. {t(students < MIN_FORMS ? "surveys.tooFewStudents" : "surveys.threshold")}
      </p>
    </fieldset>
  );
}

function initialDetails(survey: Survey | undefined, bank: BankQuestion[]): Details {
  const today = schoolDate();
  const questions = survey?.questions ?? bank.filter(({ isDefault }) => isDefault);
  return {
    title: survey?.title ?? DEFAULT_TITLE.ru,
    titleEn: survey ? survey.titleEn ?? "" : DEFAULT_TITLE.en,
    startsOn: survey?.startsOn ?? today,
    endsOn: survey?.endsOn ?? addDays(today, 14),
    questions: questions.map(({ kind, text, textEn }, key) => ({ kind, text, textEn, key })),
  };
}

/** Подробности могут быть свёрнуты, и проверки полей браузером тогда не сработают. */
function detailsProblem({ title, startsOn, endsOn, questions }: Details): string | undefined {
  if (!title.trim() || !startsOn || !endsOn || questions.some(({ text }) => !text.trim())) return "surveys.fillDetails";
  if (startsOn > endsOn) return "surveys.endsBeforeStart";
  if (!questions.some(({ kind }) => kind === "RATING")) return "surveys.needRating";
  return questions.length > QUESTIONS_MAX ? "surveys.tooManyQuestions" : undefined;
}

/** Преподавателя запланированного опроса в расписании уже может не быть: тогда выбор строится по самому опросу. */
function teacherOf(survey: Survey | undefined, { teachers }: SurveyOptions): SurveyTeacherOption | undefined {
  if (!survey?.teacherId) return undefined;
  const { teacherId, teacherName, subject, groups } = survey;
  return teachers.find(({ id, subjects }) => id === teacherId && subjects.some(({ name }) => name === subject))
    ?? { id: teacherId, name: teacherName ?? "", subjects: [{ name: subject ?? "", groups }] };
}
