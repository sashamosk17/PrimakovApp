import { randomUUID } from "crypto";
import { Survey, SurveyStatus, surveyStatus } from "../../domain/entities/Survey";
import { ISurveyRepository, SurveyTeaching } from "../../domain/repositories/ISurveyRepository";
import type { SurveyInput } from "../../domain/validation/surveySchemas";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { addDaysToDateKey, moscowDateKey } from "../../shared/utils/moscowTime";

export const SURVEY_NOT_FOUND = "Survey not found";
export const SURVEY_STARTED = "The survey has already started and cannot be changed";
export const SURVEY_NOT_CLOSED = "The survey is not closed yet";
export const SURVEY_ENDS_IN_PAST = "The survey must end today or later";
export const SURVEY_TARGET_INVALID = "The selected classes do not have this teacher or subject in the schedule";

/** Преподаватель попадает в опрос по урокам за это время до начала опроса и до его конца. */
export const LOOKBACK_DAYS = 120;
/** Расписание бывает заполнено наперёд: ближайшие уроки тоже идут в выбор. */
const LOOKAHEAD_DAYS = 14;
const byClass = (a: string, b: string) => a.localeCompare(b, "ru", { numeric: true });

export type SurveyView = Survey & { status: SurveyStatus };

export interface SurveyOptions {
  teachers: { id: string; name: string; subjects: { name: string; groups: string[] }[] }[];
  groups: { name: string; students: number }[];
}

/** Опросы СОП для администрации (BE-295, BE-305). */
export class ManageSurveysUseCase {
  constructor(private readonly surveys: ISurveyRepository) {}

  async list(now = new Date()): Promise<Result<(SurveyView & { forms: number })[]>> {
    const result = await this.surveys.getAll();
    if (result.isFailure) return storageFailure("Failed to get surveys", result.error);
    return Result.ok(result.value.map((survey) => ({ ...survey, status: surveyStatus(survey, moscowDateKey(now)) })));
  }

  /** Из чего выбирать: преподаватели с предметами и классами из расписания, классы с числом учеников. */
  async options(now = new Date()): Promise<Result<SurveyOptions>> {
    const [teaching, groups] = await Promise.all([this.teaching(now), this.surveys.getGroups()]);
    if (teaching.isFailure) return Result.fail(teaching.error!);
    if (groups.isFailure) return storageFailure("Failed to get classes", groups.error);
    const teachers = new Map<string, SurveyOptions["teachers"][number]>();
    for (const { teacherId, teacherName, subject, groups: taught } of teaching.value) {
      const teacher = teachers.get(teacherId) ?? { id: teacherId, name: teacherName, subjects: [] };
      teachers.set(teacherId, { ...teacher, subjects: [...teacher.subjects, { name: subject, groups: [...taught].sort(byClass) }] });
    }
    return Result.ok({ teachers: [...teachers.values()], groups: [...groups.value].sort((a, b) => byClass(a.name, b.name)) });
  }

  async create(input: SurveyInput, now = new Date()): Promise<Result<SurveyView>> {
    return this.save(randomUUID(), input, now);
  }

  /** Только до начала: иначе часть класса ответила бы на другие вопросы. */
  async update(id: string, input: SurveyInput, now = new Date()): Promise<Result<SurveyView>> {
    const survey = await findSurvey(this.surveys, id);
    if (survey.isFailure) return Result.fail(survey.error!);
    if (surveyStatus(survey.value, moscowDateKey(now)) !== "SCHEDULED") return Result.fail(SURVEY_STARTED);
    return this.save(id, input, now);
  }

  async remove(id: string): Promise<Result<void>> {
    const result = await this.surveys.delete(id);
    if (result.isFailure) return storageFailure("Failed to delete survey", result.error);
    return result.value ? Result.ok() : Result.fail(SURVEY_NOT_FOUND);
  }

  /** Открывает результаты учителям; до этого администрация успевает скрыть комментарии. */
  async publish(id: string, now = new Date()): Promise<Result<void>> {
    const survey = await findSurvey(this.surveys, id);
    if (survey.isFailure) return Result.fail(survey.error!);
    if (surveyStatus(survey.value, moscowDateKey(now)) !== "CLOSED") return Result.fail(SURVEY_NOT_CLOSED);
    if (survey.value.publishedAt) return Result.ok();
    const result = await this.surveys.publish(id, now);
    return result.isFailure ? storageFailure("Failed to publish survey", result.error) : result;
  }

  private async save(id: string, input: SurveyInput, now: Date): Promise<Result<SurveyView>> {
    const today = moscowDateKey(now);
    if (input.endsOn < today) return Result.fail(SURVEY_ENDS_IN_PAST);
    const teacherName = await this.checkTarget(input, now);
    if (teacherName.isFailure) return Result.fail(teacherName.error!);
    const questions = input.questions.map((question) => ({ ...question, id: randomUUID() }));
    const survey: Survey = {
      ...input, id, questions, publishedAt: null, teacherName: teacherName.value, groups: [...input.groups].sort(byClass),
    };
    const result = await this.surveys.save(survey);
    if (result.isFailure) return storageFailure("Failed to save survey", result.error);
    return Result.ok({ ...survey, status: surveyStatus(survey, today) });
  }

  /** Имя преподавателя; отказ, если он не ведёт предмет в выбранных классах. Опрос обо всех — null. */
  private async checkTarget({ teacherId, subject, groups, endsOn }: SurveyInput, now: Date): Promise<Result<string | null>> {
    if (teacherId === null) {
      if (groups.length === 0) return Result.ok(null);
      const known = await this.surveys.getGroups();
      if (known.isFailure) return storageFailure("Failed to get classes", known.error);
      const names = known.value.map(({ name }) => name);
      return groups.every((group) => names.includes(group)) ? Result.ok(null) : Result.fail(SURVEY_TARGET_INVALID);
    }
    const teaching = await this.teaching(now, endsOn);
    if (teaching.isFailure) return Result.fail(teaching.error!);
    const found = teaching.value.find((item) => item.teacherId === teacherId && item.subject === subject);
    return found && groups.every((group) => found.groups.includes(group)) ? Result.ok(found.teacherName) : Result.fail(SURVEY_TARGET_INVALID);
  }

  private async teaching(now: Date, endsOn = ""): Promise<Result<SurveyTeaching[]>> {
    const today = moscowDateKey(now);
    const ahead = addDaysToDateKey(today, LOOKAHEAD_DAYS);
    const result = await this.surveys.getTeaching(addDaysToDateKey(today, -LOOKBACK_DAYS), endsOn > ahead ? endsOn : ahead);
    return result.isFailure ? storageFailure("Failed to get teachers", result.error) : result;
  }
}

export async function findSurvey(surveys: ISurveyRepository, id: string): Promise<Result<Survey>> {
  const result = await surveys.findById(id);
  if (result.isFailure) return storageFailure("Failed to get survey", result.error);
  return result.value ? Result.ok(result.value) : Result.fail(SURVEY_NOT_FOUND);
}
