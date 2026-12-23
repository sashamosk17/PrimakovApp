/** BE-252: автор заявки без прав персонала не узнаёт исполнителя; персонал видит его и в своих заявках. */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const AUTHOR_ID = "author-1";
const ASSIGNEE_ID = "staff-7";

async function getOwn(role: Role) {
  const repo = new MockRequestRepository();
  const createdAt = new Date(Date.UTC(2026, 9, 1));
  await repo.save({
    id: "own-1", type: "IT", title: "Проектор", description: "Не включается", status: "IN_PROGRESS",
    priority: "HIGH", creatorId: AUTHOR_ID, assigneeId: ASSIGNEE_ID, createdAt, updatedAt: createdAt,
  });
  const app = express();
  app.use("/api/requests", requestRoutes(repo));
  app.use(errorHandlerMiddleware);
  const token = signToken({ userId: AUTHOR_ID, email: "a@primakov.school", role, permissions: [] });
  return request(app).get("/api/requests").set("Authorization", `Bearer ${token}`);
}

describe("GET /api/requests: исполнитель (BE-252)", () => {
  it.each<Role>(["STUDENT", "TEACHER"])("%s не видит исполнителя своей заявки", async (role) => {
    const res = await getOwn(role);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ id: "own-1", status: "IN_PROGRESS", title: "Проектор" });
    expect(res.body.data[0]).not.toHaveProperty("assigneeId");
    expect(res.text).not.toContain(ASSIGNEE_ID);
  });

  it.each<Role>(["STAFF", "ADMIN", "SUPERADMIN"])("%s видит исполнителя своей заявки", async (role) => {
    expect((await getOwn(role)).body.data[0].assigneeId).toBe(ASSIGNEE_ID);
  });
});
