/** GET /api/users/me/stats: числа считаются по данным, чего нет — null, а не выдуманное значение (BE-165). */
import request from "supertest";
import express from "express";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Grade } from "../../src/domain/entities/Grade";
import { Deadline } from "../../src/domain/entities/Deadline";
import { DeadlineStatus } from "../../src/domain/value-objects/DeadlineStatus";
import { Result } from "../../src/shared/Result";

const ME = "7b0f3a52-1c9d-4f0e-9a44-2f6d1f0c8a11";
const OTHER = "7b0f3a52-1c9d-4f0e-9a44-2f6d1f0c8a12";
const AT = new Date("2026-10-01T10:00:00Z");

function setup() {
  const grades = new MockGradeRepository();
  const deadlines = new MockDeadlineRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/users", userRoutes(new MockUserRepository(), { sessionRepository: new MockSessionRepository(), gradeRepository: grades, deadlineRepository: deadlines }));
  app.use(errorHandlerMiddleware);
  const token = signToken({ userId: ME, email: "me@primakov.school", role: "STUDENT", permissions: [] });
  const stats = () => request(app).get("/api/users/me/stats").set("Authorization", `Bearer ${token}`);
  return { grades, deadlines, stats };
}

let seq = 0;
const grade = (studentId: string, subject: string, value: number, weight = 1) =>
  new Grade(`g-${++seq}`, studentId, subject, subject, value, weight, AT.toISOString(), "1 триместр");
const deadline = (userId: string, status: DeadlineStatus) =>
  new Deadline(`d-${++seq}`, "Задача", "", AT, userId, status, AT);

describe("GET /api/users/me/stats", () => {
  afterEach(() => jest.restoreAllMocks());

  it("средний балл — среднее по предметам с учётом веса, только свои оценки", async () => {
    const { grades, stats } = setup();
    await grades.saveBatch([
      grade(ME, "Алгебра", 5, 3),
      grade(ME, "Алгебра", 3, 1), // 4.5
      grade(ME, "Физика", 4), // 4
      grade(OTHER, "Физика", 2),
    ]);

    const res = await stats();

    expect(res.status).toBe(200);
    expect(res.body.data.gpa).toBe(4.25);
  });

  it("средний балл округляется до сотых", async () => {
    const { grades, stats } = setup();
    await grades.saveBatch([grade(ME, "А", 5), grade(ME, "Б", 4), grade(ME, "В", 4)]);

    expect((await stats()).body.data.gpa).toBe(4.33);
  });

  it("считает свои выполненные и невыполненные дедлайны", async () => {
    const { deadlines, stats } = setup();
    for (const [user, status] of [
      [ME, DeadlineStatus.COMPLETED],
      [ME, DeadlineStatus.PENDING],
      [ME, DeadlineStatus.PENDING],
      [OTHER, DeadlineStatus.COMPLETED],
    ] as const) {
      await deadlines.save(deadline(user, status));
    }

    expect((await stats()).body.data).toMatchObject({ completedDeadlines: 1, pendingDeadlines: 2 });
  });

  it("нет данных → null, а не выдуманные числа", async () => {
    const { stats } = setup();

    expect((await stats()).body.data).toEqual({
      userId: ME,
      gpa: null,
      attendanceRate: null,
      totalLessons: null,
      completedDeadlines: 0,
      pendingDeadlines: 0,
    });
  });

  it.each(["оценки", "дедлайны"])("сбой хранилища (%s) → 500 без текста, а не нули", async (source) => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { grades, deadlines, stats } = setup();
    if (source === "оценки") jest.spyOn(grades, "getStudentSummary").mockRejectedValue(new Error("relation grades"));
    else jest.spyOn(deadlines, "getByUser").mockResolvedValue(Result.fail("relation deadlines"));

    const res = await stats();

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("relation");
  });
});
