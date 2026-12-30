/** BE-150: срок дедлайна — ISO-строка; без смещения — московское время (старые APK), в разумных границах. */
import request from "supertest";
import express from "express";
import { deadlineRoutes } from "../../src/presentation/routes/deadlineRoutes";
import { MockDeadlineRepository } from "../../src/infrastructure/database/mock/MockDeadlineRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { freezeTime } from "../helpers/freezeTime";

const OWNER = "due-date-owner";

beforeEach(() => {
  freezeTime("2026-11-02T09:00:00Z");
});
afterEach(() => jest.useRealTimers());

function setup() {
  const repo = new MockDeadlineRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/deadlines", deadlineRoutes(repo));
  app.use(errorHandlerMiddleware);
  const token = signToken({ userId: OWNER, email: "o@primakov.school", role: "STUDENT", permissions: [] });
  const post = (dueDate: unknown, title = "Эссе") =>
    request(app).post("/api/deadlines").set("Authorization", `Bearer ${token}`).send({ title, dueDate });
  return { repo, post };
}

describe("POST /api/deadlines: dueDate (BE-150)", () => {
  it.each([
    ["мобильный клиент без смещения — МСК", "2026-11-10T18:00:00.000", "2026-11-10T15:00:00.000Z"],
    ["микросекунды", "2026-11-10T18:00:00.123456", "2026-11-10T15:00:00.123Z"],
    ["без секунд", "2026-11-10T18:00", "2026-11-10T15:00:00.000Z"],
    ["UTC", "2026-11-10T18:00:00.000Z", "2026-11-10T18:00:00.000Z"],
    ["другое смещение", "2026-11-10T18:00:00+05:00", "2026-11-10T13:00:00.000Z"],
    ["только дата — полночь по МСК", "2026-11-10", "2026-11-09T21:00:00.000Z"],
    ["сегодняшняя дата из календаря", "2026-11-02T00:00:00.000", "2026-11-01T21:00:00.000Z"],
    ["год назад", "2025-11-02T09:00:00Z", "2025-11-02T09:00:00.000Z"],
    ["пять лет вперёд", "2031-11-02T09:00:00Z", "2031-11-02T09:00:00.000Z"],
  ])("201: %s", async (_name, sent, stored) => {
    const { repo, post } = setup();

    const res = await post(sent);

    expect(res.status).toBe(201);
    expect(res.body.data.dueDate).toBe(stored);
    expect((await repo.getByUser(OWNER)).value[0].dueDate?.toISOString()).toBe(stored);
  });

  it.each([
    ["поле не передано", undefined],
    ["null", null],
  ])("201 без срока (BE-302): %s", async (_name, sent) => {
    const { repo, post } = setup();

    const res = await post(sent);

    expect(res.status).toBe(201);
    expect(res.body.data.dueDate).toBeNull();
    expect((await repo.getByUser(OWNER)).value[0].dueDate).toBeNull();
  });

  it("400: название из одних пробелов (BE-302)", async () => {
    const { repo, post } = setup();

    const res = await post(null, "   ");

    expect(res.status).toBe(400);
    expect((await repo.getByUser(OWNER)).value).toHaveLength(0);
  });

  it.each([
    ["число строкой", "1"],
    ["не дата", "завтра"],
    ["не ISO", "Nov 10, 2026"],
    ["несуществующий день", "2026-02-30T10:00:00"],
    ["несуществующий час", "2026-11-10T25:00:00"],
    ["24:00 (BE-207)", "2026-11-10T24:00:00"],
    ["нулевой год", "0000-01-01"],
    ["расширенный год", "+275760-09-13T00:00:00Z"],
    ["раньше границы", "2025-11-02T08:59:59Z"],
    ["позже границы", "2031-11-02T09:00:01Z"],
    ["пробелы", " 2026-11-10 "],
    ["число", 1793000000000],
    ["пустая строка", ""],
  ])("400 VALIDATION_ERROR: %s", async (_name, sent) => {
    const { repo, post } = setup();

    const res = await post(sent);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect((await repo.getByUser(OWNER)).value).toHaveLength(0);
  });
});
