export type QuestionKind = "RATING" | "TEXT";

export interface SurveyQuestion {
  id: string;
  kind: QuestionKind;
  text: string;
  textEn: string | null;
}

/** Вопрос из пула; isDefault — входит в заготовку нового опроса. */
export type BankQuestion = SurveyQuestion & { isDefault: boolean };

export interface Survey {
  id: string;
  title: string;
  titleEn: string | null;
  /** Первый и последний день по Москве, YYYY-MM-DD. */
  startsOn: string;
  endsOn: string;
  /** Результаты открыты учителям. */
  publishedAt: Date | null;
  /** Опрос об одном преподавателе и предмете; null — анкета на каждого преподавателя класса. */
  teacherId: string | null;
  teacherName: string | null;
  subject: string | null;
  /** Классы, которым виден опрос; пусто — всем. */
  groups: string[];
  questions: SurveyQuestion[];
}

export type SurveyStatus = "SCHEDULED" | "OPEN" | "CLOSED";

export function surveyStatus({ startsOn, endsOn }: Pick<Survey, "startsOn" | "endsOn">, today: string): SurveyStatus {
  if (today < startsOn) return "SCHEDULED";
  return today > endsOn ? "CLOSED" : "OPEN";
}

/** Меньше анкет или оценок — результат не показывается никому: по нему можно угадать автора. */
export const MIN_ANSWERS_TO_SHOW = 5;
