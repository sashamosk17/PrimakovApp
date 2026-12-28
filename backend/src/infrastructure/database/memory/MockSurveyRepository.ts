import { Survey } from "../../../domain/entities/Survey";
import {
  ISurveyRepository, SURVEY_ALREADY_SUBMITTED, SurveyAnswer, SurveyComment, SurveyScore, SurveyTeacher,
} from "../../../domain/repositories/ISurveyRepository";
import { Result } from "../../../shared/Result";

type StoredAnswer = { id: string; surveyId: string; teacherId: string; questionId: string; rating: number | null; comment?: string; isHidden: boolean };

export class MockSurveyRepository implements ISurveyRepository {
  private surveys: Survey[] = [];
  private completions: { surveyId: string; teacherId: string; studentId: string }[] = [];
  private answers: StoredAnswer[] = [];

  /** `teachers` — учителя по id ученика. */
  constructor(private readonly teachers: Record<string, SurveyTeacher[]> = {}) {}

  async getAll(): Promise<Result<(Survey & { forms: number })[]>> {
    return Result.ok(
      [...this.surveys].reverse().map((survey) => ({
        ...survey, forms: this.completions.filter(({ surveyId }) => surveyId === survey.id).length,
      }))
    );
  }

  async findById(id: string): Promise<Result<Survey | null>> {
    return Result.ok(this.surveys.find((survey) => survey.id === id) ?? null);
  }

  async save(survey: Survey): Promise<Result<void>> {
    const exists = this.surveys.some(({ id }) => id === survey.id);
    this.surveys = exists ? this.surveys.map((old) => (old.id === survey.id ? survey : old)) : [...this.surveys, survey];
    return Result.ok();
  }

  async delete(id: string): Promise<Result<boolean>> {
    const before = this.surveys.length;
    this.surveys = this.surveys.filter((survey) => survey.id !== id);
    this.completions = this.completions.filter(({ surveyId }) => surveyId !== id);
    this.answers = this.answers.filter(({ surveyId }) => surveyId !== id);
    return Result.ok(this.surveys.length < before);
  }

  async publish(id: string, at: Date): Promise<Result<void>> {
    this.surveys = this.surveys.map((survey) => (survey.id === id ? { ...survey, publishedAt: at } : survey));
    return Result.ok();
  }

  async getTeachersOf(studentId: string): Promise<Result<SurveyTeacher[]>> {
    return Result.ok(this.teachers[studentId] ?? []);
  }

  async getCompletedTeacherIds(surveyId: string, studentId: string): Promise<Result<string[]>> {
    return Result.ok(
      this.completions.filter((form) => form.surveyId === surveyId && form.studentId === studentId).map(({ teacherId }) => teacherId)
    );
  }

  async submit(form: { surveyId: string; teacherId: string; studentId: string; answers: SurveyAnswer[] }): Promise<Result<void>> {
    const { surveyId, teacherId, studentId } = form;
    const done = await this.getCompletedTeacherIds(surveyId, studentId);
    if (done.value.includes(teacherId)) return Result.fail(SURVEY_ALREADY_SUBMITTED);
    this.completions = [...this.completions, { surveyId, teacherId, studentId }];
    this.answers = [
      ...this.answers,
      ...form.answers.map((answer, index) => ({
        rating: null, ...answer, id: `00000000-0000-4000-8000-${String(this.answers.length + index).padStart(12, "0")}`,
        surveyId, teacherId, isHidden: false,
      })),
    ];
    return Result.ok();
  }

  async getScores(surveyId: string, teacherId?: string): Promise<Result<SurveyScore[]>> {
    const rows = this.ofSurvey(surveyId, teacherId).filter(({ comment }) => comment === undefined);
    const keys = [...new Set(rows.map((row) => `${row.teacherId} ${row.questionId}`))];
    return Result.ok(
      keys.map((key): SurveyScore => {
        const [teacher, questionId] = key.split(" ");
        const answers = rows.filter((row) => row.teacherId === teacher && row.questionId === questionId);
        const ratings = answers.flatMap(({ rating }) => rating ?? []);
        const name = Object.values(this.teachers).flat().find(({ id }) => id === teacher)?.name ?? "";
        const average = ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : null;
        return { teacherId: teacher, teacherName: name, questionId, answers: answers.length, rated: ratings.length, average };
      })
    );
  }

  async getComments(surveyId: string, teacherId?: string): Promise<Result<SurveyComment[]>> {
    return Result.ok(
      this.ofSurvey(surveyId, teacherId).flatMap(({ id, teacherId: teacher, questionId, comment, isHidden }) =>
        comment === undefined ? [] : [{ id, teacherId: teacher, questionId, text: comment, isHidden }]
      )
    );
  }

  async setCommentHidden(surveyId: string, commentId: string, isHidden: boolean): Promise<Result<boolean>> {
    const found = this.answers.some(({ id, surveyId: survey, comment }) => id === commentId && survey === surveyId && comment !== undefined);
    this.answers = this.answers.map((answer) => (found && answer.id === commentId ? { ...answer, isHidden } : answer));
    return Result.ok(found);
  }

  private ofSurvey(surveyId: string, teacherId?: string): StoredAnswer[] {
    return this.answers.filter((answer) => answer.surveyId === surveyId && (!teacherId || answer.teacherId === teacherId));
  }
}
