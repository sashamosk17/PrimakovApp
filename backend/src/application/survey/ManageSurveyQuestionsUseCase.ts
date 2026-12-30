import { randomUUID } from "crypto";
import { BankQuestion } from "../../domain/entities/Survey";
import { ISurveyRepository } from "../../domain/repositories/ISurveyRepository";
import type { SurveyQuestionInput } from "../../domain/validation/surveySchemas";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export const SURVEY_QUESTION_NOT_FOUND = "Survey question not found";

/** Пул вопросов СОП (BE-305). В опрос вопросы копируются, поэтому правка пула созданные опросы не меняет. */
export class ManageSurveyQuestionsUseCase {
  constructor(private readonly surveys: ISurveyRepository) {}

  async list(): Promise<Result<BankQuestion[]>> {
    const result = await this.surveys.getQuestions();
    return result.isFailure ? storageFailure("Failed to get survey questions", result.error) : result;
  }

  async create(input: SurveyQuestionInput): Promise<Result<BankQuestion>> {
    const question = { ...input, id: randomUUID() };
    const result = await this.surveys.addQuestion(question);
    return result.isFailure ? storageFailure("Failed to add survey question", result.error) : Result.ok(question);
  }

  async update(id: string, input: SurveyQuestionInput): Promise<Result<BankQuestion>> {
    const question = { ...input, id };
    const result = await this.surveys.updateQuestion(question);
    if (result.isFailure) return storageFailure("Failed to update survey question", result.error);
    return result.value ? Result.ok(question) : Result.fail(SURVEY_QUESTION_NOT_FOUND);
  }

  async remove(id: string): Promise<Result<void>> {
    const result = await this.surveys.deleteQuestion(id);
    if (result.isFailure) return storageFailure("Failed to delete survey question", result.error);
    return result.value ? Result.ok() : Result.fail(SURVEY_QUESTION_NOT_FOUND);
  }
}
