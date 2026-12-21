import { Pool, QueryResultRow } from "pg";
import { Grade } from "../../../domain/entities/Grade";
import { SubjectGradeSummary } from "../../../domain/entities/SubjectGradeSummary";
import { IGradeRepository } from "../../../domain/repositories/IGradeRepository";

export class PostgresGradeRepository implements IGradeRepository {
  constructor(private readonly pool: Pool) {}

  async findByStudentAndPeriod(studentId: string, period?: string): Promise<Grade[]> {
    let query = `
      SELECT id, student_id, subject_id, subject_name, value, weight, date, period, topic
      FROM grades
      WHERE student_id = $1
    `;
    const params: unknown[] = [studentId];

    if (period) {
      const trimester = trimesterNumber(period);
      if (trimester) {
        // Номер триместра — отдельное число: цифра внутри года («2026») не совпадает.
        query += ` AND period ~ $2`;
        params.push(`(^|[^0-9])${trimester}([^0-9]|$)`);
      } else if (period.toLowerCase().includes("итог")) {
        query += ` AND (period ILIKE '%Итог%' OR period ILIKE '%Год%')`;
      } else {
        query += ` AND period ILIKE '%' || $2 || '%'`;
        params.push(escapeLikePattern(period));
      }
    }
    query += ` ORDER BY date DESC`;

    const res = await this.pool.query(query, params);
    return res.rows.map(this.mapRowToGrade);
  }

  async saveBatch(grades: Grade[]): Promise<number> {
    if (grades.length === 0) return 0;

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const insertQuery = `
        INSERT INTO grades (id, student_id, subject_id, subject_name, value, weight, date, period, topic)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (id) DO NOTHING
      `;

      // Один порядок вставки у всех импортов: параллельные ждут друг друга, а не попадают в deadlock
      const ordered = [...grades].sort((a, b) => (a.id < b.id ? -1 : 1));
      let inserted = 0;
      for (const g of ordered) {
        const result = await client.query(insertQuery, [
          g.id,
          g.studentId,
          g.subjectId,
          g.subjectName,
          g.value,
          g.weight,
          g.date,
          g.period,
          g.topic || null,
        ]);
        inserted += result.rowCount ?? 0;
      }
      await client.query("COMMIT");
      return inserted;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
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

/** Номер триместра (1–3), записанный в фильтре отдельным числом: «2», «2 триместр»; не цифра года. */
function trimesterNumber(period: string): string | undefined {
  return /(?:^|\D)([123])(?:\D|$)/.exec(period)?.[1];
}

/** Экранирует спецсимволы LIKE (`\`, `%`, `_`), чтобы ввод искался буквально (escape по умолчанию — `\`). */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
