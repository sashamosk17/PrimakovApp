/** BE-254: списки не несут фото, его отдаёт `GET /api/users/:id/avatar`. */
import request from "supertest";
import express from "express";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { AVATAR_NOT_FOUND, GetUserAvatarUseCase } from "../../src/application/user/GetUserAvatarUseCase";
import { avatarBytes, avatarUrl } from "../helpers/avatars";

const WITH_PHOTO = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const NO_PHOTO = "4f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const UNKNOWN = "5f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";

const as = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: `${role}@primakov.school`, role, permissions: [] })}`,
});

function makeUser(id: string, name: string, photo?: string): User {
  const user = new User(id, Email.create(`${name}@primakov.school`).value!, Password.fromHash("x"), "Имя", name, "STUDENT", new Date());
  user.avatarUrl = photo;
  return user;
}

function createApp() {
  const users = new MockUserRepository([makeUser(WITH_PHOTO, "photo", avatarUrl("png")), makeUser(NO_PHOTO, "plain")]);
  const app = express();
  app.use(express.json());
  app.use("/api/users", userRoutes(users, { sessionRepository: users.sessions }));
  app.use(
    "/api/admin",
    adminRoutes({ userRepository: users, requestRepository: new MockRequestRepository(), ratingRepository: new MockRatingRepository() })
  );
  app.use(errorHandlerMiddleware);
  const getAvatar = (id: string, role: Role = "STUDENT") => request(app).get(`/api/users/${id}/avatar`).set(as(role));
  return { app, users, getAvatar };
}

describe("GET /api/users/:id/avatar (BE-254)", () => {
  it.each(["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"] as const)("%s получает картинку", async (role) => {
    const res = await createApp().getAvatar(WITH_PHOTO, role);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.body).toEqual(avatarBytes("png"));
  });

  it("кешируется только у пользователя; неизменившееся фото → 304", async () => {
    const { app, getAvatar } = createApp();
    const first = await getAvatar(WITH_PHOTO);

    expect(first.headers["cache-control"]).toBe("private, max-age=300");
    expect(first.headers.vary).toMatch(/Authorization/);
    const second = await request(app)
      .get(`/api/users/${WITH_PHOTO}/avatar`)
      .set({ ...as("STUDENT"), "If-None-Match": first.headers.etag });
    expect(second.status).toBe(304);
  });

  it("без токена → 401", async () => {
    const res = await request(createApp().app).get(`/api/users/${WITH_PHOTO}/avatar`);

    expect(res.status).toBe(401);
  });

  it("нет фото или учётки → 404 без кеширования, не UUID → 400", async () => {
    const { getAvatar } = createApp();

    for (const id of [NO_PHOTO, UNKNOWN]) {
      const res = await getAvatar(id);
      expect(res.status).toBe(404);
      expect(res.headers["cache-control"]).toBeUndefined();
    }
    expect((await getAvatar("user-1")).status).toBe(400);
  });

  it("сохранённое до проверки фото с огромными сторонами не отдаётся → 404", async () => {
    const users = new MockUserRepository([makeUser(WITH_PHOTO, "photo", avatarUrl("png", 60000, 60000))]);

    expect((await new GetUserAvatarUseCase(users).execute(WITH_PHOTO, { userId: NO_PHOTO, role: "STUDENT" })).error).toBe(AVATAR_NOT_FOUND);
  });

  it("фото заблокированного видит только администрация", async () => {
    const { users, getAvatar } = createApp();
    await users.setActive(WITH_PHOTO, false);

    expect((await getAvatar(WITH_PHOTO, "TEACHER")).status).toBe(404);
    expect((await getAvatar(WITH_PHOTO, "ADMIN")).status).toBe(200);
  });

  it("сбой хранилища → 500, а не «нет фото»", async () => {
    const { users, getAvatar } = createApp();
    jest.spyOn(users, "findById").mockResolvedValue(Result.fail("db down"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await getAvatar(WITH_PHOTO)).status).toBe(500);
    jest.restoreAllMocks();
  });
});

describe("списки пользователей без фото (BE-254)", () => {
  it.each([
    ["/api/users/directory", "STUDENT"],
    ["/api/admin/users", "ADMIN"],
  ] as const)("%s отдаёт hasAvatar вместо картинки", async (path, role) => {
    const res = await request(createApp().app).get(path).set(as(role));

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("data:image");
    const flags = Object.fromEntries(res.body.data.users.map((u: { id: string; hasAvatar: boolean }) => [u.id, u.hasAvatar]));
    expect(flags).toEqual({ [WITH_PHOTO]: true, [NO_PHOTO]: false });
  });

  it("профиль по-прежнему содержит фото: его читают установленные APK", async () => {
    const res = await request(createApp().app).get(`/api/users/${WITH_PHOTO}/profile`).set(as("STUDENT"));

    expect(res.body.data.avatarUrl).toBe(avatarUrl("png"));
  });
});
