/** BE-297, BE-298: роли, проверка фильтров, выгрузка и чужие классы. */
import express from "express";
import request from "supertest";
import type { IStatisticsRepository } from "../../src/domain/repositories/IStatisticsRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import { PdfReport } from "../../src/infrastructure/report/PdfReport";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { statisticsRoutes } from "../../src/presentation/routes/statisticsRoutes";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const PERIOD = "from=2026-12-01&to=2026-12-28";
const as = (role: Role, userId = `${role}-1`) => ({
  Authorization: `Bearer ${signToken({ userId, email: "a@primakov.school", role, permissions: [] })}`,
});

function setup(overrides: Partial<jest.Mocked<IStatisticsRepository>> = {}) {
  const repository: jest.Mocked<IStatisticsRepository> = {
    getOptions: jest.fn().mockResolvedValue(Result.ok({ groups: ["10А"], subjects: ["Алгебра"] })),
    getRequests: jest.fn().mockResolvedValue(Result.ok({
      open: 2, overdue: 1, created: 5, completed: 0, averageHours: null,
      byType: [{ type: "IT", count: 5 }], byWeek: [{ weekStart: "2026-11-30", created: 5, completed: 0 }],
    })),
    getStudentActivity: jest.fn().mockResolvedValue(Result.ok({ total: 10, active: 0, byDay: [], collectedSince: null })),
    getTeacherActivity: jest.fn().mockResolvedValue(Result.ok([{ teacherId: "t", teacherName: "=1+1", activeDays: 1, lessons: 3, withHomework: 2 }])),
    getTeaching: jest.fn().mockResolvedValue(Result.ok([{ groupId: "10А", subject: "Алгебра", lessons: 3, withHomework: 2 }])),
    deleteActivityBefore: jest.fn(),
    ...overrides,
  };
  const spreadsheet = new XlsxSpreadsheet();
  const writers = { spreadsheet, pdfReport: new PdfReport() };
  const app = express();
  app.use("/api/statistics", statisticsRoutes(repository, writers));
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(), requestRepository: new MockRequestRepository(), ratingRepository: new MockRatingRepository(),
    auditRepository: new MockAuditRepository(), statistics: { repository, ...writers },
  }));
  app.use(errorHandlerMiddleware);
  const get = (path: string, role?: Role, userId?: string) =>
    role ? request(app).get(path).set(as(role, userId)) : request(app).get(path);
  return { get, repository, spreadsheet };
}

describe("статистика", () => {
  it.each(["/api/admin/statistics", "/api/admin/statistics/export"])("%s — только администратор", async (path) => {
    const { get } = setup();
    expect((await get(`${path}?${PERIOD}`)).status).toBe(401);
    for (const role of ["STUDENT", "TEACHER", "STAFF"] as const) expect((await get(`${path}?${PERIOD}`, role)).status).toBe(403);
    for (const role of ["ADMIN", "SUPERADMIN"] as const) expect((await get(`${path}?${PERIOD}`, role)).status).toBe(200);
  });

  it.each(["/api/statistics/teaching", "/api/statistics/teaching/export"])("%s — только учитель", async (path) => {
    const { get } = setup();
    expect((await get(`${path}?${PERIOD}`)).status).toBe(401);
    for (const role of ["STUDENT", "STAFF", "ADMIN"] as const) expect((await get(`${path}?${PERIOD}`, role)).status).toBe(403);
    expect((await get(`${path}?${PERIOD}`, "TEACHER")).status).toBe(200);
  });

  it("учитель берётся из токена: чужой teacherId в запросе отклоняется", async () => {
    const { get, repository } = setup();
    expect((await get(`/api/statistics/teaching?${PERIOD}&teacherId=other`, "TEACHER", "me")).status).toBe(400);
    expect((await get(`/api/statistics/teaching?${PERIOD}&groupId=10А`.replace("А", encodeURIComponent("А")), "TEACHER", "me")).status).toBe(200);
    expect(repository.getOptions).toHaveBeenCalledWith("me");
    expect(repository.getTeaching).toHaveBeenCalledWith("me", expect.objectContaining({ groupId: "10А" }), expect.any(String));
  });

  it.each(["", "from=2026-12-01", "from=2026-12-02&to=2026-12-01", "from=2026-02-30&to=2026-03-01", "from=2025-01-01&to=2026-12-01", `${PERIOD}&groupId=`])(
    "неверный период или фильтр «%s» — 400", async (query) => {
      expect((await setup().get(`/api/admin/statistics?${query}`, "ADMIN")).status).toBe(400);
    });

  it("выгрузка повторяет выбор, пустое называет «нет данных»", async () => {
    const { get, spreadsheet, repository } = setup();
    const write = jest.spyOn(spreadsheet, "write");
    const response = await get(`/api/admin/statistics/export?${PERIOD}&subject=IT&lang=ru`, "ADMIN").buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk)).on("end", () => done(null, Buffer.concat(chunks)));
    });
    expect(repository.getTeacherActivity).toHaveBeenCalledWith({ from: "2026-12-01", to: "2026-12-28", subject: "IT" }, expect.any(String));
    const sheets = await spreadsheet.read(response.body);
    expect(sheets.value).toEqual(expect.arrayContaining([["Период", "01.12.2026 – 28.12.2026"], ["Заходили за период", "нет данных"]]));
    const written = write.mock.calls[0][0];
    expect(written.map(({ name }) => name)).toEqual(["Сводка", "Заявки по неделям", "Заявки по категориям", "Заходы учеников", "Учителя"]);
    expect(written[4].rows[1]).toEqual(["=1+1", "1", "3", "2"]);
  });

  it("PDF — по той же выборке; неизвестный формат — 400", async () => {
    const { get, repository } = setup();
    const response = await get(`/api/statistics/teaching/export?${PERIOD}&format=pdf&lang=en`, "TEACHER", "me");
    expect(response.headers["content-type"]).toBe("application/pdf");
    expect(response.headers["content-disposition"]).toContain("my-lessons.pdf");
    expect(repository.getTeaching).toHaveBeenCalledWith("me", { from: "2026-12-01", to: "2026-12-28" }, expect.any(String));
    expect((await get(`/api/statistics/teaching/export?${PERIOD}&format=exe`, "TEACHER")).status).toBe(400);
  });

  it("сбой хранилища — 500 без подробностей", async () => {
    const { get } = setup({ getRequests: jest.fn().mockResolvedValue(Result.fail("password=secret")) });
    const response = await get(`/api/admin/statistics?${PERIOD}`, "ADMIN");
    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain("secret");
  });
});
