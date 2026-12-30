import { BankQuestion, Survey } from "../entities/Survey";
import { Result } from "../../shared/Result";

export const SURVEY_ALREADY_SUBMITTED = "The form for this teacher is already submitted";

export interface SurveyTeacher {
  id: string;
  name: string;
  subjects: string[];
}

/** Предмет преподавателя и классы, где он его ведёт. */
export interface SurveyTeaching {
  teacherId: string;
  teacherName: string;
  subject: string;
  groups: string[];
}

/** `rating: null` — «затрудняюсь ответить»; пустых комментариев нет. */
export type SurveyAnswer = { questionId: string; rating: number | null } | { questionId: string; comment: string };

/** Ответы на вопрос с оценкой об одном учителе. */
export interface SurveyScore {
  teacherId: string;
  teacherName: string;
  questionId: string;
  /** Все ответы, включая «затрудняюсь ответить»: столько же и анкет. */
  answers: number;
  rated: number;
  average: number | null;
}

export interface SurveyComment {
  id: string;
  teacherId: string;
  questionId: string;
  text: string;
  isHidden: boolean;
}

export interface ISurveyRepository {
  /** Новые сверху; `forms` — сколько анкет заполнено. */
  getAll(): Promise<Result<(Survey & { forms: number })[]>>;
  findById(id: string): Promise<Result<Survey | null>>;
  /** Создаёт или заменяет вместе с вопросами. */
  save(survey: Survey): Promise<Result<void>>;
  /** Вместе с ответами. false — опроса нет. */
  delete(id: string): Promise<Result<boolean>>;
  publish(id: string, at: Date): Promise<Result<void>>;
  /** Кто ведёт уроки в классе ученика с `from` по `to`; замены не считаются. */
  getTeachersOf(studentId: string, from: string, to: string): Promise<Result<SurveyTeacher[]>>;
  /** Класс действующего ученика; null — класса нет. */
  getGroupOf(studentId: string): Promise<Result<string | null>>;
  /** null — преподавателя нет или он заблокирован. */
  findTeacher(id: string): Promise<Result<Pick<SurveyTeacher, "id" | "name"> | null>>;
  /** Уроки расписания с `from` по `to` без замен, по имени преподавателя и предмету. */
  getTeaching(from: string, to: string): Promise<Result<SurveyTeaching[]>>;
  /** Классы и число действующих учеников. */
  getGroups(): Promise<Result<{ name: string; students: number }[]>>;
  /** Пул вопросов в порядке добавления. */
  getQuestions(): Promise<Result<BankQuestion[]>>;
  addQuestion(question: BankQuestion): Promise<Result<void>>;
  /** false — вопроса нет. */
  updateQuestion(question: BankQuestion): Promise<Result<boolean>>;
  deleteQuestion(id: string): Promise<Result<boolean>>;
  getCompletedTeacherIds(surveyId: string, studentId: string): Promise<Result<string[]>>;
  /** Записывает ответы и отдельно факт прохождения так, чтобы их нельзя было сопоставить. SURVEY_ALREADY_SUBMITTED. */
  submit(form: { surveyId: string; teacherId: string; studentId: string; answers: SurveyAnswer[] }): Promise<Result<void>>;
  /** По имени учителя и порядку вопросов. */
  getScores(surveyId: string, teacherId?: string): Promise<Result<SurveyScore[]>>;
  /** В порядке, не связанном со временем отправки. */
  getComments(surveyId: string, teacherId?: string): Promise<Result<SurveyComment[]>>;
  /** false — комментария нет в этом опросе. */
  setCommentHidden(surveyId: string, commentId: string, isHidden: boolean): Promise<Result<boolean>>;
}
