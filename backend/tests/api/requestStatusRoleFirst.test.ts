/** BE-220: право на смену статуса зависит только от роли и проверяется до поиска заявки и разбора ввода. */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { UpdateRequestStatusUseCase, REQUEST_FORBIDDEN } from "../../src/application/request/UpdateRequestStatusUseCase";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const EXISTING_ID = "7b7e1c1a-0f5e-4c55-9d0e-3f1a2b3c4d5e";
const MISSING_ID = "9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";

async function createRepository() {
  const repository = new MockRequestRepository();
  const createdAt = new Date("2026-01-10T10:00:00Z");
  await repository.save({
    id: EXISTING_ID,
    type: "IT",
    title: "Сломан монитор",
    description: "Нет картинки",
    status: "PENDING",
    priority: "HIGH",
    creatorId: "user-1",
    createdAt,
    updatedAt: createdAt,
  });
  return repository;
}

async function patchStatus(role: Role, id: string, body: object = { status: "IN_PROGRESS" }) {
  const app = express();
  app.use(express.json());
  app.use("/api/requests", requestRoutes(await createRepository()));
  app.use(errorHandlerMiddleware);
  const token = signToken({ userId: "user-1", email: "u@primakov.school", role, permissions: [] });
  return request(app).patch(`/api/requests/${id}/status`).set({ Authorization: `Bearer ${token}` }).send(body);
}

describe.each(["STUDENT", "TEACHER"] as const)("PATCH /requests/:id/status, роль %s (BE-220)", (role) => {
  it("403 с одинаковым телом для существующей и несуществующей заявки", async () => {
    const existing = await patchStatus(role, EXISTING_ID);
    const missing = await patchStatus(role, MISSING_ID);

    expect([existing.status, missing.status]).toEqual([403, 403]);
    expect(missing.body).toEqual(existing.body);
  });

  it("403, а не 400, при невалидных id и теле", async () => {
    const res = await patchStatus(role, "not-a-uuid", { status: "WRONG" });

    expect(res.status).toBe(403);
  });
});

describe.each(["STAFF", "ADMIN"] as const)("PATCH /requests/:id/status, роль %s (BE-220)", (role) => {
  it("404 для несуществующей заявки", async () => {
    const res = await patchStatus(role, MISSING_ID);

    expect(res.status).toBe(404);
  });
});

describe("UpdateRequestStatusUseCase: роль до поиска заявки (BE-220)", () => {
  it.each(["STUDENT", "TEACHER"] as const)("%s получает отказ в правах и для несуществующей заявки", async (role) => {
    const useCase = new UpdateRequestStatusUseCase(await createRepository());

    const result = await useCase.execute({ id: MISSING_ID, status: "IN_PROGRESS", actorId: "user-1", actorRole: role });

    expect(result.error).toBe(REQUEST_FORBIDDEN);
  });
});
