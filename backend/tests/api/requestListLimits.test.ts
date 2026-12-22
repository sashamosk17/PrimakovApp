/** BE-157: GET /requests и /requests/type/:type отдают страницу, а не всю историю. */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const TOTAL = 105;
const OWNER = "owner-1";

const bearer = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: OWNER, email: "o@primakov.school", role, permissions: [] })}`,
});

/** 105 заявок типа CLEANING одного автора: r-104 — самая новая. */
async function createApp() {
  const repo = new MockRequestRepository();
  for (let i = 0; i < TOTAL; i++) {
    const createdAt = new Date(Date.UTC(2026, 9, 1, 0, i));
    await repo.save({
      id: `r-${i}`, type: "CLEANING", title: `Заявка ${i}`, description: "", status: "PENDING", priority: "URGENT",
      creatorId: OWNER, createdAt, updatedAt: createdAt,
    });
  }
  const app = express();
  app.use(express.json());
  app.use("/api/requests", requestRoutes(repo));
  app.use(errorHandlerMiddleware);
  return (path: string) => request(app).get(`/api/requests${path}`).set(bearer("STAFF"));
}

const ids = (res: request.Response): string[] => res.body.data.map((r: { id: string }) => r.id);

describe.each(["", "/type/cleaning"])("GET /api/requests%s: лимит (BE-157)", (path) => {
  it("без параметров — массив из 100 самых новых (старые APK параметров не шлют)", async () => {
    const res = await (await createApp())(path);

    expect(res.status).toBe(200);
    expect(ids(res)).toHaveLength(100);
    expect(ids(res)[0]).toBe("r-104");
  });

  it("limit и offset листают без повторов и пропусков", async () => {
    const get = await createApp();

    expect(ids(await get(`${path}?limit=2`))).toEqual(["r-104", "r-103"]);
    expect(ids(await get(`${path}?limit=2&offset=2`))).toEqual(["r-102", "r-101"]);
    expect((await get(`${path}?limit=100&offset=1000`)).body.data).toEqual([]);
  });

  it.each(["limit=0", "limit=101", "limit=-1", "limit=1.5", "limit=abc", "limit=", "offset=-1", "offset=99999999999", "limit=1&limit=2"])(
    "%s → 400 VALIDATION_ERROR",
    async (query) => {
      const res = await (await createApp())(`${path}?${query}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  );
});
