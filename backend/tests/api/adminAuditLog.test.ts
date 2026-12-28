import express from "express";
import request from "supertest";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { signToken } from "../../src/shared/utils/jwt";

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const REQUEST_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const tokenOf = (role: keyof typeof ROLE_PERMISSIONS) =>
  signToken({ userId: ADMIN, email: "admin@primakov.school", role, permissions: ROLE_PERMISSIONS[role] || [] });

async function setup() {
  let now = new Date("2026-12-01T00:00:00Z");
  const audit = new MockAuditRepository([], () => now);
  audit.setSubjects({ [REQUEST_ID]: { kind: "REQUEST", title: "Проектор", detail: "Не включается" } });
  const add = async (at: string, userId: string, userName: string, action: string) => {
    now = new Date(at);
    await audit.record({ userId, userName, action, entity: "REQUEST", entityId: REQUEST_ID });
  };
  // 23:30 по Москве 9 декабря и 00:30 по Москве 10 декабря
  await add("2026-12-09T20:30:00Z", ADMIN, "Админ Анна", "UPDATE_REQUEST");
  await add("2026-12-09T21:30:00Z", OTHER, "Завхоз Олег", "DELETE_REQUEST");
  now = new Date("2026-12-11T09:00:00Z");

  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      auditRepository: audit,
      spreadsheet: new XlsxSpreadsheet(),
    })
  );
  app.use(errorHandlerMiddleware);
  const get = (path: string, role: keyof typeof ROLE_PERMISSIONS = "ADMIN") =>
    request(app).get(`/api/admin${path}`).set("Authorization", `Bearer ${tokenOf(role)}`);
  return { audit, get, add };
}

const binary = (res: request.Response, done: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  (res as unknown as NodeJS.ReadableStream).on("data", (c: Buffer) => chunks.push(c));
  (res as unknown as NodeJS.ReadableStream).on("end", () => done(null, Buffer.concat(chunks)));
};

describe("GET /api/admin/audit-logs", () => {
  it("отдаёт подписи действия и объекта на выбранном языке", async () => {
    const { get } = await setup();

    const res = await get("/audit-logs?lang=ru");

    expect(res.status).toBe(200);
    expect(res.body.data.logs[0]).toMatchObject({
      action: "DELETE_REQUEST",
      actionText: "Удаление заявки",
      objectText: "Заявка «Проектор»: Не включается",
    });
  });

  it.each([
    ["по московскому дню", "from=2026-12-10&to=2026-12-10", ["DELETE_REQUEST"]],
    ["до конца дня включительно", "to=2026-12-09", ["UPDATE_REQUEST"]],
    ["по пользователю", `userId=${OTHER}`, ["DELETE_REQUEST"]],
    ["по действию", "action=UPDATE_REQUEST", ["UPDATE_REQUEST"]],
  ])("фильтрует %s", async (_name, query, actions) => {
    const { get } = await setup();

    const res = await get(`/audit-logs?${query}`);

    expect(res.body.data.logs.map((l: { action: string }) => l.action)).toEqual(actions);
    expect(res.body.data.total).toBe(actions.length);
  });

  it.each(["from=10.12.2026", "from=2026-12-10&to=2026-12-09", "lang=de", "userId=1"])(
    "отклоняет %s",
    async (query) => {
      const { get } = await setup();

      expect((await get(`/audit-logs?${query}`)).status).toBe(400);
    }
  );

  it("отдаёт списки для фильтров", async () => {
    const { get } = await setup();

    const res = await get("/audit-logs/filters?lang=en");

    expect(res.body.data).toEqual({
      actors: [
        { id: ADMIN, name: "Админ Анна" },
        { id: OTHER, name: "Завхоз Олег" },
      ],
      actions: [
        { code: "DELETE_REQUEST", label: "Request deletion" },
        { code: "UPDATE_REQUEST", label: "Request update" },
      ],
    });
  });
});

describe("GET /api/admin/audit-logs/export", () => {
  it("выгружает отфильтрованные записи без ID и пишет о выгрузке в журнал", async () => {
    const { get, audit } = await setup();

    const res = await get(`/audit-logs/export?userId=${OTHER}&lang=ru`).buffer(true).parse(binary);

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const rows = (await new XlsxSpreadsheet().read(res.body as Buffer)).value;
    expect(rows).toEqual([
      ["Дата", "Время", "Кто", "Email", "Действие", "Объект", "Изменения"],
      ["10.12.2026", "00:30", "Завхоз Олег", null, "Удаление заявки", "Заявка «Проектор»: Не включается", null],
    ]);
    expect(JSON.stringify(rows)).not.toContain(REQUEST_ID);
    const last = (await audit.getRecent({ limit: 1 })).value[0];
    expect(last).toMatchObject({ action: "AUDIT_LOG_EXPORTED", userId: ADMIN, details: { rows: 1 } });
  });

  it("выгружает больше одной страницы репозитория", async () => {
    const { get, add } = await setup();
    for (let i = 0; i < 250; i++) await add("2026-12-05T10:00:00Z", ADMIN, "Админ Анна", "UPDATE_REQUEST");

    const res = await get("/audit-logs/export").buffer(true).parse(binary);

    expect((await new XlsxSpreadsheet().read(res.body as Buffer)).value).toHaveLength(253);
  });

  it("не отдаёт неполный файл, когда записей слишком много", async () => {
    const { get, audit } = await setup();
    jest.spyOn(audit, "count").mockResolvedValue({ isFailure: false, isSuccess: true, value: 5001 } as never);

    const res = await get("/audit-logs/export");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("EXPORT_TOO_LARGE");
  });

  it.each(["STUDENT", "TEACHER", "STAFF"] as const)("закрыт для %s вместе со списком и фильтрами", async (role) => {
    const { get } = await setup();

    for (const path of ["/audit-logs", "/audit-logs/filters", "/audit-logs/export"]) {
      expect((await get(path, role)).status).toBe(403);
    }
  });
});
