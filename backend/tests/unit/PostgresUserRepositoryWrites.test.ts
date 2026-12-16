/**
 * Ревью безопасности ACC-01 (H1): save() профиля не должен перезаписывать пароль и статус,
 * иначе параллельное обновление профиля откатывает сброс пароля или блокировку.
 * Пароль и статус пишутся отдельными точечными запросами.
 */
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Pool } from "pg";

function fakePool(existing: boolean) {
  const queries: Array<{ text: string; values: unknown[] }> = [];
  const pool = {
    query: jest.fn(async (text: string, values: unknown[] = []) => {
      queries.push({ text, values });
      if (/SELECT id FROM users WHERE id/.test(text)) return { rows: existing ? [{ id: "u1" }] : [] };
      return { rows: [], rowCount: 1 };
    }),
  } as unknown as Pool;
  return { pool, queries };
}

const user = () => new User("u1", Email.create("a@primakov.school").value!, Password.fromHash("hash"), "A", "B", "STUDENT", new Date());
const updateOf = (queries: Array<{ text: string }>) => queries.find((q) => /^\s*UPDATE users/.test(q.text))!.text;

describe("PostgresUserRepository: раздельная запись профиля, пароля и статуса", () => {
  it("save() существующей учётки не трогает пароль, версию пароля и статус", async () => {
    const { pool, queries } = fakePool(true);
    await new PostgresUserRepository(pool).save(user());

    const sql = updateOf(queries);
    for (const column of ["password_hash", "must_change_password", "password_changed_at", "temp_password_expires_at", "is_active"]) {
      expect(sql).not.toContain(column);
    }
  });

  it("updatePassword() пишет только столбцы пароля одним запросом", async () => {
    const { pool, queries } = fakePool(true);
    const u = user();
    u.issueTemporaryPassword(Password.fromHash("new-hash"), new Date("2026-09-08T00:00:00Z"), new Date("2026-09-01T00:00:00Z"));

    const result = await new PostgresUserRepository(pool).updatePassword(u);

    expect(result.isSuccess).toBe(true);
    expect(queries).toHaveLength(1);
    expect(queries[0].text).toMatch(/UPDATE users\s+SET password_hash = \$2/);
    expect(queries[0].text).not.toContain("first_name");
    expect(queries[0].values).toEqual(["u1", "new-hash", true, u.passwordChangedAt, u.tempPasswordExpiresAt]);
  });

  it("setActive() меняет только статус", async () => {
    const { pool, queries } = fakePool(true);

    await new PostgresUserRepository(pool).setActive("u1", false);

    expect(queries).toHaveLength(1);
    expect(queries[0].text).toMatch(/SET is_active = \$2/);
    expect(queries[0].values).toEqual(["u1", false]);
  });

  it("findById при ошибке БД возвращает сбой, а не урезанную учётку без полей пароля", async () => {
    const pool = { query: jest.fn(async () => { throw Object.assign(new Error("column does not exist"), { code: "42703" }); }) } as unknown as Pool;
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await new PostgresUserRepository(pool).findById("u1");

    expect(result.isFailure).toBe(true);
    expect(pool.query).toHaveBeenCalledTimes(1);
  });
});
