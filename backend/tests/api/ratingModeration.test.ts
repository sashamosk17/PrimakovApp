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
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

const TARGET_ID = "8d4fa1c3-6e5a-4c9d-9f4b-5a6c7d8e9f04";

const adminToken = signToken({
  userId: "admin-1",
  email: "admin@primakov.school",
  role: "ADMIN",
  permissions: ROLE_PERMISSIONS.ADMIN,
});

const makeRating = (id: string): Rating =>
  new Rating(id, "teacher-1", "student-1", 4, new Date("2026-10-01T10:00:00Z"), "Отзыв");

const seededRepository = () => new MockRatingRepository([makeRating("visible"), makeRating(TARGET_ID)]);

function createApp(ratingRepository = seededRepository()) {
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

describe("Ошибки модерации отзывов (BE-117)", () => {
  const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
  const DB_ERROR = "connection refused";

  const patchStatus = (app: express.Express, id: string) =>
    request(app).patch(`/api/admin/ratings/${id}/status`).set(auth).send({ status: "HIDDEN" });
  const remove = (app: express.Express, id: string) => request(app).delete(`/api/admin/ratings/${id}`).set(auth);

  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["PATCH", patchStatus],
    ["DELETE", remove],
  ])("%s: неизвестный отзыв → 404, не-UUID → 400", async (_method, call) => {
    const app = createApp();

    const unknown = await call(app, UNKNOWN_ID);
    const malformed = await call(app, "not-a-uuid");

    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("NOT_FOUND");
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe("VALIDATION_ERROR");
  });

  it.each([
    ["getById", patchStatus],
    ["update", patchStatus],
    ["delete", remove],
  ] as const)("сбой БД в %s → 500 без текста ошибки", async (method, call) => {
    const repository = seededRepository();
    jest.spyOn(repository, method).mockResolvedValue(Result.fail<never>(DB_ERROR));

    const res = await call(createApp(repository), TARGET_ID);

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain(DB_ERROR);
  });

  it("отзыв изменён между чтением и записью → 409, чужое изменение не потеряно", async () => {
    const repository = new MockRatingRepository([makeRating(TARGET_ID)]);
    const read = repository.getById.bind(repository);
    jest.spyOn(repository, "getById").mockImplementationOnce(async (id) => {
      const found = await read(id);
      await repository.save(new Rating("other", "teacher-1", "student-1", 1, new Date("2026-10-02T10:00:00Z"), "Новый текст"));
      return found;
    });

    const res = await patchStatus(createApp(repository), TARGET_ID);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect((await repository.getById(TARGET_ID)).value).toMatchObject({ comment: "Новый текст", status: "APPROVED" });
  });
});
