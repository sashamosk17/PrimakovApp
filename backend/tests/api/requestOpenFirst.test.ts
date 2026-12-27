/** BE-209: GET /requests/assigned и /admin/requests отдают страницу, открытые заявки — раньше закрытых. */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { MockRatingRepository } from "../../src/infrastructure/database/mock/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Request as SupportRequest } from "../../src/domain/repositories/IRequestRepository";
import { signToken } from "../../src/shared/utils/jwt";

const ADMIN_ID = "admin-1";
const CLOSED_TOTAL = 105;

const headers = {
  Authorization: `Bearer ${signToken({ userId: ADMIN_ID, email: "a@primakov.school", role: "ADMIN", permissions: [] })}`,
};

/** 105 закрытых срочных заявок (closed-104 — самая новая) и открытые, созданные раньше них. */
async function createApp(userId = ADMIN_ID) {
  const repo = new MockRequestRepository();
  const add = async (id: string, minute: number, fields: Partial<SupportRequest>) => {
    const createdAt = new Date(Date.UTC(2026, 9, 1, 0, minute));
    await repo.save({
      id, type: "IT", title: id, description: "", status: "PENDING", priority: "LOW",
      creatorId: "user-9", assigneeId: ADMIN_ID, createdAt, updatedAt: createdAt, ...fields,
    });
  };
  // Встроенные заявки мока не должны попасть в ожидаемый порядок
  jest.replaceProperty(repo as unknown as { requests: SupportRequest[] }, "requests", []);
  await add("open-low-old", 0, {});
  await add("open-low-new", 1, { status: "IN_PROGRESS" });
  await add("open-high", 2, { priority: "HIGH" });
  for (let i = 0; i < CLOSED_TOTAL; i++) {
    await add(`closed-${i}`, 10 + i, { status: i % 2 ? "COMPLETED" : "CANCELLED", priority: i === 0 ? "URGENT" : "MEDIUM" });
  }
  const app = express();
  app.use("/api/requests", requestRoutes(repo));
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: repo,
      ratingRepository: new MockRatingRepository(),
    })
  );
  app.use(errorHandlerMiddleware);
  const auth =
    userId === ADMIN_ID
      ? headers
      : { Authorization: `Bearer ${signToken({ userId, email: "u@primakov.school", role: "STUDENT", permissions: [] })}` };
  return (path: string) => request(app).get(`/api${path}`).set(auth);
}

const ids = (res: request.Response): string[] => res.body.data.map((r: { id: string }) => r.id);

describe("GET /api/requests: свои открытые заявки на первой странице (BE-271)", () => {
  it("старая открытая заявка не вытесняется новыми закрытыми", async () => {
    const get = await createApp("user-9");

    const res = await get("/requests?limit=4");

    expect(ids(res)).toEqual(["open-high", "open-low-new", "open-low-old", "closed-104"]);
  });
});

describe.each([
  // Очередь исполнителя: при равном приоритете старые первыми; реестр администратора — новые первыми
  ["/requests/assigned", ["open-high", "open-low-old", "open-low-new"]],
  ["/admin/requests", ["open-high", "open-low-new", "open-low-old"]],
])("GET /api%s: открытые первыми и лимит (BE-209)", (path, open) => {
  it("без параметров — массив из 100: открытые, затем закрытые от новых к старым", async () => {
    const res = await (await createApp())(path);

    expect(res.status).toBe(200);
    expect(ids(res)).toHaveLength(100);
    expect(ids(res).slice(0, 5)).toEqual([...open, "closed-104", "closed-103"]);
  });

  it("limit и offset листают без повторов и пропусков", async () => {
    const get = await createApp();

    expect(ids(await get(`${path}?limit=2`))).toEqual(open.slice(0, 2));
    expect(ids(await get(`${path}?limit=2&offset=2`))).toEqual([open[2], "closed-104"]);
    expect(ids(await get(`${path}?offset=100`))).toHaveLength(CLOSED_TOTAL + open.length - 100);
  });

  it.each(["limit=0", "limit=101", "limit=abc", "offset=-1", "limit=1&limit=2"])("%s → 400 VALIDATION_ERROR", async (query) => {
    const res = await (await createApp())(`${path}?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
