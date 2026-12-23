import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { GetAuditLogsUseCase } from "../../src/application/admin/GetAuditLogsUseCase";
import { createAuditMiddleware } from "../../src/presentation/middleware/auditMiddleware";
import { EventEmitter } from "events";
import { Result } from "../../src/shared/Result";
import { Response } from "express";
import { AuthenticatedRequest } from "../../src/presentation/types";

describe("Audit Logging & Control System", () => {
  let auditRepo: MockAuditRepository;
  let useCase: GetAuditLogsUseCase;

  beforeEach(() => {
    auditRepo = new MockAuditRepository();
    useCase = new GetAuditLogsUseCase(auditRepo);
  });

  describe("GetAuditLogsUseCase", () => {
    it("should return empty list when no logs are recorded", async () => {
      const result = await useCase.execute();
      expect(result.isSuccess).toBe(true);
      expect(result.value.logs).toEqual([]);
      expect(result.value.total).toBe(0);
    });

    it("should record entries and retrieve them sorted", async () => {
      await auditRepo.record({
        userId: "user-123",
        userEmail: "admin@primakov.school",
        action: "UPDATE_USER",
        entity: "USER",
        entityId: "target-456",
        details: { role: "TEACHER" },
      });

      await auditRepo.record({
        userId: "user-123",
        userEmail: "admin@primakov.school",
        action: "CREATE_SCHEDULE",
        entity: "SCHEDULE",
        entityId: "sched-789",
      });

      const result = await useCase.execute();
      expect(result.isSuccess).toBe(true);
      expect(result.value.total).toBe(2);
      expect(result.value.logs.length).toBe(2);
      expect(result.value.logs[0].action).toBe("CREATE_SCHEDULE");
      expect(result.value.logs[1].action).toBe("UPDATE_USER");
    });

    it("should filter logs by entity", async () => {
      await auditRepo.record({
        userId: "user-1",
        action: "CREATE_USER",
        entity: "USER",
      });
      await auditRepo.record({
        userId: "user-1",
        action: "CREATE_CANTEEN",
        entity: "CANTEEN",
      });

      const userLogs = await useCase.execute({ entity: "USER" });
      expect(userLogs.isSuccess).toBe(true);
      expect(userLogs.value.logs.length).toBe(1);
      expect(userLogs.value.logs[0].entity).toBe("USER");
    });
  });

  describe("createAuditMiddleware", () => {
    it("should ignore GET requests without recording audit", () => {
      const middleware = createAuditMiddleware(auditRepo);
      const req = { method: "GET", path: "/api/admin/users" } as unknown as AuthenticatedRequest;
      const res = new EventEmitter() as unknown as Response;
      const next = jest.fn();

      middleware(req, res, next);
      expect(next).toHaveBeenCalled();
    });

    it("should intercept POST requests without storing the request body", async () => {
      const middleware = createAuditMiddleware(auditRepo);
      const req = {
        method: "POST",
        path: "/api/admin/users",
        body: { email: "student@primakov.school", password: "SecretPassword123!" },
        user: { userId: "admin-uuid", email: "admin@primakov.school" },
      } as unknown as AuthenticatedRequest;
      const res = Object.assign(new EventEmitter(), { statusCode: 201 }) as unknown as Response;
      const next = jest.fn();

      middleware(req, res, next);
      expect(next).toHaveBeenCalled();

      // Trigger finish event
      res.emit("finish");

      // Give event loop time to write
      await new Promise((resolve) => setTimeout(resolve, 20));

      const logs = await auditRepo.getRecent();
      expect(logs.isSuccess).toBe(true);
      expect(logs.value.length).toBe(1);
      expect(logs.value[0].action).toBe("CREATE_USER");
      expect(logs.value[0].details).not.toHaveProperty("body");
    });
  });
});


describe("Аудит сброса пароля и IP-адреса (ACC-01, ревью безопасности)", () => {
  const USER_ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";

  async function recordOf(req: Record<string, unknown>, statusCode = 200) {
    const auditRepo = new MockAuditRepository();
    const res = Object.assign(new EventEmitter(), { statusCode }) as unknown as Response;
    createAuditMiddleware(auditRepo)(req as unknown as AuthenticatedRequest, res, jest.fn());
    res.emit("finish");
    await new Promise((resolve) => setTimeout(resolve, 20));
    return (await auditRepo.getRecent()).value[0];
  }

  it("сброс пароля пишется отдельным действием с id пользователя, а не как создание", async () => {
    const log = await recordOf({
      method: "POST",
      path: `/users/${USER_ID}/reset-password`,
      route: { path: "/users/:id/reset-password" },
      body: {},
      ip: "203.0.113.7",
      headers: {},
      user: { userId: "admin-1", email: "admin@primakov.school" },
    });

    expect(log.action).toBe("RESET_USER_PASSWORD");
    expect(log.entityId).toBe(USER_ID);
  });

  it("IP берётся из req.ip (с учётом trust proxy), а не из подделываемого X-Forwarded-For", async () => {
    const log = await recordOf({
      method: "PATCH",
      path: `/users/${USER_ID}/status`,
      route: { path: "/users/:id/status" },
      body: { isActive: false },
      ip: "203.0.113.7",
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.7" },
      user: { userId: "admin-1", email: "admin@primakov.school" },
    });

    expect(log.ipAddress).toBe("203.0.113.7");
  });
});

describe("Лог о сбое записи в журнал (BE-246)", () => {
  const USER_ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";
  const EMAIL = "admin@primakov.school";
  const IP = "203.0.113.7";
  const failures: [string, () => ReturnType<MockAuditRepository["record"]>][] = [
    ["вернул ошибку", () => Promise.resolve(Result.fail<never>("audit down"))],
    ["бросил исключение", () => Promise.reject(new Error("audit down"))],
  ];

  afterEach(() => jest.restoreAllMocks());

  async function failedLogOf(failure: () => ReturnType<MockAuditRepository["record"]>, req: Record<string, unknown>) {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const auditRepo = new MockAuditRepository();
    jest.spyOn(auditRepo, "record").mockImplementation(failure);
    const res = Object.assign(new EventEmitter(), { statusCode: 200 }) as unknown as Response;
    createAuditMiddleware(auditRepo)(req as unknown as AuthenticatedRequest, res, jest.fn());
    res.emit("finish");
    await new Promise((resolve) => setImmediate(resolve));
    expect(errorSpy).toHaveBeenCalledTimes(1);
    return errorSpy.mock.calls[0].join(" ");
  }

  const request = (path: string, pattern: string) => ({
    method: "PATCH",
    path,
    route: { path: pattern },
    body: { isActive: false },
    ip: IP,
    user: { userId: "admin-1", email: EMAIL },
  });

  it.each(failures)("репозиторий %s: в строке есть действие и id, но нет ПДн", async (_name, failure) => {
    const line = await failedLogOf(failure, request(`/users/${USER_ID}/status`, "/users/:id/status"));

    expect(line).toContain("Failed to write audit record");
    expect(line).toContain("action=UPDATE_USER");
    expect(line).toContain(`entityId=${USER_ID}`);
    expect(line).toContain("audit down");
    expect(line).not.toContain(EMAIL);
    expect(line).not.toContain(IP);
    expect(line).not.toContain("isActive");
  });

  it.each(failures)("репозиторий %s, id нет: в строке только действие", async (_name, failure) => {
    const line = await failedLogOf(failure, request("/users", "/users"));

    expect(line).toContain("action=UPDATE_USER");
    expect(line).not.toContain("entityId=");
  });

  it("запись не удалось даже собрать: сбой всё равно в логе, функция не бросает", async () => {
    const req = request("/users", "/users");
    Object.defineProperty(req, "user", {
      get: () => {
        throw new Error("broken request");
      },
    });

    const line = await failedLogOf(failures[0][1], req);

    expect(line).toContain("Failed to write audit record");
    expect(line).toContain("broken request");
    expect(line).not.toContain("action=");
  });
});
