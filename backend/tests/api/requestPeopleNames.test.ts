/** BE-272: имя автора и исполнителя в заявке; имя исполнителя не получает автор без прав персонала. */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const AUTHOR_ID = "author-1";

async function get(path: string, role: Role) {
  const repo = new MockRequestRepository();
  const createdAt = new Date(Date.UTC(2026, 9, 1));
  await repo.save({
    id: "own-1", type: "IT", title: "Проектор", description: "Не включается", status: "IN_PROGRESS",
    priority: "HIGH", creatorId: AUTHOR_ID, assigneeId: "staff-7", createdAt, updatedAt: createdAt,
    creatorName: "Анна Петрова", assigneeName: "Олег Морозов",
  });
  const app = express();
  app.use("/api/requests", requestRoutes(repo));
  app.use(errorHandlerMiddleware);
  const token = signToken({ userId: AUTHOR_ID, email: "a@primakov.school", role, permissions: [] });
  return request(app).get(path).set("Authorization", `Bearer ${token}`);
}

describe("имена в заявке (BE-272)", () => {
  it.each<Role>(["STUDENT", "TEACHER"])("%s не получает имя исполнителя своей заявки", async (role) => {
    const res = await get("/api/requests", role);

    expect(res.body.data[0]).not.toHaveProperty("assigneeName");
    expect(res.text).not.toContain("Морозов");
  });

  it.each(["/api/requests", "/api/requests/active", "/api/requests/type/it"])(
    "персонал получает оба имени: %s",
    async (path) => {
      const res = await get(path, "STAFF");

      expect(res.body.data.find((r: { id: string }) => r.id === "own-1")).toMatchObject({ creatorName: "Анна Петрова", assigneeName: "Олег Морозов" });
    }
  );
});
