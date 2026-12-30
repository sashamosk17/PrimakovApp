import { Pool, PoolClient } from "pg";
import { Survey } from "../../../domain/entities/Survey";
import {
  ISurveyRepository, SURVEY_ALREADY_SUBMITTED, SurveyAnswer, SurveyComment, SurveyScore, SurveyTeacher,
} from "../../../domain/repositories/ISurveyRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";
import { isUniqueViolation } from "./pgErrors";

const SELECT_SURVEY = `
  SELECT s.id, s.title, s.title_en, s.starts_on::text AS starts_on, s.ends_on::text AS ends_on, s.published_at,
         (SELECT count(*)::int FROM survey_completions c WHERE c.survey_id = s.id) AS forms,
         COALESCE((SELECT json_agg(json_build_object('id', q.id, 'kind', q.kind, 'text', q.text, 'textEn', q.text_en) ORDER BY q.position)
                     FROM survey_questions q WHERE q.survey_id = s.id), '[]') AS questions
    FROM surveys s`;

const toSurvey = (row: Record<string, any>): Survey & { forms: number } => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
  id: row.id, title: row.title, titleEn: row.title_en, startsOn: row.starts_on, endsOn: row.ends_on,
  publishedAt: row.published_at, questions: row.questions, forms: row.forms,
});

export class PostgresSurveyRepository implements ISurveyRepository {
  constructor(private readonly pool: Pool) {}

  getAll(): Promise<Result<(Survey & { forms: number })[]>> {
    return this.run("get surveys", async () =>
      (await this.pool.query(`${SELECT_SURVEY} ORDER BY s.starts_on DESC, s.created_at DESC`)).rows.map(toSurvey)
    );
  }

  findById(id: string): Promise<Result<Survey | null>> {
    return this.run("get survey", async () => {
      const { rows } = await this.pool.query(`${SELECT_SURVEY} WHERE s.id = $1`, [id]);
      if (!rows[0]) return null;
      const { forms: _forms, ...survey } = toSurvey(rows[0]);
      return survey;
    });
  }

  save({ id, title, titleEn, startsOn, endsOn, questions }: Survey): Promise<Result<void>> {
    return this.transaction("save survey", async (client) => {
      await client.query(
        `INSERT INTO surveys (id, title, title_en, starts_on, ends_on) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, title_en = EXCLUDED.title_en,
           starts_on = EXCLUDED.starts_on, ends_on = EXCLUDED.ends_on`,
        [id, title, titleEn, startsOn, endsOn]
      );
      await client.query("DELETE FROM survey_questions WHERE survey_id = $1", [id]);
      await client.query(
        `INSERT INTO survey_questions (id, survey_id, position, kind, text, text_en)
         SELECT t.id, $1, t.ord, t.kind, t.text, t.text_en
           FROM unnest($2::uuid[], $3::text[], $4::text[], $5::text[]) WITH ORDINALITY AS t(id, kind, text, text_en, ord)`,
        [id, questions.map((q) => q.id), questions.map((q) => q.kind), questions.map((q) => q.text), questions.map((q) => q.textEn)]
      );
    });
  }

  delete(id: string): Promise<Result<boolean>> {
    return this.run("delete survey", async () => !!(await this.pool.query("DELETE FROM surveys WHERE id = $1", [id])).rowCount);
  }

  publish(id: string, at: Date): Promise<Result<void>> {
    return this.run("publish survey", async () => {
      await this.pool.query("UPDATE surveys SET published_at = $2 WHERE id = $1", [id, at]);
    });
  }

  getTeachersOf(studentId: string, from: string, to: string): Promise<Result<SurveyTeacher[]>> {
    return this.run("get teachers of student", async () => {
      const { rows } = await this.pool.query(
        `SELECT t.id, concat_ws(' ', t.last_name, t.first_name, t.middle_name) AS name, array_agg(DISTINCT l.subject ORDER BY l.subject) AS subjects
           FROM users student
           JOIN schedules s ON s.group_id = student.group_name AND s.date BETWEEN $2::date AND $3::date
           JOIN lessons l ON l.schedule_id = s.id AND l.substitution_comment IS NULL
           JOIN users t ON t.id = l.teacher_id AND t.role = 'TEACHER' AND t.is_active AND t.deleted_at IS NULL
          WHERE student.id = $1
          GROUP BY t.id
          ORDER BY name, t.id`,
        [studentId, from, to]
      );
      return rows;
    });
  }

  getCompletedTeacherIds(surveyId: string, studentId: string): Promise<Result<string[]>> {
    return this.run("get completed forms", async () =>
      (await this.pool.query("SELECT teacher_id FROM survey_completions WHERE survey_id = $1 AND student_id = $2", [surveyId, studentId]))
        .rows.map(({ teacher_id }) => teacher_id)
    );
  }

  submit(form: { surveyId: string; teacherId: string; studentId: string; answers: SurveyAnswer[] }): Promise<Result<void>> {
    const { surveyId, teacherId, studentId, answers } = form;
    return this.transaction("submit survey form", async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`survey ${surveyId} ${teacherId}`]);
      await client.query("INSERT INTO survey_completions (survey_id, teacher_id, student_id) VALUES ($1, $2, $3)", [
        surveyId, teacherId, studentId,
      ]);
      // Порядок строк и служебный номер транзакции (xmin) связали бы ученика с его ответами:
      // отметки об этом учителе каждый раз переписываются заново вперемешку
      await client.query(
        `WITH marks AS (DELETE FROM survey_completions WHERE survey_id = $1 AND teacher_id = $2 RETURNING student_id)
         SELECT array_agg(student_id ORDER BY random()) AS students FROM marks`,
        [surveyId, teacherId]
      ).then(({ rows }) =>
        client.query("INSERT INTO survey_completions (survey_id, teacher_id, student_id) SELECT $1, $2, unnest($3::uuid[])", [
          surveyId, teacherId, rows[0].students,
        ])
      );
      await client.query(
        `INSERT INTO survey_answers (id, question_id, teacher_id, rating, comment)
         SELECT gen_random_uuid(), t.question_id, $1, t.rating, t.comment
           FROM unnest($2::uuid[], $3::int[], $4::text[]) AS t(question_id, rating, comment)`,
        [
          teacherId,
          answers.map(({ questionId }) => questionId),
          answers.map((answer) => ("rating" in answer ? answer.rating : null)),
          answers.map((answer) => ("comment" in answer ? answer.comment : null)),
        ]
      );
    });
  }

  getScores(surveyId: string, teacherId?: string): Promise<Result<SurveyScore[]>> {
    return this.run("get survey scores", async () => {
      const { rows } = await this.pool.query(
        `SELECT t.id AS "teacherId", concat_ws(' ', t.last_name, t.first_name, t.middle_name) AS "teacherName", q.id AS "questionId",
                count(*)::int AS answers, count(a.rating)::int AS rated, avg(a.rating)::float8 AS average
           FROM survey_questions q
           JOIN survey_answers a ON a.question_id = q.id
           JOIN users t ON t.id = a.teacher_id
          WHERE q.survey_id = $1 AND q.kind = 'RATING' AND ($2::uuid IS NULL OR a.teacher_id = $2)
          GROUP BY t.id, q.id
          ORDER BY "teacherName", t.id, q.position`,
        [surveyId, teacherId ?? null]
      );
      return rows;
    });
  }

  getComments(surveyId: string, teacherId?: string): Promise<Result<SurveyComment[]>> {
    return this.run("get survey comments", async () => {
      const { rows } = await this.pool.query(
        `SELECT a.id, a.teacher_id AS "teacherId", a.question_id AS "questionId", a.comment AS text, a.is_hidden AS "isHidden"
           FROM survey_questions q
           JOIN survey_answers a ON a.question_id = q.id
          WHERE q.survey_id = $1 AND a.comment IS NOT NULL AND ($2::uuid IS NULL OR a.teacher_id = $2)
          ORDER BY q.position, a.id`,
        [surveyId, teacherId ?? null]
      );
      return rows;
    });
  }

  setCommentHidden(surveyId: string, commentId: string, isHidden: boolean): Promise<Result<boolean>> {
    return this.run("hide survey comment", async () => {
      const { rowCount } = await this.pool.query(
        `UPDATE survey_answers a SET is_hidden = $3 FROM survey_questions q
          WHERE q.id = a.question_id AND q.survey_id = $1 AND a.id = $2 AND a.comment IS NOT NULL`,
        [surveyId, commentId, isHidden]
      );
      return !!rowCount;
    });
  }

  private transaction(operation: string, work: (client: PoolClient) => Promise<void>): Promise<Result<void>> {
    return this.run(operation, async () => {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        await work(client);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    });
  }

  private async run<T>(operation: string, work: () => Promise<T>): Promise<Result<T>> {
    try {
      return Result.ok(await work());
    } catch (error) {
      if (isUniqueViolation(error)) return Result.fail(SURVEY_ALREADY_SUBMITTED);
      console.error(`Failed to ${operation}:`, describeError(error));
      return Result.fail(`Failed to ${operation}`);
    }
  }
}
