/**
 * BE-29: импорт оценок МЭШ валидируется Zod-схемой
 * (`/api/admin/grades/import`).
 */
import request from "supertest";
import express from "express";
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
  app.use("/api/admin", adminRoutes({
    userRepository: userRepo,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    gradeRepository: gradeRepo,
  }));
  app.use(errorHandlerMiddleware);

  const token = signToken({ userId: "adm-1", email: "admin@primakov.school", role: "ADMIN", permissions: [] });
  return { app, gradeRepo, userRepo, token };
}

const PATHS = ["/api/admin/grades/import"];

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
    ["пустое имя ученика", "10А, , Алгебра, 5(1), 1 триместр"],
    ["имя из одной буквы", "10А, О, Алгебра, 5(1), 1 триместр"],
  ])("строка попадает в errors и не сохраняется: %s", async (_name, badRow) => {
    const { res, saved } = await post({ csvData: [badRow, ROW].join("\n") });
    expect(res.status).toBe(200);
    expect(res.body.data.importedGradesCount).toBe(1);
    expect(res.body.data.errors).toHaveLength(1);
    expect(saved).toHaveLength(1);
  });

  it.each([
    ["период длиннее колонки", `10А, Орлов Андрей, Алгебра, 5(1), ${"п".repeat(MAX_GRADE_PERIOD_LENGTH + 1)}`],
    ["предмет длиннее колонки", `10А, Орлов Андрей, ${"а".repeat(256)}, 5(1), 1 триместр`],
    ["пустой предмет", "10А, Орлов Андрей, , 5(1), 1 триместр"],
  ])("предмет или период не определён — оценки этого ученика не импортируются (BE-204): %s", async (_name, badRow) => {
    const { res, saved } = await post({ csvData: [badRow, ROW].join("\n") });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ importedGradesCount: 0, removedGradesCount: 0 });
    expect(res.body.data.errors).toHaveLength(2);
    expect(saved).toHaveLength(0);
  });

  it.each([
    ["вес NaN", "10А, Орлов Андрей, Алгебра, 5(.), 1 триместр"],
    ["нулевой вес", "10А, Орлов Андрей, Алгебра, 5(0), 1 триместр"],
    ["вес, который БД округлит до нуля (BE-203)", "10А, Орлов Андрей, Алгебра, 4(1) 5(0.04), 1 триместр"],
    ["вес больше допустимого", `10А, Орлов Андрей, Алгебра, 5(${MAX_GRADE_WEIGHT + 1}), 1 триместр`],
    ["оценок в строке больше лимита", `10А, Орлов Андрей, Алгебра, ${"5 ".repeat(MAX_GRADES_PER_ROW + 1)}, 1 триместр`],
    ["оценок нет", "10А, Орлов Андрей, Алгебра, , 1 триместр"],
  ])("ошибка в оценках — не импортируется вся тройка «ученик, предмет, период» (BE-204): %s", async (_name, badRow) => {
    const { res, saved } = await post({ csvData: [badRow, ROW, ROW.replace("Алгебра", "Физика")].join("\n") });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ importedGradesCount: 1, removedGradesCount: 0 });
    expect(res.body.data.errors).toHaveLength(2);
    expect(saved.map((g) => g.subjectName)).toEqual(["Физика"]);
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
    jest.spyOn(ctx.gradeRepo, "replaceImported").mockRejectedValue(new Error('relation "grades" violates check constraint'));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await request(ctx.app).post(PATHS[0]).set("Authorization", `Bearer ${ctx.token}`).send({ csvData: ROW });
    expect(JSON.stringify(res.body)).not.toContain("constraint");
  });
});

describe.each(PATHS)("POST %s — сопоставление ученика (BE-88)", (path) => {
  type Student = { id: string; lastName: string; firstName: string; groupName?: string };

  /** В базе уже есть std-1 — Орлов Андрей, 10А. */
  const importFor = async (students: Student[], rows: string[]) => {
    const ctx = await createApp();
    for (const s of students) {
      await ctx.userRepo.save(
        new User(
          s.id, Email.create(`${s.id}@primakov.school`).value!,
          Password.fromHash("$2b$10$hashedpasswordplaceholder1234567890"),
          s.firstName, s.lastName, "STUDENT", new Date(),
          undefined, true, undefined, undefined, false, undefined, s.groupName
        )
      );
    }
    const res = await request(ctx.app)
      .post(path)
      .set("Authorization", `Bearer ${ctx.token}`)
      .send({ csvData: rows.join("\n") });
    expect(res.status).toBe(200);
    const gradesOf = async (id: string) => (await ctx.gradeRepo.findByStudentAndPeriod(id)).length;
    return { data: res.body.data, gradesOf };
  };

  const row = (name: string, group = "10А") => `${group}, ${name}, Алгебра, 5(1), 1 триместр`;

  it.each([
    "Орлов Андрей",
    "Андрей Орлов",
    "орлов   АНДРЕЙ",
    "Орлов Андрей Петрович",
    "Андрей Петрович Орлов",
    "Орлов Андрей Ильич",
    "Орлов Андрей Гасан оглы",
  ])("находит ученика по полному имени: «%s»", async (name) => {
    const { data, gradesOf } = await importFor([], [row(name)]);
    expect(data.matchedStudentsCount).toBe(1);
    expect(await gradesOf("std-1")).toBe(1);
  });

  it.each([
    "Ор",
    "Орлов",
    "Орлов А",
    "Орлов Андре",
    "Орлов Андрейка",
    "Козорлов Андрей",
    "Орлов Андрей Мария",
    "Орлов Андрей и Петров Иван",
  ])("неполное или чужое имя не сопоставляется: «%s»", async (name) => {
    const { data, gradesOf } = await importFor([], [row(name)]);
    expect(data.importedGradesCount).toBe(0);
    expect(data.unmatchedStudents).toEqual([`10А - ${name}`]);
    expect(await gradesOf("std-1")).toBe(0);
  });

  it("ё и е в ФИО равнозначны", async () => {
    const { gradesOf } = await importFor(
      [{ id: "std-2", lastName: "Королёв", firstName: "Пётр", groupName: "10А" }],
      [row("Королев Петр")]
    );
    expect(await gradesOf("std-2")).toBe(1);
  });

  it("полные тёзки в одном классе: строка в errors без ФИО, остальные строки импортируются", async () => {
    const { data, gradesOf } = await importFor(
      [
        { id: "std-2", lastName: "Орлов", firstName: "Андрей", groupName: "10А" },
        { id: "std-3", lastName: "Белова", firstName: "Анна", groupName: "10А" },
      ],
      [row("Орлов Андрей"), row("Белова Анна")]
    );
    expect(data.errors).toHaveLength(1);
    expect(data.errors[0]).toMatch(/^Строка 1: .*нескольким/);
    expect(data.errors[0]).not.toContain("Орлов");
    expect(data.unmatchedStudents).toEqual([]);
    expect(await gradesOf("std-1")).toBe(0);
    expect(await gradesOf("std-2")).toBe(0);
    expect(await gradesOf("std-3")).toBe(1);
  });

  it("отчество в базе только у одного из тёзок не снимает неоднозначность", async () => {
    const { data, gradesOf } = await importFor(
      [{ id: "std-2", lastName: "Орлов", firstName: "Андрей Петрович", groupName: "10А" }],
      [row("Орлов Андрей Петрович")]
    );
    expect(data.errors).toHaveLength(1);
    expect(await gradesOf("std-1")).toBe(0);
    expect(await gradesOf("std-2")).toBe(0);
  });

  it("фамилия на -ич в конце не принимается за отчество", async () => {
    const { data, gradesOf } = await importFor(
      [{ id: "std-2", lastName: "Петрович", firstName: "Иван", groupName: "10А" }],
      [row("Иван Петрович Кравич")]
    );
    expect(data.unmatchedStudents).toHaveLength(1);
    expect(await gradesOf("std-2")).toBe(0);
  });

  it("тёзки в разных классах различаются по классу", async () => {
    const { gradesOf } = await importFor(
      [{ id: "std-2", lastName: "Орлов", firstName: "Андрей", groupName: "11Б" }],
      [row("Орлов Андрей", "11Б")]
    );
    expect(await gradesOf("std-1")).toBe(0);
    expect(await gradesOf("std-2")).toBe(1);
  });

  it.each(["10А", ""])("ученик без класса не подходит к строке с классом «%s»", async (group) => {
    const { data, gradesOf } = await importFor(
      [{ id: "std-2", lastName: "Белова", firstName: "Анна" }],
      [row("Белова Анна", group)]
    );
    expect(data.unmatchedStudents).toHaveLength(1);
    expect(await gradesOf("std-2")).toBe(0);
  });
});

describe.each(PATHS)("POST %s — написание класса (BE-186)", (path) => {
  const importWith = async (group: string, classFilter?: string) => {
    const ctx = await createApp();
    const res = await request(ctx.app)
      .post(path)
      .set("Authorization", `Bearer ${ctx.token}`)
      .send({ csvData: `${group}, Орлов Андрей, Алгебра, 5(1), 1 триместр`, classFilter });
    expect(res.status).toBe(200);
    return res.body.data;
  };

  it.each(["10-А", "10 а", "10\u2014A"])("находит ученика 10А по классу «%s»", async (group) => {
    expect((await importWith(group)).importedGradesCount).toBe(1);
  });

  it.each([
    ["10А", "10-А"],
    ["10-А", "10 а"],
    ["10\u00a0А", "10\u2013A"],
  ])("classFilter не отбрасывает строку того же класса: «%s» и «%s»", async (group, classFilter) => {
    expect((await importWith(group, classFilter)).importedGradesCount).toBe(1);
  });

  it("classFilter из одних разделителей не снимает фильтр", async () => {
    expect((await importWith("10А", " - ")).importedGradesCount).toBe(0);
  });
});
