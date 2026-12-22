/** BE-231: строка таблицы из `detail` ошибки Postgres не попадает в серверный лог ни из одного слоя. */
import express from "express";
import request from "supertest";
import { Pool } from "pg";
import { AwardHousePointsUseCase } from "../../src/application/house/AwardHousePointsUseCase";
import { GetBoardingRosterUseCase } from "../../src/application/boarding/GetBoardingRosterUseCase";
import { GetLeaveRequestsUseCase } from "../../src/application/boarding/GetLeaveRequestsUseCase";
import { createGracefulShutdown } from "../../src/infrastructure/config/gracefulShutdown";
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { createProcessErrorHandlers } from "../../src/infrastructure/config/processErrorHandlers";
import { DataRetentionWorker } from "../../src/application/audit/DataRetentionWorker";
import { describeError, describeMessage } from "../../src/shared/describeError";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";

const EMAIL = "a.orlov@primakov.school";

const pgError = () =>
  Object.assign(new Error('duplicate key value violates unique constraint "users_email_key"'), {
    code: "23505",
    constraint: "users_email_key",
    table: "users",
    detail: `Key (email)=(${EMAIL}) already exists.`,
    where: `COPY users, line 1: ${EMAIL}`,
  });

const failing = () => jest.fn().mockRejectedValue(pgError());

/** Любой метод зависимости падает с ошибкой Postgres. */
const failingRepository = <T extends object>(): T =>
  new Proxy({} as T, { get: () => failing() });

describe("ошибка Postgres в серверном логе", () => {
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  const expectSafeLog = () => {
    expect(log).toHaveBeenCalled();
    const args: unknown[] = log.mock.calls.flat();
    // console печатает у объекта все поля, поэтому в лог уходят только строки
    expect(args.filter((arg) => typeof arg !== "string")).toEqual([]);
    const text = args.join(" ");
    expect(text).not.toContain(EMAIL);
    for (const part of ["violates unique constraint", "code=23505", "constraint=users_email_key", "table=users"]) {
      expect(text).toContain(part);
    }
  };

  it("errorHandlerMiddleware", async () => {
    const app = express();
    app.get("/", (_req, _res, next) => next(pgError()));
    app.use(errorHandlerMiddleware);

    const response = await request(app).get("/");

    expect(response.status).toBe(500);
    expectSafeLog();
  });

  it("репозиторий Postgres", async () => {
    const pool = { query: failing(), connect: failing() } as unknown as Pool;

    const result = await new PostgresUserRepository(pool).findByEmail(EMAIL);

    expect(result.isFailure).toBe(true);
    expectSafeLog();
  });

  it("реестр пансиона", async () => {
    await new GetBoardingRosterUseCase(failingRepository()).execute();
    expectSafeLog();
  });

  it("список заявок на выезд", async () => {
    await new GetLeaveRequestsUseCase(failingRepository()).execute({ days: 30, limit: 10 });
    expectSafeLog();
  });

  it("начисление баллов Дому", async () => {
    await new AwardHousePointsUseCase(failingRepository()).execute({
      house: "NORTH",
      points: 5,
      category: "ACADEMIC",
      reason: "Олимпиада",
      awardedBy: "22222222-2222-4222-8222-222222222222",
    });
    expectSafeLog();
  });

  it("остановка сервера", async () => {
    await createGracefulShutdown({
      workers: [],
      server: { close: (done) => done(), closeIdleConnections: () => undefined, closeAllConnections: () => undefined },
      waitForPendingAudits: () => Promise.resolve(),
      countPendingAudits: () => 0,
      closePool: failing(),
      exit: () => undefined,
    })();
    expectSafeLog();
  });

  it("необработанная ошибка процесса", () => {
    jest.useFakeTimers(); // таймер принудительного выхода не должен пережить тест
    createProcessErrorHandlers({ shutdown: () => undefined, forceExit: () => undefined }).onUnhandledRejection(pgError());
    jest.useRealTimers();
    expectSafeLog();
  });
});

describe("describeError", () => {
  it("строка и null печатаются как есть", () => {
    expect(describeError("db down")).toBe("db down");
    expect(describeError(null)).toBe("null");
  });

  it("объект, не Error: только разрешённые поля", () => {
    const { code, detail } = pgError();
    expect(describeError({ code, detail })).toBe("[code=23505] Non-Error object thrown");
  });

  it("отказ подключения по нескольким адресам: видны все адреса", () => {
    const text = describeError(Object.assign(new Error(""), { errors: [
      new Error("connect ECONNREFUSED ::1:5432"),
      new Error("connect ECONNREFUSED 127.0.0.1:5432"),
    ] }));
    expect(text).toContain("::1:5432");
    expect(text).toContain("127.0.0.1:5432");
  });

  it("вложенная причина видна, но без строки таблицы", () => {
    const text = describeError(Object.assign(new Error("import failed"), { cause: pgError() }));
    expect(text).toContain("import failed");
    expect(text).toContain("code=23505");
    expect(text).not.toContain(EMAIL);
  });

  it("зацикленная причина не вешает лог", () => {
    const error = new Error("loop") as Error & { cause?: unknown };
    error.cause = error;
    expect(describeError(error)).toContain("loop");
  });
});

describe("значение в тексте ошибки Postgres класса 22 (BE-239)", () => {
  const dataError = (message: string, code = "22P02") => Object.assign(new Error(message), { code });

  it.each([
    ["22P02", `invalid input syntax for type uuid: "${EMAIL}"`, 'invalid input syntax for type uuid: "…"'],
    ["22P02", `invalid input value for enum user_role: "${EMAIL}"`, 'invalid input value for enum user_role: "…"'],
    ["22003", `value "${EMAIL}" is out of range for type integer`, 'value "…" is out of range for type integer'],
    // Postgres не экранирует кавычки и переносы внутри значения
    ["22P02", `invalid input syntax for type uuid: "a"b\n    at ${EMAIL}"`, 'invalid input syntax for type uuid: "…"'],
    ["22001", "value too long for type character varying(50)", "value too long for type character varying(50)"],
  ])("%s: %s", (code, message, expected) => {
    const error = dataError(message, code);

    const text = describeError(error);

    expect(describeMessage(error)).toBe(expected);
    expect(text).toContain(`[code=${code}] Error: ${expected}\n`);
    expect(text).not.toContain(EMAIL);
    expect(text).toContain("describeError.test.ts"); // кадры стека остались
  });

  it("текст изменён после создания ошибки: стек со старым текстом не печатается", () => {
    const error = dataError(`invalid input syntax for type uuid: "${EMAIL}"`);
    expect(error.stack).toContain(EMAIL); // стек собирается при первом чтении
    error.message = "query failed";

    expect(describeError(error)).toBe("[code=22P02] query failed");
  });

  it("скрыто и во вложенной причине", () => {
    const text = describeError(Object.assign(new Error("import failed"), { cause: dataError(`bad "${EMAIL}"`) }));

    expect(text).toContain('bad "…"');
    expect(text).not.toContain(EMAIL);
  });

  it("у остальных ошибок кавычки остаются: в них имя ограничения или таблицы", () => {
    expect(describeMessage(pgError())).toContain('"users_email_key"');
    expect(describeError(pgError())).toContain('"users_email_key"');
  });

  it("describeMessage: не Error", () => {
    expect(describeMessage("db down")).toBe("db down");
    expect(describeMessage(null)).toBe("null");
    expect(describeMessage({ code: "22P02" })).toBe("Non-Error object thrown");
  });

  it("DataRetentionWorker: ни в логе, ни в отчёте", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const execute = () => Promise.reject(dataError(`invalid input syntax for type uuid: "${EMAIL}"`));

    const report = await new DataRetentionWorker([{ name: "audit", execute }]).tick();

    const logged = log.mock.calls.flat().join(" ");
    log.mockRestore();
    expect(logged).toContain('invalid input syntax for type uuid: "…"');
    expect(logged + JSON.stringify(report)).not.toContain(EMAIL);
  });
});
