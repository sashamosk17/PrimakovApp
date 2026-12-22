/** BE-205: в серверный лог не попадает `detail` ошибки Postgres — в нём строка таблицы с ПДн. */
import { STORAGE_FAILURE, repositoryFailure, storageFailure } from "../../src/shared/storageFailure";

const pgError = () =>
  Object.assign(new Error('new row for relation "grades" violates check constraint "grades_weight_check"'), {
    code: "23514",
    constraint: "grades_weight_check",
    table: "grades",
    detail: "Failing row contains (std-1, a.orlov@primakov.school, 5, 0.0).",
    where: "COPY grades, line 1: a.orlov@primakov.school",
  });

describe("storageFailure", () => {
  let log: jest.SpyInstance;
  const logged = () => log.mock.calls.flat().map(String).join(" ");

  beforeEach(() => {
    log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  it("ошибка Postgres: в логе текст, стек, code, constraint и table, но не строка таблицы", () => {
    const result = storageFailure("[Import] failed", pgError());

    expect(result.error).toBe(STORAGE_FAILURE);
    expect(log.mock.calls.flat().every((arg) => typeof arg === "string")).toBe(true);
    for (const part of ["[Import] failed", "violates check constraint", "storageFailure.test.ts",
      "code=23514", "constraint=grades_weight_check", "table=grades"]) {
      expect(logged()).toContain(part);
    }
    expect(logged()).not.toContain("a.orlov@primakov.school");
    expect(logged()).not.toContain("Failing row");
  });

  it("обычная ошибка и текст ошибки репозитория остаются в логе", () => {
    storageFailure("op", new Error("connection refused"));
    repositoryFailure("repo", "Failed to save user", ["NOT_FOUND"]);

    expect(logged()).toContain("connection refused");
    expect(logged()).toContain("Failed to save user");
  });

  it("брошенный объект, не Error: его поля в лог не попадают", () => {
    storageFailure("op", { code: "23505", detail: "Key (email)=(a.orlov@primakov.school) already exists." });

    expect(logged()).toContain("code=23505");
    expect(logged()).not.toContain("a.orlov@primakov.school");
  });
});
