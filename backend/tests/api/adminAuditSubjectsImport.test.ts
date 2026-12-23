/**
 * BE-174: предметы пишутся в журнал как SUBJECT, импорт — записью на каждую созданную учётку без ПДн.
 */
import express from "express";
import request from "supertest";
import { AuditLogEntry } from "../../src/domain/repositories/IAuditRepository";
import { USER_EMAIL_TAKEN } from "../../src/domain/repositories/IUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockSubjectRepository } from "../../src/infrastructure/database/memory/MockSubjectRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const TEACHER_ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";
const FOREIGN_ID = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
const rowOf = (email: string) => ({ email, firstName: "Пётр", lastName: "Петров", role: "STUDENT" });

type Method = "post" | "delete" | "get";

function setup() {
  const teacher = new User(
    TEACHER_ID, Email.create("teacher@primakov.school").value, Password.fromHash(""), "Анна", "Иванова", "TEACHER",
    new Date("2026-01-15T10:00:00Z")
  );
  const users = new MockUserRepository([teacher]);
  const auditRepo = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: users,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      subjectRepository: new MockSubjectRepository(),
      auditRepository: auditRepo,
    })
  );
  app.use(errorHandlerMiddleware);
  const token = signToken({
    userId: "admin-1",
    email: "admin@primakov.school",
    role: "ADMIN",
    permissions: ROLE_PERMISSIONS.ADMIN || [],
  });
  const send = async (method: Method, path: string, body?: object) => {
    const res = await request(app)[method](`/api/admin${path}`).set("Authorization", `Bearer ${token}`).send(body);
    // Аудит пишется после "finish" ответа — даём записям завершиться
    await new Promise((resolve) => setImmediate(resolve));
    return res;
  };
  const logs = async (): Promise<AuditLogEntry[]> => (await auditRepo.getRecent({ limit: 200 })).value;
  return { users, auditRepo, send, logs };
}

afterEach(() => jest.restoreAllMocks());

describe("Аудит предметов и назначений (BE-174)", () => {
  it("создание, назначение, снятие и удаление указывают на id предмета", async () => {
    const { send, logs } = setup();

    const created = await send("post", "/subjects", { name: "Астрофизика", id: FOREIGN_ID });
    const subjectId = created.body.data.id as string;
    await send("post", `/teachers/${TEACHER_ID}/subjects`, { subjectId });
    await send("delete", `/teachers/${TEACHER_ID}/subjects/${subjectId}`);
    await send("delete", `/subjects/${subjectId}`);

    const entries = (await logs()).reverse();
    expect(entries.map((log) => [log.action, log.entity, log.entityId])).toEqual([
      ["CREATE_SUBJECT", "SUBJECT", subjectId],
      ["CREATE_TEACHER_SUBJECT", "SUBJECT", subjectId],
      ["DELETE_TEACHER_SUBJECT", "SUBJECT", subjectId],
      ["DELETE_SUBJECT", "SUBJECT", subjectId],
    ]);
    expect(entries[2].details?.params).toEqual({ teacherId: TEACHER_ID, subjectId });
  });

  it.each([
    ["предмет", "CREATE_SUBJECT", "/subjects", { id: FOREIGN_ID }],
    ["назначение", "CREATE_TEACHER_SUBJECT", `/teachers/${TEACHER_ID}/subjects`, { id: FOREIGN_ID, subjectId: "Иванов" }],
    ["назначение неизвестного предмета", "CREATE_TEACHER_SUBJECT", `/teachers/${TEACHER_ID}/subjects`, { subjectId: FOREIGN_ID }],
  ])("отклонённый запрос не берёт id из тела: %s", async (_name, action, path, body) => {
    const { send, logs } = setup();

    const res = await send("post", path, body);

    expect(res.status).toBeGreaterThanOrEqual(400);
    const [log] = await logs();
    expect(log).toMatchObject({ action: `FAILED_${action}`, entity: "SUBJECT" });
    expect(log.entityId).toBeUndefined();
  });

  it("не-UUID предмета в URL не сохраняется", async () => {
    const { send, logs } = setup();

    await send("delete", `/teachers/${TEACHER_ID}/subjects/Ivanov`, { id: FOREIGN_ID });

    const [log] = await logs();
    expect(log.entityId).toBeUndefined();
    expect(log.details?.params).toEqual({ teacherId: TEACHER_ID, subjectId: "[invalid]" });
  });

  it("журнал фильтруется по сущности SUBJECT", async () => {
    const { send } = setup();
    await send("post", "/subjects", { name: "Астрофизика" });
    await send("post", "/users", rowOf("new@primakov.school"));

    const res = await send("get", "/audit-logs?entity=SUBJECT");

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain("CREATE_SUBJECT");
    expect(JSON.stringify(res.body)).not.toContain("CREATE_USER");
  });
});

describe("Аудит импорта пользователей (BE-174)", () => {
  it("итоговая запись и по записи на каждую созданную учётку, без ПДн", async () => {
    const { users, send, logs } = setup();

    const res = await send("post", "/users/import", {
      users: [rowOf("one@primakov.school"), rowOf("two@primakov.school"), rowOf("teacher@primakov.school"), { email: "bad" }],
    });

    const ids = [
      (await users.findByEmail("one@primakov.school")).value!.id,
      (await users.findByEmail("two@primakov.school")).value!.id,
    ];
    const entries = await logs();
    expect(entries).toHaveLength(3);
    expect(entries.filter((log) => !log.entityId)).toHaveLength(1);
    const perUser = entries.filter((log) => log.entityId);
    expect(perUser.map((log) => log.entityId).sort()).toEqual([...ids].sort());
    for (const log of perUser) {
      expect(log).toMatchObject({ action: "CREATE_USER", entity: "USER", userId: "admin-1" });
      expect(log.details).toEqual({ method: "POST", path: "/users/import", statusCode: 200, params: {} });
    }
    const passwords = (res.body.data.credentials as Array<{ temporaryPassword: string }>).map((c) => c.temporaryPassword);
    expect(passwords).toHaveLength(2);
    for (const secret of [...passwords, "one@", "two@", "Пётр", "Петров"]) {
      expect(JSON.stringify(entries)).not.toContain(secret);
    }
  });

  it("ответ импорта не меняется: id учёток в него не попадают", async () => {
    const { users, send } = setup();

    const res = await send("post", "/users/import", { users: [rowOf("one@primakov.school")] });

    const id = (await users.findByEmail("one@primakov.school")).value!.id;
    expect(Object.keys(res.body.data).sort()).toEqual(["credentials", "errors", "failedCount", "importedCount"]);
    expect(JSON.stringify(res.body)).not.toContain(id);
  });

  it("ни одной созданной учётки — только итоговая запись", async () => {
    const { send, logs } = setup();

    await send("post", "/users/import", { users: [rowOf("teacher@primakov.school")] });

    expect(await logs()).toHaveLength(1);
  });

  it("сбой одной записи аудита не роняет импорт, логируется и не отменяет остальные", async () => {
    const { auditRepo, send, logs } = setup();
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest
      .spyOn(auditRepo, "record")
      .mockRejectedValueOnce(new Error("audit down"))
      .mockResolvedValueOnce(Result.fail("Failed to record audit log"));

    const res = await send("post", "/users/import", {
      users: [rowOf("one@primakov.school"), rowOf("two@primakov.school")],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.importedCount).toBe(2);
    expect(await logs()).toHaveLength(1);
    expect(consoleError).toHaveBeenCalledTimes(2);
  });
});

/** Размер параллельной пачки импорта — 4: пятая строка начинается после записи первых четырёх. */
describe("Аудит импорта пишется по мере создания учёток (BE-238)", () => {
  const FIRST_CHUNK = ["one", "two", "three", "four"].map((name) => rowOf(`${name}@primakov.school`));
  const FIFTH_EMAIL = "five@primakov.school";
  const ROWS = [...FIRST_CHUNK, rowOf(FIFTH_EMAIL)];

  it("учётки, созданные до остановки посреди импорта, уже в журнале", async () => {
    const { users, send, logs } = setup();
    const save = users.save.bind(users);
    let midImport: AuditLogEntry[] = [];
    jest.spyOn(users, "save").mockImplementation(async (user) => {
      if (user.email.value === FIFTH_EMAIL) midImport = await logs();
      return save(user);
    });

    await send("post", "/users/import", { users: ROWS });

    const ids = await Promise.all(FIRST_CHUNK.map(async (row) => (await users.findByEmail(row.email)).value!.id));
    expect(midImport.map((log) => log.entityId).sort()).toEqual([...ids].sort());
    expect(midImport.every((log) => log.action === "CREATE_USER" && log.userId === "admin-1")).toBe(true);
    expect(await logs()).toHaveLength(ROWS.length + 1);
  });

  it("сбой посреди импорта не отменяет записи об уже созданных учётках", async () => {
    const { users, send, logs } = setup();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const save = users.save.bind(users);
    jest.spyOn(users, "save").mockImplementation(async (user) => {
      if (user.email.value === FIFTH_EMAIL) throw new Error("db down");
      return save(user);
    });

    const res = await send("post", "/users/import", { users: ROWS });

    expect(res.status).toBe(500);
    const entries = await logs();
    expect(entries.filter((log) => log.action === "CREATE_USER" && log.entityId)).toHaveLength(FIRST_CHUNK.length);
    expect(entries.filter((log) => log.action === "FAILED_CREATE_USER")).toHaveLength(1);
  });
  it("сбой одной строки пачки: соседние учётки созданы и записаны как успешные", async () => {
    const { users, send, logs } = setup();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const findByEmail = users.findByEmail.bind(users);
    // Сбой до bcrypt: остальные строки пачки в этот момент ещё в работе
    jest.spyOn(users, "findByEmail").mockImplementation(async (email) => {
      if (email === FIRST_CHUNK[0].email) throw new Error("db down");
      return findByEmail(email);
    });

    const res = await send("post", "/users/import", { users: FIRST_CHUNK });

    expect(res.status).toBe(500);
    const perUser = (await logs()).filter((log) => log.entityId);
    expect(perUser.map((log) => [log.action, log.details?.statusCode])).toEqual(Array(3).fill(["CREATE_USER", 200]));
  });
});

describe("Неизвестный исход создания учётки (BE-243)", () => {
  const EMAIL = "lost@primakov.school";

  /** Учётка сохранена, но репозиторий вернул ошибку — как при обрыве соединения после фиксации. */
  const loseConfirmation = (users: MockUserRepository) => {
    const save = users.save.bind(users);
    jest.spyOn(users, "save").mockImplementation(async (user) => {
      await save(user);
      return user.email.value === EMAIL ? Result.fail("Failed to save user") : Result.ok();
    });
    return jest.spyOn(console, "error").mockImplementation(() => undefined);
  };

  it("одиночное создание: id в журнале и в серверном логе, без ПДн", async () => {
    const { users, send, logs } = setup();
    const consoleError = loseConfirmation(users);

    const res = await send("post", "/users", rowOf(EMAIL));

    expect(res.status).toBe(500);
    const id = (await users.findByEmail(EMAIL)).value!.id;
    expect(JSON.stringify(res.body)).not.toContain(id);
    const entries = await logs();
    expect(entries.map((log) => [log.action, log.entityId]).sort()).toEqual([
      ["FAILED_CREATE_USER", undefined],
      ["UNCONFIRMED_CREATE_USER", id],
    ]);
    const unconfirmed = entries.find((log) => log.entityId === id)!;
    expect(unconfirmed).toMatchObject({ entity: "USER", userId: "admin-1" });
    // Ответа ещё нет: статус 200 в записи был бы неправдой
    expect(unconfirmed.details).toEqual({ method: "POST", path: "/users", params: {}, changes: { role: "STUDENT" } });
    expect(JSON.stringify(consoleError.mock.calls)).toContain(id);
    expect(JSON.stringify([entries, consoleError.mock.calls])).not.toContain("lost@");
  });

  it("id попадает в серверный лог, не дожидаясь журнала", async () => {
    const { users, auditRepo, send } = setup();
    const consoleError = loseConfirmation(users);
    let loggedBeforeAudit = "";
    jest.spyOn(auditRepo, "record").mockImplementationOnce(async () => {
      loggedBeforeAudit = JSON.stringify(consoleError.mock.calls);
      return Result.fail("Failed to record audit log");
    });

    await send("post", "/users", rowOf(EMAIL));

    expect(loggedBeforeAudit).toContain((await users.findByEmail(EMAIL)).value!.id);
  });

  it("импорт: неподтверждённая строка отличается от созданных", async () => {
    const { users, send, logs } = setup();
    loseConfirmation(users);

    const res = await send("post", "/users/import", { users: [rowOf(EMAIL), rowOf("one@primakov.school")] });

    expect(res.body.data).toMatchObject({ importedCount: 1, failedCount: 1 });
    const lostId = (await users.findByEmail(EMAIL)).value!.id;
    const createdId = (await users.findByEmail("one@primakov.school")).value!.id;
    const perUser = (await logs()).filter((log) => log.entityId).map((log) => [log.action, log.entityId]);
    expect(perUser.sort()).toEqual([
      ["CREATE_USER", createdId],
      ["UNCONFIRMED_CREATE_USER", lostId],
    ]);
  });

  it("занятый email — отказ, а не неизвестный исход", async () => {
    const { users, send, logs } = setup();
    jest.spyOn(users, "save").mockResolvedValue(Result.fail(USER_EMAIL_TAKEN));

    await send("post", "/users", rowOf(EMAIL));

    expect((await logs()).map((log) => log.action)).toEqual(["FAILED_CREATE_USER"]);
  });
});
