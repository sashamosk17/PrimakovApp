/**
 * BE-143: сбой хранилища в объявлениях, столовой, аудиториях, сторис и отзывах — 500 INTERNAL_ERROR
 * без текста; исключение уходит в errorHandlerMiddleware, а не в необработанный промис.
 */
import request from "supertest";
import express from "express";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { announcementRoutes } from "../../src/presentation/routes/announcementRoutes";
import { canteenRoutes } from "../../src/presentation/routes/canteenRoutes";
import { ratingRoutes } from "../../src/presentation/routes/ratingRoutes";
import { roomRoutes } from "../../src/presentation/routes/roomRoutes";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRoomRepository } from "../../src/infrastructure/database/memory/MockRoomRepository";
import { MockStoryRepository } from "../../src/infrastructure/database/mock/MockStoryRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";

const INTERNAL_ERROR = { status: "error", error: { code: "INTERNAL_ERROR", message: "Internal server error" } };
const DB_ERROR = 'invalid input syntax for type uuid: "secret"';

const auth = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: "user-1", email: "user@primakov.school", role, permissions: [] })}`,
});
const STORY = { title: "Заголовок", description: "Текст" };

async function createContext() {
  const announcements = new MockAnnouncementRepository();
  const canteen = new MockCanteenMenuRepository();
  const ratings = new MockRatingRepository();
  const rooms = new MockRoomRepository();
  const stories = new MockStoryRepository();
  await stories.save({
    id: "5a000000-0000-4000-8000-00000000000f", title: "Т", description: "О", author: "user-1", viewedBy: [], likedBy: [],
    createdAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000),
  });
  const app = express();
  app.use(express.json());
  app.use("/api/announcements", announcementRoutes(announcements, new MockUserRepository()));
  app.use("/api/canteen", canteenRoutes(canteen));
  app.use("/api/ratings", ratingRoutes(ratings, new MockUserRepository()));
  app.use("/api/rooms", roomRoutes(rooms));
  app.use("/api/stories", storyRoutes(stories));
  app.use(errorHandlerMiddleware);
  return { app, announcements, canteen, ratings, rooms, stories };
}
type Context = Awaited<ReturnType<typeof createContext>>;
type Case = ["get" | "post" | "put" | "delete", string, string, Role, object | undefined, (c: Context) => jest.SpyInstance];

describe("Сбой хранилища: контент кампуса (BE-143)", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  const cases: Case[] = [
    ["get", "/announcements", "getAll", "STUDENT", undefined, (c) => jest.spyOn(c.announcements, "getAll")],
    ["get", "/announcements/category/EVENT", "getByCategory", "STUDENT", undefined, (c) => jest.spyOn(c.announcements, "getByCategory")],
    ["get", "/canteen/menu/today", "getTodaysMenu", "STUDENT", undefined, (c) => jest.spyOn(c.canteen, "getTodaysMenu")],
    ["get", "/canteen/menu/2026-12-22", "getByDate", "STUDENT", undefined, (c) => jest.spyOn(c.canteen, "getByDate")],
    ["get", "/canteen/menu/2026-12-22/lunch", "getByDateAndMealType", "STUDENT", undefined, (c) => jest.spyOn(c.canteen, "getByDateAndMealType")],
    ["get", "/rooms", "getAll", "STUDENT", undefined, (c) => jest.spyOn(c.rooms, "getAll")],
    ["get", "/rooms/101", "getByNumber", "STUDENT", undefined, (c) => jest.spyOn(c.rooms, "getByNumber")],
    ["get", "/rooms/building/Main", "getByBuilding", "STUDENT", undefined, (c) => jest.spyOn(c.rooms, "getByBuilding")],
    ["get", "/rooms/building/Main/floor/1", "getByFloor", "STUDENT", undefined, (c) => jest.spyOn(c.rooms, "getByFloor")],
    ["get", "/ratings?teacherId=teacher-1", "getByTeacher", "ADMIN", undefined, (c) => jest.spyOn(c.ratings, "getByTeacher")],
    ["get", "/stories", "getAll", "STUDENT", undefined, (c) => jest.spyOn(c.stories, "getAll")],
    ["post", "/stories/5a000000-0000-4000-8000-00000000000f/view", "getById", "STUDENT", undefined, (c) => jest.spyOn(c.stories, "getById")],
    ["post", "/stories/5a000000-0000-4000-8000-00000000000f/view", "markAsViewed", "STUDENT", undefined, (c) => jest.spyOn(c.stories, "markAsViewed")],
    ["put", "/stories/5a000000-0000-4000-8000-00000000000f/like", "setLike", "STUDENT", undefined, (c) => jest.spyOn(c.stories, "setLike")],
    ["delete", "/stories/5a000000-0000-4000-8000-00000000000f/like", "getById", "STUDENT", undefined, (c) => jest.spyOn(c.stories, "getById")],
    ["get", "/stories/5a000000-0000-4000-8000-00000000000f/likes", "getLikes", "ADMIN", undefined, (c) => jest.spyOn(c.stories, "getLikes")],
    ["post", "/stories", "save", "ADMIN", STORY, (c) => jest.spyOn(c.stories, "save")],
    ["put", "/stories/5a000000-0000-4000-8000-00000000000f", "getById", "ADMIN", STORY, (c) => jest.spyOn(c.stories, "getById")],
    ["put", "/stories/5a000000-0000-4000-8000-00000000000f", "save", "ADMIN", STORY, (c) => jest.spyOn(c.stories, "save")],
    ["delete", "/stories/5a000000-0000-4000-8000-00000000000f", "getById", "ADMIN", undefined, (c) => jest.spyOn(c.stories, "getById")],
    ["delete", "/stories/5a000000-0000-4000-8000-00000000000f", "delete", "ADMIN", undefined, (c) => jest.spyOn(c.stories, "delete")],
  ];

  describe.each(["исключение", "Result.fail"] as const)("%s репозитория → 500 без текста", (kind) => {
    it.each(cases)("%s %s: %s", async (method, path, _name, role, body, spyOn) => {
      const context = await createContext();
      const spy = spyOn(context);
      if (kind === "исключение") spy.mockRejectedValue(new Error(DB_ERROR));
      else spy.mockResolvedValue(Result.fail(DB_ERROR));

      const res = await request(context.app)[method](`/api${path}`).set(auth(role)).send(body);

      expect(spy).toHaveBeenCalled();
      expect(res.status).toBe(500);
      expect(res.body).toEqual(INTERNAL_ERROR);
    });
  });

  it("этаж вне INTEGER → 400, до хранилища не доходит", async () => {
    const context = await createContext();
    const spy = jest.spyOn(context.rooms, "getByFloor");

    const res = await request(context.app).get("/api/rooms/building/Main/floor/99999999999").set(auth("STUDENT"));

    expect(res.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
});
