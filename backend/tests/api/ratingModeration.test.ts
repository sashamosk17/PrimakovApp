/**
 * Модерация отзывов через API (BE-55): скрытый отзыв не попадает в GET /api/ratings,
 * удаление убирает запись.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { ratingRoutes } from "../../src/presentation/routes/ratingRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Rating, RatingStatus } from "../../src/domain/entities/Rating";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

const adminToken = signToken({
  userId: "admin-1",
  email: "admin@primakov.school",
  role: "ADMIN",
  permissions: ROLE_PERMISSIONS.ADMIN,
});

const TARGET_ID = "4a6c8e0f-1b2d-4c3e-8f5a-6b7c8d9e0f1a";

const makeRating = (id: string): Rating =>
  new Rating(id, "teacher-1", "student-1", 4, new Date("2026-10-01T10:00:00Z"), "Отзыв");

function createApp() {
  const ratingRepository = new MockRatingRepository([makeRating("visible"), makeRating(TARGET_ID)]);
  const app = express();
  app.use(express.json());
  app.use("/api/ratings", ratingRoutes(ratingRepository, new MockUserRepository()));
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository,
    }),
  );
  app.use(errorHandlerMiddleware);
  return app;
}

const auth = { Authorization: `Bearer ${adminToken}` };

async function publishedIds(app: express.Express): Promise<string[]> {
  const res = await request(app).get("/api/ratings?teacherId=teacher-1").set(auth);
  expect(res.status).toBe(200);
  return res.body.data.map((r: { id: string }) => r.id);
}

const setStatus = (app: express.Express, status: RatingStatus) =>
  request(app).patch(`/api/admin/ratings/${TARGET_ID}/status`).set(auth).send({ status });

describe("Модерация отзывов (BE-55)", () => {
  it.each<RatingStatus>(["HIDDEN", "PENDING"])(
    "отзыв в статусе %s не отдаётся в GET /api/ratings, но виден в админке",
    async (status) => {
      const app = createApp();

      expect((await setStatus(app, status)).status).toBe(200);

      expect(await publishedIds(app)).toEqual(["visible"]);
      const adminList = await request(app).get("/api/admin/ratings").set(auth);
      expect(adminList.body.data).toContainEqual(expect.objectContaining({ id: TARGET_ID, status }));
    },
  );

  it("возвращённый в APPROVED отзыв снова отдаётся", async () => {
    const app = createApp();
    await setStatus(app, "HIDDEN");

    await setStatus(app, "APPROVED");

    expect(await publishedIds(app)).toEqual(["visible", TARGET_ID]);
  });

  it("DELETE убирает отзыв из обоих списков", async () => {
    const app = createApp();

    const res = await request(app).delete(`/api/admin/ratings/${TARGET_ID}`).set(auth);

    expect(res.status).toBe(200);
    expect(await publishedIds(app)).toEqual(["visible"]);
    const adminList = await request(app).get("/api/admin/ratings").set(auth);
    expect(adminList.body.data.map((r: { id: string }) => r.id)).toEqual(["visible"]);
  });
});
