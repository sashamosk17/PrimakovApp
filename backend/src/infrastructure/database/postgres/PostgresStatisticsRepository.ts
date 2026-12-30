import { Pool } from "pg";
import {
  FilterOptions, IStatisticsRepository, RequestStatistics, StatisticsFilter, StudentActivity, TeacherActivity, TeachingRow,
} from "../../../domain/repositories/IStatisticsRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";

const moscowDay = (column: string) => `(${column} AT TIME ZONE 'Europe/Moscow')::date`;
const HAS_HOMEWORK = "(l.has_homework OR COALESCE(btrim(l.homework_description), '') <> '')";
const ACTIVE = "u.is_active AND u.deleted_at IS NULL";

export class PostgresStatisticsRepository implements IStatisticsRepository {
  constructor(private readonly pool: Pool) {}

  getOptions(teacherId?: string): Promise<Result<FilterOptions>> {
    return this.run("get statistics options", async () => {
      const { rows } = await this.pool.query(
        `SELECT array_agg(DISTINCT s.group_id) AS groups, array_agg(DISTINCT l.subject) AS subjects
           FROM lessons l JOIN schedules s ON s.id = l.schedule_id
          WHERE $1::uuid IS NULL OR l.teacher_id = $1`,
        [teacherId ?? null]
      );
      const sorted = (values: string[] | null) => (values ?? []).filter(Boolean).sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
      return { groups: sorted(rows[0].groups), subjects: sorted(rows[0].subjects) };
    });
  }

  getRequests({ from, to, groupId }: StatisticsFilter, now: Date): Promise<Result<RequestStatistics>> {
    const visible = `SELECT r.*, ${moscowDay("r.created_at")} AS created_day,
        CASE WHEN r.status = 'COMPLETED' THEN ${moscowDay("r.completed_at")} END AS completed_day
      FROM requests r JOIN users creator ON creator.id = r.creator_id
      WHERE $1::text IS NULL OR (creator.role = 'STUDENT' AND creator.group_name = $1)`;
    const group = groupId ?? null;
    return this.run("get request statistics", async () => {
      const [totals, types, weeks] = await Promise.all([
        this.pool.query(
          `WITH visible AS (${visible})
           SELECT count(*) FILTER (WHERE status IN ('PENDING', 'IN_PROGRESS'))::int AS open,
                  count(*) FILTER (WHERE status IN ('PENDING', 'IN_PROGRESS') AND sla_deadline_at < $4)::int AS overdue,
                  count(*) FILTER (WHERE created_day BETWEEN $2 AND $3)::int AS created,
                  count(*) FILTER (WHERE completed_day BETWEEN $2 AND $3)::int AS completed,
                  (avg(EXTRACT(EPOCH FROM completed_at - created_at)) FILTER (WHERE completed_day BETWEEN $2 AND $3) / 3600)::float8
                    AS "averageHours"
             FROM visible`,
          [group, from, to, now]
        ),
        this.pool.query(
          `WITH visible AS (${visible})
           SELECT type, count(*)::int AS count FROM visible WHERE created_day BETWEEN $2 AND $3 GROUP BY type ORDER BY 2 DESC, 1`,
          [group, from, to]
        ),
        this.pool.query(
          `WITH visible AS (${visible}),
                weeks AS (SELECT generate_series(date_trunc('week', $2::date), $3::date, '7 days')::date AS monday)
           SELECT w.monday::text AS "weekStart",
                  (SELECT count(*)::int FROM visible
                    WHERE created_day BETWEEN GREATEST(w.monday, $2::date) AND LEAST(w.monday + 6, $3::date)) AS created,
                  (SELECT count(*)::int FROM visible
                    WHERE completed_day BETWEEN GREATEST(w.monday, $2::date) AND LEAST(w.monday + 6, $3::date)) AS completed
             FROM weeks w ORDER BY w.monday`,
          [group, from, to]
        ),
      ]);
      return { ...totals.rows[0], byType: types.rows, byWeek: weeks.rows };
    });
  }

  getStudentActivity({ from, to, groupId }: StatisticsFilter, today: string): Promise<Result<StudentActivity>> {
    const student = `u.role = 'STUDENT' AND ${ACTIVE} AND ($1::text IS NULL OR u.group_name = $1)`;
    const group = groupId ?? null;
    return this.run("get student activity", async () => {
      const [totals, days] = await Promise.all([
        this.pool.query(
          `SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE EXISTS (
                    SELECT 1 FROM user_activity_days a WHERE a.user_id = u.id AND a.day BETWEEN $2 AND $3))::int AS active,
                  (SELECT min(day)::text FROM user_activity_days) AS "collectedSince"
             FROM users u WHERE ${student}`,
          [group, from, to]
        ),
        this.pool.query(
          `SELECT d.day::date::text AS day, count(u.id)::int AS count
             FROM generate_series(GREATEST($2::date, (SELECT min(day) FROM user_activity_days)), LEAST($3::date, $4::date), '1 day') AS d(day)
             LEFT JOIN user_activity_days a ON a.day = d.day::date
             LEFT JOIN users u ON u.id = a.user_id AND ${student}
            GROUP BY d.day ORDER BY d.day`,
          [group, from, to, today]
        ),
      ]);
      const { collectedSince, total, active } = totals.rows[0];
      return { total, active, collectedSince, byDay: collectedSince ? days.rows : [] };
    });
  }

  getTeacherActivity({ from, to, groupId, subject }: StatisticsFilter, today: string): Promise<Result<TeacherActivity[]>> {
    return this.run("get teacher activity", async () => {
      const { rows } = await this.pool.query(
        `WITH taught AS (
           SELECT l.teacher_id, count(*)::int AS lessons, count(*) FILTER (WHERE ${HAS_HOMEWORK})::int AS with_homework
             FROM lessons l JOIN schedules s ON s.id = l.schedule_id
            WHERE s.date BETWEEN $1::date AND LEAST($2::date, $3::date)
              AND ($4::text IS NULL OR s.group_id = $4) AND ($5::text IS NULL OR l.subject = $5)
            GROUP BY l.teacher_id)
         SELECT u.id AS "teacherId", concat_ws(' ', u.last_name, u.first_name, u.middle_name) AS "teacherName",
                (SELECT count(*)::int FROM user_activity_days a WHERE a.user_id = u.id AND a.day BETWEEN $1::date AND $2::date) AS "activeDays",
                COALESCE(t.lessons, 0) AS lessons, COALESCE(t.with_homework, 0) AS "withHomework"
           FROM users u LEFT JOIN taught t ON t.teacher_id = u.id
          WHERE u.role = 'TEACHER' AND ${ACTIVE} AND (t.teacher_id IS NOT NULL OR ($4::text IS NULL AND $5::text IS NULL))
          ORDER BY 2, u.id`,
        [from, to, today, groupId ?? null, subject ?? null]
      );
      return rows;
    });
  }

  getTeaching(teacherId: string, { from, to, groupId, subject }: StatisticsFilter, today: string): Promise<Result<TeachingRow[]>> {
    return this.run("get teaching statistics", async () => {
      const { rows } = await this.pool.query(
        `SELECT s.group_id AS "groupId", l.subject, count(*)::int AS lessons, count(*) FILTER (WHERE ${HAS_HOMEWORK})::int AS "withHomework"
           FROM lessons l JOIN schedules s ON s.id = l.schedule_id
          WHERE l.teacher_id = $1 AND s.date BETWEEN $2::date AND LEAST($3::date, $4::date)
            AND ($5::text IS NULL OR s.group_id = $5) AND ($6::text IS NULL OR l.subject = $6)
          GROUP BY s.group_id, l.subject`,
        [teacherId, from, to, today, groupId ?? null, subject ?? null]
      );
      return rows.sort((a, b) => a.groupId.localeCompare(b.groupId, "ru", { numeric: true }) || a.subject.localeCompare(b.subject, "ru"));
    });
  }

  deleteActivityBefore(day: string): Promise<Result<number>> {
    return this.run("delete old activity", async () =>
      (await this.pool.query("DELETE FROM user_activity_days WHERE day < $1", [day])).rowCount ?? 0
    );
  }

  private async run<T>(operation: string, work: () => Promise<T>): Promise<Result<T>> {
    try {
      return Result.ok(await work());
    } catch (error) {
      console.error(`Failed to ${operation}:`, describeError(error));
      return Result.fail(`Failed to ${operation}`);
    }
  }
}
