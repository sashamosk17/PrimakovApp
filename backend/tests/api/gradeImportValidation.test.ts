/**
 * BE-29: импорт оценок МЭШ валидируется Zod-схемой на обоих маршрутах
 * (`/api/grades/admin/import` и `/api/admin/grades/import` — его вызывает admin-web).
 */
import request from "supertest";
import express from "express";
import { gradeRoutes } from "../../src/presentation/routes/gradeRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import {
  IMPORT_MAX_ROWS,
  MAX_GRADE_PERIOD_LENGTH,
  MAX_GRADE_WEIGHT,
  MAX_GRADES_PER_IMPORT,
  MAX_GRADES_PER_ROW,
} from "../../src/domain/validation/gradeSchemas";

const ROW = "10А, Орлов Андрей, Алгебра, 5(1), 1 триместр";

async function createApp() {
  const gradeRepo = new MockGradeRepository();
  const userRepo = new MockUserRepository();
  await userRepo.save(
    new User(
      "std-1", Email.create("andrey.orlov@primakov.school").value!,
      Password.fromHash("$2b$10$hashedpasswordplaceholder1234567890"),
      "Андрей", "Орлов", "STUDENT", new Date(),
      undefined, true, undefined, undefined, false, undefined, "10А"
    )
  );

  const app = express();
  app.use(express.json()); // лимит тела как в main.ts
  app.use("/api/grades", gradeRoutes(gradeRepo, userRepo));
  app.use("/api/admin", adminRoutes({
    userRepository: userRepo,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    gradeRepository: gradeRepo,
  }));
  app.use(errorHandlerMiddleware);

  const token = signToken({ userId: "adm-1", email: "admin@primakov.school", role: "ADMIN", permissions: [] });
  return { app, gradeRepo, token };
}

const PATHS = ["/api/grades/admin/import", "/api/admin/grades/import"];

describe.each(PATHS)("POST %s — валидация тела", (path) => {
  const post = async (body: unknown) => {
    const ctx = await createApp();
    const res = await request(ctx.app).post(path).set("Authorization", `Bearer ${ctx.token}`).send(body as object);
    const saved = await ctx.gradeRepo.findByStudentAndPeriod("std-1");
    return { res, saved };
  };

  it("принимает тело admin-web (csvData, defaultPeriod, classFilter)", async () => {
    const { res, saved } = await post({ csvData: ROW, defaultPeriod: "1 триместр", classFilter: "10А" });
    expect(res.status).toBe(200);
    expect(saved).toHaveLength(1);
  });

  it(`принимает ровно ${IMPORT_MAX_ROWS} строк данных с заголовком`, async () => {
    const csvData = ["Класс, ФИО, Предмет, Оценки, Период", ...Array(IMPORT_MAX_ROWS).fill(ROW)].join("\n");
    const { res } = await post({ csvData });
    expect(res.status).toBe(200);
  });

  it(`400 и ничего не сохранено, если строк больше ${IMPORT_MAX_ROWS}`, async () => {
    const csvData = ["Класс, ФИО, Предмет, Оценки, Период", ...Array(IMPORT_MAX_ROWS + 1).fill(ROW)].join("\n");
    const { res, saved } = await post({ csvData });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(saved).toHaveLength(0);
  });

  it.each([
    ["нет csvData", {}],
    ["csvData не строка", { csvData: ["10А", "Орлов"] }],
    ["csvData из пробелов", { csvData: "  \n " }],
    ["defaultPeriod длиннее колонки", { csvData: ROW, defaultPeriod: "x".repeat(MAX_GRADE_PERIOD_LENGTH + 1) }],
    ["defaultPeriod не строка", { csvData: ROW, defaultPeriod: 1 }],
    ["classFilter слишком длинный", { csvData: ROW, classFilter: "x".repeat(51) }],
    ["лишнее поле", { csvData: ROW, studentId: "std-1" }],
  ])("400 и ничего не сохранено: %s", async (_name, body) => {
    const { res, saved } = await post(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(saved).toHaveLength(0);
  });

  it("400: defaultPeriod из пробелов", async () => {
    const { res } = await post({ csvData: ROW, defaultPeriod: "  " });
    expect(res.status).toBe(400);
  });

  it.each([
    ["период длиннее колонки", `10А, Орлов Андрей, Алгебра, 5(1), ${"п".repeat(MAX_GRADE_PERIOD_LENGTH + 1)}`],
    ["предмет длиннее колонки", `10А, Орлов Андрей, ${"а".repeat(256)}, 5(1), 1 триместр`],
    ["пустой предмет", "10А, Орлов Андрей, , 5(1), 1 триместр"],
    ["пустое имя ученика", "10А, , Алгебра, 5(1), 1 триместр"],
    ["имя из одной буквы", "10А, О, Алгебра, 5(1), 1 триместр"],
    ["вес NaN", "10А, Орлов Андрей, Алгебра, 5(.), 1 триместр"],
    ["нулевой вес", "10А, Орлов Андрей, Алгебра, 5(0), 1 триместр"],
    ["вес больше допустимого", `10А, Орлов Андрей, Алгебра, 5(${MAX_GRADE_WEIGHT + 1}), 1 триместр`],
    ["оценок в строке больше лимита", `10А, Орлов Андрей, Алгебра, ${"5 ".repeat(MAX_GRADES_PER_ROW + 1)}, 1 триместр`],
  ])("строка попадает в errors и не сохраняется: %s", async (_name, badRow) => {
    const { res, saved } = await post({ csvData: [badRow, ROW].join("\n") });
    expect(res.status).toBe(200);
    expect(res.body.data.importedGradesCount).toBe(1);
    expect(res.body.data.errors).toHaveLength(1);
    expect(saved).toHaveLength(1);
  });

  it("строка другого класса при classFilter не даёт ошибок", async () => {
    const csvData = [`11Б, Кто-то, ${"а".repeat(256)}, 5, 1 триместр`, ROW].join("\n");
    const { res } = await post({ csvData, classFilter: "10А" });
    expect(res.status).toBe(200);
    expect(res.body.data.errors).toHaveLength(0);
  });

  it("ошибка про нехватку колонок не возвращает строку целиком", async () => {
    const { res } = await post({ csvData: [`10А ${"x".repeat(500)}`, ROW].join("\n") });
    expect(res.body.data.errors[0].length).toBeLessThan(200);
  });

  it(`400 и ничего не сохранено, если оценок больше ${MAX_GRADES_PER_IMPORT}`, async () => {
    const perRow = `10А, Орлов Андрей, Алгебра, ${"5 ".repeat(MAX_GRADES_PER_ROW)}, 1 триместр`;
    const rows = Math.floor(MAX_GRADES_PER_IMPORT / MAX_GRADES_PER_ROW) + 1;
    const { res, saved } = await post({ csvData: Array(rows).fill(perRow).join("\n") });
    expect(res.status).toBe(400);
    expect(saved).toHaveLength(0);
  });
});

describe("AdminImportMeshGradesUseCase — сбой хранилища", () => {
  it("не возвращает клиенту текст внутренней ошибки", async () => {
    const ctx = await createApp();
    jest.spyOn(ctx.gradeRepo, "saveBatch").mockRejectedValue(new Error('relation "grades" violates check constraint'));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await request(ctx.app).post(PATHS[0]).set("Authorization", `Bearer ${ctx.token}`).send({ csvData: ROW });
    expect(JSON.stringify(res.body)).not.toContain("constraint");
  });
});
