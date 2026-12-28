import { randomUUID } from "crypto";
import { Survey, SurveyStatus, surveyStatus } from "../../domain/entities/Survey";
import { ISurveyRepository } from "../../domain/repositories/ISurveyRepository";
import type { SurveyInput } from "../../domain/validation/surveySchemas";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";

export const SURVEY_NOT_FOUND = "Survey not found";
export const SURVEY_STARTED = "The survey has already started and cannot be changed";
export const SURVEY_NOT_CLOSED = "The survey is not closed yet";
export const SURVEY_ENDS_IN_PAST = "The survey must end today or later";

export type SurveyView = Survey & { status: SurveyStatus };

/** Опросы СОП для администрации (BE-295). */
export class ManageSurveysUseCase {
  constructor(private readonly surveys: ISurveyRepository) {}

  async list(now = new Date()): Promise<Result<(SurveyView & { forms: number })[]>> {
    const result = await this.surveys.getAll();
    if (result.isFailure) return storageFailure("Failed to get surveys", result.error);
    return Result.ok(result.value.map((survey) => ({ ...survey, status: surveyStatus(survey, moscowDateKey(now)) })));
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
    const questions = input.questions.map((question) => ({ ...question, id: randomUUID() }));
    const survey: Survey = { ...input, id, questions, publishedAt: null };
    const result = await this.surveys.save(survey);
    if (result.isFailure) return storageFailure("Failed to save survey", result.error);
    return Result.ok({ ...survey, status: surveyStatus(survey, today) });
  }
}

export async function findSurvey(surveys: ISurveyRepository, id: string): Promise<Result<Survey>> {
  const result = await surveys.findById(id);
  if (result.isFailure) return storageFailure("Failed to get survey", result.error);
  return result.value ? Result.ok(result.value) : Result.fail(SURVEY_NOT_FOUND);
}
