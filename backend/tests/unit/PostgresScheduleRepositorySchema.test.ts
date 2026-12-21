/**
 * Расписание хранится по классу (schedules.group_id, миграции 002 и 029).
 * Репозиторий не должен опираться на schedules.user_id: на чистой БД без init.sql
 * такой колонки нет, а в user_id (UUID) нельзя записать имя класса «10-А».
 */
import { PostgresScheduleRepository } from "../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Pool } from "pg";

function fakePool() {
  const queries: Array<{ text: string; values: unknown[] }> = [];
  const query = jest.fn(async (text: string, values: unknown[] = []) => {
    queries.push({ text, values });
    return { rows: [], rowCount: 0 };
  });
  const client = { query, release: jest.fn() };
  const pool = { query, connect: jest.fn(async () => client) } as unknown as Pool;
  return { pool, queries };
}

const scheduleSelects = (queries: Array<{ text: string }>) =>
  queries.filter((q) => /FROM schedules s/.test(q.text)).map((q) => q.text);

describe("PostgresScheduleRepository: расписание по классу (group_id)", () => {
  it("getScheduleByDate ищет по s.group_id и не обращается к s.user_id", async () => {
    const { pool, queries } = fakePool();

    await new PostgresScheduleRepository(pool).getScheduleByDate("10-А", new Date("2026-09-01T00:00:00Z"));

    const [sql] = scheduleSelects(queries);
    expect(sql).toContain("s.group_id");
    expect(sql).not.toMatch(/s\.user_id/);
    expect(queries[0].values).toEqual(["10-А", "2026-09-01"]);
  });

  it("getScheduleByGroup, findById и getAll не используют s.user_id", async () => {
    const { pool, queries } = fakePool();
    const repo = new PostgresScheduleRepository(pool);

    await repo.getScheduleByGroup("10-А");
    await repo.findById("3f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b");
    await repo.getAll();

    const selects = scheduleSelects(queries);
    expect(selects).toHaveLength(3);
    for (const sql of selects) expect(sql).not.toMatch(/s\.user_id/);
  });

  it("при нескольких записях на класс и дату выбирает самую свежую детерминированно", async () => {
    const { pool, queries } = fakePool();
    const repo = new PostgresScheduleRepository(pool);

    await repo.getScheduleByDate("10-А", new Date("2026-09-01T00:00:00Z"));
    await repo.getScheduleByGroup("10-А");

    for (const sql of scheduleSelects(queries)) {
      expect(sql).toMatch(/ORDER BY[^]*s.updated_at DESC, s.id[^]*LIMIT 1/);
    }
  });

  it("save() новой записи пишет имя класса в group_id", async () => {
    const { pool, queries } = fakePool();
    const schedule = new Schedule("s1", "10-А", new Date("2026-09-01T00:00:00Z"), [], new Date("2026-08-31T00:00:00Z"));

    const result = await new PostgresScheduleRepository(pool).save(schedule);

    expect(result.isSuccess).toBe(true);
    const insert = queries.find((q) => /INSERT INTO schedules/.test(q.text))!;
    expect(insert.text).toMatch(/\(id, group_id, date, created_at, updated_at\)/);
    expect(insert.values.slice(0, 3)).toEqual(["s1", "10-А", "2026-09-01"]);
  });
});
