/**
 * BE-57: автора отзыва видит только SUPERADMIN. ADMIN модерирует отзывы, но `userId` не получает.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { ratingRoutes } from "../../src/presentation/routes/ratingRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { Rating } from "../../src/domain/entities/Rating";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const RATING_ID = "8d4fa1c3-6e5a-4c9d-9f4b-5a6c7d8e9f04";
const AUTHOR_ID = "11111111-0000-4000-8000-000000000001";
const REVIEW = { id: RATING_ID, teacherId: "teacher-1", value: 4, comment: "Отзыв", status: "APPROVED" };

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({
    userId: `${role.toLowerCase()}-1`,
    email: "viewer@primakov.school",
    role,
    permissions: ROLE_PERMISSIONS[role] || [],
  })}`,
});

function createApp() {
  const ratingRepository = new MockRatingRepository([
    new Rating(RATING_ID, "teacher-1", AUTHOR_ID, 4, new Date("2026-10-01T10:00:00Z"), "Отзыв"),
  ]);
  const userRepository = new MockUserRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/ratings", ratingRoutes(ratingRepository, userRepository));
  app.use("/api/admin", adminRoutes({ userRepository, requestRepository: new MockRequestRepository(), ratingRepository }));
  app.use(errorHandlerMiddleware);
  return app;
}

const list = (role: Role) => request(createApp()).get("/api/admin/ratings").set(auth(role));
const hide = (role: Role) =>
  request(createApp()).patch(`/api/admin/ratings/${RATING_ID}/status`).set(auth(role)).send({ status: "HIDDEN" });

describe("Автор отзыва (BE-57)", () => {
  it("ADMIN получает список отзывов без автора", async () => {
    const res = await list("ADMIN");

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([expect.objectContaining(REVIEW)]);
    expect(res.body.data[0]).not.toHaveProperty("userId");
    expect(res.text).not.toContain(AUTHOR_ID);
  });

  it("ADMIN получает ответ модерации без автора", async () => {
    const res = await hide("ADMIN");

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ ...REVIEW, status: "HIDDEN" });
    expect(res.body.data).not.toHaveProperty("userId");
    expect(res.text).not.toContain(AUTHOR_ID);
  });

  // Без подписи admin-web берёт её из userId и падает, если его нет
  it("вместо автора ADMIN получает подпись «Аноним»", async () => {
    expect((await list("ADMIN")).body.data[0].userName).toBe("Аноним");
    expect((await hide("ADMIN")).body.data.userName).toBe("Аноним");
  });

  it("SUPERADMIN видит автора в списке и в ответе модерации", async () => {
    const listed = await list("SUPERADMIN");
    const moderated = await hide("SUPERADMIN");

    expect(listed.body.data).toEqual([expect.objectContaining({ ...REVIEW, userId: AUTHOR_ID })]);
    expect(listed.body.data[0]).not.toHaveProperty("userName");
    expect(moderated.body.data).toMatchObject({ ...REVIEW, status: "HIDDEN", userId: AUTHOR_ID });
  });

  it.each<Role>(["ADMIN", "SUPERADMIN"])("GET /api/ratings не раскрывает автора: %s", async (role) => {
    const res = await request(createApp()).get("/api/ratings?teacherId=teacher-1").set(auth(role));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.text).not.toContain(AUTHOR_ID);
  });

  it.each<Role>(["STUDENT", "TEACHER", "STAFF"])("%s не открывает список и модерацию отзывов", async (role) => {
    expect((await list(role)).status).toBe(403);
    expect((await hide(role)).status).toBe(403);
  });
});
