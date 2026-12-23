import { Pool } from "pg";
import { describeError } from "../../../src/shared/describeError";
import { describeWithDb, pgTestUrl } from "../helpers/pg";

const EMAIL = "a.orlov@primakov.school";

describeWithDb("настоящая ошибка Postgres (BE-239)", () => {
  let pool: Pool;
  beforeAll(() => {
    pool = new Pool({ connectionString: pgTestUrl, max: 1 });
  });
  afterAll(() => pool.end());

  it.each(["uuid", "integer", "date", "int[]"])("значение параметра типа %s скрыто", async (type) => {
    const error: unknown = await pool.query(`SELECT $1::${type}`, [EMAIL]).catch((e: unknown) => e);

    const text = describeError(error);

    expect(text).toMatch(/\[code=22\w{3}\].*"…"/);
    expect(text).not.toContain(EMAIL);
  });
});
