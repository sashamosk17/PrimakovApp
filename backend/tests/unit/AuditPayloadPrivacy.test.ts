/**
 * BE-64: тело запроса с персональными данными и свободным текстом не попадает в журнал аудита.
 */
import { EventEmitter } from "events";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { createAuditMiddleware } from "../../src/presentation/middleware/auditMiddleware";
import { Response } from "express";
import { AuthenticatedRequest } from "../../src/presentation/types";

const ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";

async function recordOf(req: { path: string } & Record<string, unknown>, statusCode = 200) {
  const auditRepo = new MockAuditRepository();
  const res = Object.assign(new EventEmitter(), { statusCode }) as unknown as Response;
  createAuditMiddleware(auditRepo)(
    { route: { path: req.path.replace(ID, ":id") }, ip: "203.0.113.7", user: { userId: "admin-1" }, ...req } as unknown as AuthenticatedRequest,
    res,
    jest.fn()
  );
  res.emit("finish");
  await new Promise((resolve) => setImmediate(resolve));
  return (await auditRepo.getRecent()).value![0];
}

describe("Аудит без тела запроса с ПДн (BE-64)", () => {
  it.each([
    ["отзыв", "PATCH", `/ratings/${ID}/status`, "RATING"],
    ["отзыв вне админки", "POST", "/ratings", "RATING"],
    ["заявка", "PATCH", `/requests/${ID}`, "REQUEST"],
    ["пользователь", "POST", "/users", "USER"],
    ["импорт оценок", "POST", "/grades/import", "GRADE"],
    ["замена учителя", "PATCH", `/schedules/lessons/${ID}/substitute`, "SCHEDULE"],
    ["объявление", "POST", "/announcements", "ANNOUNCEMENT"],
    ["предмет", "POST", "/subjects", "SUBJECT"],
    ["прочее", "POST", "/unknown", "SYSTEM"],
    ["путь со словом canteen вне столовой", "PATCH", "/requests/canteen", "CANTEEN"],
  ])("%s: сохраняются только действие, сущность и id", async (_name, method, path, entity) => {
    const log = await recordOf({
      method,
      path,
      body: { comment: "Иванов Пётр плохо объясняет", value: 2, csvData: "Иванов;5" },
    });

    expect(log.entity).toBe(entity);
    expect(log.details).toEqual({ method, path, statusCode: 200, params: path.includes(ID) ? { id: ID } : {} });
    expect(JSON.stringify(log)).not.toContain("Иванов");
  });

  it("неудачный запрос тоже пишется без тела", async () => {
    const log = await recordOf({ method: "POST", path: "/users", body: { firstName: "Пётр" } }, 400);

    expect(log.action).toBe("FAILED_CREATE_USER");
    expect(log.details).not.toHaveProperty("body");
  });

  it("id из тела берётся, только если это UUID, а не произвольный текст", async () => {
    const withUuid = await recordOf({ method: "POST", path: "/ratings", body: { id: ID } });
    const withText = await recordOf({ method: "POST", path: "/ratings", body: { id: "Иванов Пётр" } });

    expect(withUuid.entityId).toBe(ID);
    expect(withText.entityId).toBeUndefined();
  });

  it("меню столовой не содержит ПДн: тело сохраняется, поля вне схемы отброшены", async () => {
    const log = await recordOf({
      method: "POST",
      path: "/canteen/items",
      body: { name: "Суп", token: "abc" },
    });

    expect(log.details?.body).toEqual({ name: "Суп" });
  });
});
