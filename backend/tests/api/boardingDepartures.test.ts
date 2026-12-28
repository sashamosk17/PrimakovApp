/**
 * BE-285: история отметок «уехал / не уехал». Ставят и читают только STAFF, ADMIN, SUPERADMIN;
 * каждая отметка — новая запись, прежние не меняются.
 */
import request from "supertest";
import express from "express";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Role } from "../../src/shared/types";
import { freezeTime } from "../helpers/freezeTime";

const STUDENT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STUDENT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STRANGER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const URL = "/api/boarding/admin/departures";

beforeEach(() => freezeTime("2026-10-23T14:00:00Z"));
afterEach(() => jest.useRealTimers());

function createApp() {
  const repo = new MockBoardingRepository();
  repo.addBoardingStudent(STUDENT_A, "Смирнов Даниил", "11Б");
  repo.addBoardingStudent(STUDENT_B, "Иванова Анна", "10А");
  repo.setStaffName("staff-1", "Петрова Ольга");
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/boarding", boardingRoutes(repo, audit, undefined, undefined, new XlsxSpreadsheet()));
  app.use(errorHandlerMiddleware);
  return { app, repo, audit };
}

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({
    userId: `${role.toLowerCase()}-1`,
    email: `${role.toLowerCase()}-1@primakov.school`,
    role,
    permissions: ROLE_PERMISSIONS[role],
  })}`,
});

const mark = (app: express.Express, studentId: string, departed: boolean, role: Role = "STAFF") =>
  request(app).post(URL).set(auth(role)).send({ studentId, departed });

const history = (app: express.Express, query = "") => request(app).get(`${URL}${query}`).set(auth("STAFF"));

describe("POST /boarding/admin/departures", () => {
  it.each<Role>(["STAFF", "ADMIN", "SUPERADMIN"])("%s ставит отметку → 201, автор — из токена", async (role) => {
    const { app } = createApp();
    const res = await mark(app, STUDENT_A, true, role);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      studentId: STUDENT_A,
      studentName: "Смирнов Даниил",
      groupName: "11Б",
      departed: true,
      markedBy: `${role.toLowerCase()}-1`,
      markedAt: "2026-10-23T14:00:00.000Z",
    });
  });

  it.each<Role>(["STUDENT", "TEACHER"])("%s → 403, ничего не записано", async (role) => {
    const { app } = createApp();
    expect((await mark(app, STUDENT_A, true, role)).status).toBe(403);
    expect((await history(app)).body.data.items).toEqual([]);
  });

  it("без токена → 401", async () => {
    const { app } = createApp();
    expect((await request(app).post(URL).send({ studentId: STUDENT_A, departed: true })).status).toBe(401);
  });

  it.each([
    [{ studentId: "not-a-uuid", departed: true }],
    [{ studentId: STUDENT_A, departed: "yes" }],
    [{ studentId: STUDENT_A }],
    [{ studentId: STUDENT_A, departed: true, markedBy: "someone" }],
    [{ studentId: STUDENT_A, departed: true, markedAt: "2020-01-01T00:00:00Z" }],
  ])("неверное тело %j → 400", async (body) => {
    const { app } = createApp();
    expect((await request(app).post(URL).set(auth("STAFF")).send(body)).status).toBe(400);
  });

  it("не воспитанник пансиона → 404", async () => {
    const { app } = createApp();
    expect((await mark(app, STRANGER, true)).status).toBe(404);
  });

  it("повторная отметка не затирает прошлую: в истории обе, новая первой", async () => {
    const { app } = createApp();
    await mark(app, STUDENT_A, true);
    jest.setSystemTime(new Date("2026-10-23T15:00:00Z"));
    await mark(app, STUDENT_A, false, "ADMIN");

    const { items } = (await history(app)).body.data;
    expect(items.map((i: { departed: boolean }) => i.departed)).toEqual([false, true]);
    expect(items[1].markedByName).toBe("Петрова Ольга");
  });

  it("в журнал — кто отметил, без имени и id ученика", async () => {
    const { app, audit } = createApp();
    const res = await mark(app, STUDENT_A, true);
    const [log] = (await audit.getRecent({ action: "BOARDING_DEPARTURE_MARKED" })).value;
    expect(log).toMatchObject({ userId: "staff-1", entity: "BOARDING", entityId: res.body.data.id });
    expect(JSON.stringify(log.details)).not.toMatch(/Смирнов|aaaaaaaa/);
  });

  it("реестр показывает последнюю сегодняшнюю отметку, вчерашнюю — нет", async () => {
    const { app } = createApp();
    await mark(app, STUDENT_A, true);
    const roster = async () => (await request(app).get("/api/boarding/admin/roster").set(auth("STAFF"))).body.data;
    const find = async () => (await roster()).find((r: { studentId: string }) => r.studentId === STUDENT_A);

    expect((await find()).departure).toMatchObject({ departed: true, markedByName: "Петрова Ольга" });
    // 00:30 следующего дня по Москве
    jest.setSystemTime(new Date("2026-10-23T21:30:00Z"));
    expect((await find()).departure).toBeUndefined();
  });
});

describe("GET /boarding/admin/departures", () => {
  async function seeded() {
    const context = createApp();
    jest.setSystemTime(new Date("2026-10-16T14:00:00Z"));
    await mark(context.app, STUDENT_A, true);
    // 00:30 17 октября по Москве
    jest.setSystemTime(new Date("2026-10-16T21:30:00Z"));
    await mark(context.app, STUDENT_B, false);
    jest.setSystemTime(new Date("2026-10-23T14:00:00Z"));
    await mark(context.app, STUDENT_A, false);
    return context;
  }

  it("без фильтра — последние 30 дней, новые первыми", async () => {
    const { app } = await seeded();
    const { items, truncated } = (await history(app)).body.data;
    expect(items).toHaveLength(3);
    expect(truncated).toBe(false);
    expect(items[0].markedAt).toBe("2026-10-23T14:00:00.000Z");
  });

  it("фильтрует по московским дням, обе границы включены", async () => {
    const { app } = await seeded();
    const { items } = (await history(app, "?from=2026-10-17&to=2026-10-17")).body.data;
    expect(items.map((i: { studentId: string }) => i.studentId)).toEqual([STUDENT_B]);
  });

  it("фильтрует по классу", async () => {
    const { app } = await seeded();
    const { items } = (await history(app, `?group=${encodeURIComponent("11Б")}`)).body.data;
    expect(items).toHaveLength(2);
  });

  it.each(["?from=2026-13-01", "?from=2026-10-20&to=2026-10-19", "?from=2024-01-01&to=2026-10-19", "?from=2024-01-01", "?to=9999-12-31", "?limit=0"])(
    "неверный запрос %s → 400",
    async (query) => {
      const { app } = createApp();
      expect((await history(app, query)).status).toBe(400);
    }
  );

  it("сообщает, что список обрезан лимитом", async () => {
    const { app } = await seeded();
    const { items, truncated } = (await history(app, "?limit=2")).body.data;
    expect(items).toHaveLength(2);
    expect(truncated).toBe(true);
  });

  it.each<Role>(["STUDENT", "TEACHER"])("%s не читает историю и не выгружает → 403", async (role) => {
    const { app } = createApp();
    expect((await request(app).get(URL).set(auth(role))).status).toBe(403);
    expect((await request(app).get(`${URL}/export`).set(auth(role))).status).toBe(403);
  });
});

describe("GET /boarding/admin/departures/export", () => {
  const download = (app: express.Express, query = "") =>
    request(app)
      .get(`${URL}/export${query}`)
      .set(auth("STAFF"))
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => done(null, Buffer.concat(chunks)));
      });

  it("отдаёт .xlsx с заголовком и строками по фильтру, времена — московские", async () => {
    const { app } = createApp();
    await mark(app, STUDENT_A, true);
    await mark(app, STUDENT_B, false);

    const res = await download(app, `?group=${encodeURIComponent("11Б")}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain(".xlsx");
    expect(res.headers["cache-control"]).toBe("no-store");

    jest.useRealTimers();
    const rows = (await new XlsxSpreadsheet().read(res.body as Buffer)).value;
    expect(rows).toEqual([
      ["Дата", "Время", "Ученик", "Класс", "Отметка", "Кто отметил"],
      ["23.10.2026", "17:00", "Смирнов Даниил", "11Б", "Уехал", "Петрова Ольга"],
    ]);
  });

  it("в журнале — применённый период и класс", async () => {
    const { app, audit } = createApp();
    await download(app, `?group=${encodeURIComponent("11Б")}`);
    const [log] = (await audit.getRecent({ action: "BOARDING_DEPARTURES_EXPORTED" })).value;
    expect(log.details).toEqual({ from: "2026-09-24", to: "2026-10-23", group: "11Б", rows: 0 });
  });

  it("на английском при lang=en и пишет выгрузку в журнал", async () => {
    const { app, audit } = createApp();
    const res = await download(app, "?lang=en");
    jest.useRealTimers();
    const rows = (await new XlsxSpreadsheet().read(res.body as Buffer)).value;
    expect(rows[0]).toEqual(["Date", "Time", "Student", "Class", "Mark", "Marked by"]);
    expect((await audit.getRecent({ action: "BOARDING_DEPARTURES_EXPORTED" })).value).toHaveLength(1);
  });
});
