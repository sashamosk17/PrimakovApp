import { Survey, surveyStatus } from "../../domain/entities/Survey";
import { ISurveyRepository, SURVEY_ALREADY_SUBMITTED, SurveyAnswer, SurveyTeacher } from "../../domain/repositories/ISurveyRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure, storageFailure } from "../../shared/storageFailure";
import { addDaysToDateKey, moscowDateKey } from "../../shared/utils/moscowTime";
import { findSurvey, LOOKBACK_DAYS } from "./ManageSurveysUseCase";

export const SURVEY_NOT_OPEN = "The survey is not open";
export const NOT_MY_TEACHER = "This teacher does not teach your class";
export const INVALID_ANSWERS = "Answer every question of the survey once";

export interface OpenSurvey extends Pick<Survey, "id" | "title" | "titleEn" | "endsOn" | "subject" | "questions"> {
  teachers: (SurveyTeacher & { isCompleted: boolean })[];
}

/** Анкеты ученика: по одной на каждого учителя его класса (BE-295) или на выбранного преподавателя (BE-305). */
export class TakeSurveyUseCase {
  constructor(private readonly surveys: ISurveyRepository) {}

  async listOpen(studentId: string, now = new Date()): Promise<Result<OpenSurvey[]>> {
    const all = await this.surveys.getAll();
    if (all.isFailure) return storageFailure("Failed to get surveys", all.error);

    const group = await this.groupOf(studentId);
    if (group.isFailure) return Result.fail(group.error!);

    const open: OpenSurvey[] = [];
    for (const survey of all.value.filter((item) => surveyStatus(item, moscowDateKey(now)) === "OPEN" && isFor(item, group.value))) {
      const teachers = await this.teachersFor(survey, studentId);
      if (teachers.isFailure) return Result.fail(teachers.error!);
      if (survey.teacherId && teachers.value.length === 0) continue;
      const completed = await this.surveys.getCompletedTeacherIds(survey.id, studentId);
      if (completed.isFailure) return storageFailure("Failed to get completed forms", completed.error);
      const { id, title, titleEn, endsOn, subject, questions } = survey;
      open.push({
        id, title, titleEn, endsOn, subject, questions,
        teachers: teachers.value.map((teacher) => ({ ...teacher, isCompleted: completed.value.includes(teacher.id) })),
      });
    }
    return Result.ok(open);
  }

  async submit(
    surveyId: string, studentId: string, form: { teacherId: string; answers: SurveyAnswer[] }, now = new Date()
  ): Promise<Result<void>> {
    const survey = await findSurvey(this.surveys, surveyId);
    if (survey.isFailure) return Result.fail(survey.error!);
    if (surveyStatus(survey.value, moscowDateKey(now)) !== "OPEN") return Result.fail(SURVEY_NOT_OPEN);
    if (!answersFit(survey.value, form.answers)) return Result.fail(INVALID_ANSWERS);

    const group = await this.groupOf(studentId);
    if (group.isFailure) return Result.fail(group.error!);
    if (!isFor(survey.value, group.value)) return Result.fail(NOT_MY_TEACHER);
    const teachers = await this.teachersFor(survey.value, studentId);
    if (teachers.isFailure) return Result.fail(teachers.error!);
    if (!teachers.value.some(({ id }) => id === form.teacherId)) return Result.fail(NOT_MY_TEACHER);

    const answers = form.answers.filter((answer) => !("comment" in answer) || answer.comment !== "");
    const result = await this.surveys.submit({ surveyId, studentId, teacherId: form.teacherId, answers });
    return result.isFailure ? repositoryFailure("Failed to submit survey form", result.error, [SURVEY_ALREADY_SUBMITTED]) : result;
  }

  private async groupOf(studentId: string): Promise<Result<string | null>> {
    const result = await this.surveys.getGroupOf(studentId);
    return result.isFailure ? storageFailure("Failed to get class of student", result.error) : result;
  }

  private async teachersFor({ teacherId, subject, startsOn, endsOn }: Survey, studentId: string): Promise<Result<SurveyTeacher[]>> {
    if (teacherId && subject) {
      const teacher = await this.surveys.findTeacher(teacherId);
      if (teacher.isFailure) return storageFailure("Failed to get teacher", teacher.error);
      return Result.ok(teacher.value ? [{ ...teacher.value, subjects: [subject] }] : []);
    }
    const result = await this.surveys.getTeachersOf(studentId, addDaysToDateKey(startsOn, -LOOKBACK_DAYS), endsOn);
    return result.isFailure ? storageFailure("Failed to get teachers of student", result.error) : result;
  }
}

/** Опрос без списка классов виден всем. */
const isFor = ({ groups }: Survey, group: string | null) => groups.length === 0 || (group !== null && groups.includes(group));

/** Все вопросы с оценкой отвечены, каждый вопрос не больше одного раза, вид ответа совпадает с вопросом. */
function answersFit({ questions }: Survey, answers: SurveyAnswer[]): boolean {
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  if (byId.size !== answers.length) return false;
  const known = questions.filter(({ id, kind }) => {
    const answer = byId.get(id);
    return answer !== undefined && "comment" in answer === (kind === "TEXT");
  });
  const rated = questions.filter(({ kind }) => kind === "RATING");
  return known.length === answers.length && rated.every(({ id }) => byId.has(id));
}
