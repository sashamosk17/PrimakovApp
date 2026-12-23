import { Pool, PoolClient, QueryResultRow } from "pg";
import { Grade } from "../../../domain/entities/Grade";
import { SubjectGradeSummary } from "../../../domain/entities/SubjectGradeSummary";
import { IGradeRepository } from "../../../domain/repositories/IGradeRepository";
import { GradeDateRange, planGradeReplacement } from "../../../domain/services/gradeReplacement";
import { parseGradePeriod, trimesterPattern } from "../gradePeriodFilter";

export class PostgresGradeRepository implements IGradeRepository {
  constructor(private readonly pool: Pool) {}

  async findByStudentAndPeriod(studentId: string, period?: string): Promise<Grade[]> {
    let query = `
      SELECT id, student_id, subject_id, subject_name, value, weight, date, period, topic
      FROM grades
      WHERE student_id = $1
    `;
    const params: unknown[] = [studentId];

    const filter = parseGradePeriod(period);
    if (filter?.kind === "trimester") {
      // Номер триместра — отдельное число: цифра внутри года («2026») не совпадает.
      query += ` AND period ~ $2`;
      params.push(trimesterPattern(filter.number));
    } else if (filter?.kind === "final") {
      query += ` AND (period ILIKE '%Итог%' OR period ILIKE '%Год%')`;
    } else if (filter?.kind === "text") {
      query += ` AND period ILIKE '%' || $2 || '%'`;
      params.push(escapeLikePattern(filter.text));
    }
    query += ` ORDER BY date DESC`;

    const res = await this.pool.query(query, params);
    return res.rows.map(this.mapRowToGrade);
  }

  async saveBatch(grades: Grade[]): Promise<number> {
    if (grades.length === 0) return 0;
    return this.inTransaction((client) => insertGrades(client, grades));
  }

  async replaceImported(
    grades: Grade[],
    { from, to }: GradeDateRange
  ): Promise<{ addedCount: number; removedCount: number }> {
    if (grades.length === 0) return { addedCount: 0, removedCount: 0 };
    const studentIds = [...new Set(grades.map((g) => g.studentId))];

    return this.inTransaction(async (client) => {
      // Строки учеников — в одном порядке: параллельные импорты ждут друг друга и не попадают в deadlock
      await client.query("SELECT id FROM users WHERE id = ANY($1::uuid[]) ORDER BY id FOR NO KEY UPDATE", [studentIds]);
      const { rows } = await client.query(
        `SELECT id, student_id, subject_id, subject_name, value, weight, date, period, topic
         FROM grades
         WHERE student_id = ANY($1::uuid[]) AND date >= $2 AND date < $3
         ORDER BY id`,
        [studentIds, from, to]
      );
      const { toInsert, removedIds } = planGradeReplacement(rows.map(this.mapRowToGrade), grades);

      const deleted = await client.query("DELETE FROM grades WHERE id = ANY($1::uuid[])", [removedIds]);
      return { addedCount: await insertGrades(client, toInsert), removedCount: deleted.rowCount ?? 0 };
    });
  }

  async getStudentSummary(studentId: string, period?: string): Promise<SubjectGradeSummary[]> {
    const grades = await this.findByStudentAndPeriod(studentId, period);

    const grouped = new Map<string, Grade[]>();
    for (const grade of grades) {
      const current = grouped.get(grade.subjectName) || [];
      current.push(grade);
      grouped.set(grade.subjectName, current);
    }

    const summaries: SubjectGradeSummary[] = [];
    for (const [subjectName, list] of grouped.entries()) {
      summaries.push(new SubjectGradeSummary(subjectName, list));
    }

    return summaries;
  }

  private async inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  private mapRowToGrade(row: QueryResultRow): Grade {
    return new Grade(
      row.id,
      row.student_id,
      row.subject_id,
      row.subject_name,
      parseFloat(row.value),
      parseFloat(row.weight),
      new Date(row.date).toISOString(),
      row.period,
      row.topic || undefined
    );
  }
}

/** Экранирует спецсимволы LIKE (`\`, `%`, `_`), чтобы ввод искался буквально (escape по умолчанию — `\`). */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Добавляет оценки одним запросом, существующий id пропускает; возвращает число добавленных. */
async function insertGrades(client: PoolClient, grades: Grade[]): Promise<number> {
  // Один порядок вставки у всех импортов: параллельные ждут друг друга, а не попадают в deadlock
  const ordered = [...grades].sort((a, b) => (a.id < b.id ? -1 : 1));
  const result = await client.query(
    `INSERT INTO grades (id, student_id, subject_id, subject_name, value, weight, date, period, topic)
     SELECT * FROM unnest($1::uuid[], $2::uuid[], $3::text[], $4::text[], $5::numeric[], $6::numeric[],
                          $7::timestamptz[], $8::text[], $9::text[])
     ON CONFLICT (id) DO NOTHING`,
    [
      ordered.map((g) => g.id),
      ordered.map((g) => g.studentId),
      ordered.map((g) => g.subjectId),
      ordered.map((g) => g.subjectName),
      ordered.map((g) => g.value),
      ordered.map((g) => g.weight),
      ordered.map((g) => g.date),
      ordered.map((g) => g.period),
      ordered.map((g) => g.topic || null),
    ]
  );
  return result.rowCount ?? 0;
}
