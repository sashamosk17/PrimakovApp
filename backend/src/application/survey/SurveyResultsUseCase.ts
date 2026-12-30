import { MIN_ANSWERS_TO_SHOW, Survey, SurveyQuestion, surveyStatus } from "../../domain/entities/Survey";
import { ISurveyRepository, SurveyComment, SurveyScore } from "../../domain/repositories/ISurveyRepository";
import type { SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { findSurvey, SURVEY_NOT_CLOSED, SURVEY_NOT_FOUND } from "./ManageSurveysUseCase";

export interface QuestionResult extends Pick<SurveyQuestion, "id" | "text" | "textEn"> {
  rated: number;
  unsure: number;
  /** null — оценок меньше MIN_ANSWERS_TO_SHOW. */
  average: number | null;
}

export interface TeacherResults {
  teacherId: string;
  teacherName: string;
  forms: number;
  /** Анкет слишком мало: ни оценок, ни комментариев. */
  isWithheld: boolean;
  questions: QuestionResult[];
  comments: Omit<SurveyComment, "teacherId">[];
}

export type SurveyResults = Pick<Survey, "id" | "title" | "titleEn" | "startsOn" | "endsOn" | "publishedAt" | "questions" | "teacherName" | "subject" | "groups"> & {
  teachers: TeacherResults[];
};
/** Класс учителю не называем: в узком опросе он сужал бы круг авторов. */
export type OwnSurveyResults = Omit<SurveyResults, "groups">;

/** Результаты СОП (BE-296). До закрытия опроса их не видит никто: по приросту числа ответов угадывался бы автор. */
export class SurveyResultsUseCase {
  constructor(private readonly surveys: ISurveyRepository) {}

  async forAdmin(surveyId: string, now = new Date()): Promise<Result<SurveyResults>> {
    const survey = await findSurvey(this.surveys, surveyId);
    if (survey.isFailure) return Result.fail(survey.error!);
    if (surveyStatus(survey.value, moscowDateKey(now)) !== "CLOSED") return Result.fail(SURVEY_NOT_CLOSED);
    return this.collect(survey.value);
  }

  /** Свои результаты учителя по открытым ему опросам; скрытых комментариев в них нет. */
  async forTeacher(teacherId: string): Promise<Result<OwnSurveyResults[]>> {
    const all = await this.surveys.getAll();
    if (all.isFailure) return storageFailure("Failed to get surveys", all.error);
    const results: OwnSurveyResults[] = [];
    for (const survey of all.value.filter(({ publishedAt }) => publishedAt !== null)) {
      const collected = await this.collect(survey, teacherId);
      if (collected.isFailure) return Result.fail(collected.error!);
      if (collected.value.teachers.length === 0) continue;
      const { groups: _groups, ...own } = collected.value;
      const teachers = own.teachers.map((teacher) => ({
        ...teacher,
        comments: teacher.comments.filter(({ isHidden }) => !isHidden),
      }));
      results.push({ ...own, teachers });
    }
    return Result.ok(results);
  }

  async setCommentHidden(surveyId: string, commentId: string, isHidden: boolean): Promise<Result<void>> {
    const result = await this.surveys.setCommentHidden(surveyId, commentId, isHidden);
    if (result.isFailure) return storageFailure("Failed to hide comment", result.error);
    return result.value ? Result.ok() : Result.fail(SURVEY_NOT_FOUND);
  }

  async exportSheets(surveyId: string, language: "ru" | "en", now = new Date()): Promise<Result<SheetToWrite[]>> {
    const results = await this.forAdmin(surveyId, now);
    return results.isFailure ? Result.fail(results.error!) : Result.ok(resultSheets(results.value, language));
  }

  private async collect(survey: Survey, teacherId?: string): Promise<Result<SurveyResults>> {
    const [scores, comments] = await Promise.all([
      this.surveys.getScores(survey.id, teacherId),
      this.surveys.getComments(survey.id, teacherId),
    ]);
    if (scores.isFailure) return storageFailure("Failed to get survey scores", scores.error);
    if (comments.isFailure) return storageFailure("Failed to get survey comments", comments.error);
    const { id, title, titleEn, startsOn, endsOn, publishedAt, questions, teacherName, subject, groups } = survey;
    const ids = [...new Set(scores.value.map((score) => score.teacherId))];
    const teachers = ids.map((key) =>
      teacherResults(
        questions,
        scores.value.filter((score) => score.teacherId === key),
        comments.value.filter((comment) => comment.teacherId === key)
      )
    );
    return Result.ok({ id, title, titleEn, startsOn, endsOn, publishedAt, questions, teacherName, subject, groups, teachers });
  }
}

function teacherResults(questions: SurveyQuestion[], scores: SurveyScore[], comments: SurveyComment[]): TeacherResults {
  const { teacherId, teacherName } = scores[0];
  const forms = Math.max(...scores.map(({ answers }) => answers));
  const isWithheld = forms < MIN_ANSWERS_TO_SHOW;
  if (isWithheld) return { teacherId, teacherName, forms, isWithheld, questions: [], comments: [] };
  return {
    teacherId, teacherName, forms, isWithheld,
    questions: questions.flatMap(({ id, text, textEn }) => {
      const score = scores.find(({ questionId }) => questionId === id);
      if (!score) return [];
      const { rated, answers, average } = score;
      return [{ id, text, textEn, rated, unsure: answers - rated, average: rated < MIN_ANSWERS_TO_SHOW ? null : average }];
    }),
    comments: comments.map(({ teacherId: _teacherId, ...comment }) => comment),
  };
}

const TEXTS = {
  ru: {
    scores: "Оценки", comments: "Комментарии", few: "мало ответов", hidden: "скрыт", shown: "виден",
    scoresHeader: ["Учитель", "Анкет", "Вопрос", "Средняя", "Оценок", "Затруднились"],
    commentsHeader: ["Учитель", "Вопрос", "Комментарий", "Для учителя"],
    survey: "Опрос", title: "Название", teacher: "Преподаватель", subject: "Предмет", audience: "Кому виден", dates: "Сроки",
    allTeachers: "Все преподаватели класса", allSubjects: "Все предметы", allGroups: "Все классы",
  },
  en: {
    scores: "Scores", comments: "Comments", few: "too few answers", hidden: "hidden", shown: "visible",
    scoresHeader: ["Teacher", "Forms", "Question", "Average", "Ratings", "Not sure"],
    commentsHeader: ["Teacher", "Question", "Comment", "For the teacher"],
    survey: "Survey", title: "Title", teacher: "Teacher", subject: "Subject", audience: "Visible to", dates: "Dates",
    allTeachers: "All teachers of the class", allSubjects: "All subjects", allGroups: "All classes",
  },
};

function resultSheets(results: SurveyResults, language: "ru" | "en"): SheetToWrite[] {
  const { teachers, questions, groups } = results;
  const texts = TEXTS[language];
  const label = ({ text, textEn }: { text: string; textEn: string | null }) => (language === "en" && textEn) || text;
  const nameOf = new Map(questions.map((question) => [question.id, label(question)]));
  return [
    {
      name: texts.scores,
      columnWidths: [30, 8, 60, 16, 10, 14],
      rows: [
        texts.scoresHeader,
        ...teachers.flatMap(({ teacherName, forms, isWithheld, questions: rows }) =>
          isWithheld
            ? [[teacherName, String(forms), "", texts.few, "", ""]]
            : rows.map((result) => [
                teacherName, String(forms), label(result), result.average?.toFixed(2) ?? texts.few, String(result.rated), String(result.unsure),
              ])
        ),
      ],
    },
    {
      name: texts.comments,
      columnWidths: [30, 40, 80, 14],
      rows: [
        texts.commentsHeader,
        ...teachers.flatMap(({ teacherName, comments }) =>
          comments.map(({ questionId, text, isHidden }) => [
            teacherName, nameOf.get(questionId) ?? "", text, isHidden ? texts.hidden : texts.shown,
          ])
        ),
      ],
    },
    {
      name: texts.survey,
      columnWidths: [20, 60],
      rows: [
        [texts.title, (language === "en" && results.titleEn) || results.title],
        [texts.teacher, results.teacherName ?? texts.allTeachers],
        [texts.subject, results.subject ?? texts.allSubjects],
        [texts.audience, groups.join(", ") || texts.allGroups],
        [texts.dates, [results.startsOn, results.endsOn].map((date) => date.split("-").reverse().join(".")).join(" – ")],
      ],
    },
  ];
}
