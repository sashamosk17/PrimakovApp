/** BE-159: схема тела сторис — границы полей, только https в ссылках, лишние поля отклоняются. */
import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const LINK = "https://primakov.school/ball";
const VALID = { title: "Бал", description: "Начало в 18:00" };
const auth = {
  Authorization: `Bearer ${signToken({ userId: "admin-1", email: "a@primakov.school", role: "ADMIN", permissions: [] })}`,
};

function createApp() {
  const repo = new MockStoryRepository();
  const save = jest.spyOn(repo, "save");
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(repo));
  app.use(errorHandlerMiddleware);
  const create = (body: object) => request(app).post("/api/stories").set(auth).send(body);
  const update = (body: object) => request(app).put("/api/stories/5a000000-0000-4000-8000-000000000001").set(auth).send(body);
  return { save, create, update };
}

const BAD_LINKS = [
  "http://primakov.school",
  "javascript:alert(1)",
  "intent://scan/#Intent;scheme=zxing;end",
  "tel:+79991112233",
  "primakov.school",
  `https://primakov.school/${"a".repeat(2048)}`,
];

const INVALID: [string, string, unknown][] = [
  ["title — число", "title", 42],
  ["title из пробелов", "title", "   "],
  ["title длиннее 255", "title", "a".repeat(256)],
  ["title — null", "title", null],
  ["description — объект", "description", {}],
  ["description пустой", "description", ""],
  ["description длиннее 5000", "description", "a".repeat(5001)],
  ["linkText длиннее 255", "linkText", "a".repeat(256)],
  ["expiresInDays 0", "expiresInDays", 0],
  ["expiresInDays 31", "expiresInDays", 31],
  ["expiresInDays 1e12", "expiresInDays", 1e12],
  ["expiresInDays дробный", "expiresInDays", 1.5],
  ["expiresInDays строкой", "expiresInDays", "7"],
  ...["linkUrl", "videoUrl"].flatMap((field) =>
    BAD_LINKS.map((value): [string, string, unknown] => [`${field} ${value.slice(0, 24)}`, field, value])
  ),
];

describe("тело сторис (BE-159)", () => {
  it.each(INVALID)("%s → 400 при создании и изменении", async (_name, field, value) => {
    const { save, create, update } = createApp();

    for (const res of [await create({ ...VALID, [field]: value }), await update({ [field]: value })]) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details[0].field).toBe(field);
    }
    expect(save).not.toHaveBeenCalled();
  });

  it.each(["author", "viewedBy", "createdAt", "id"])("лишнее поле %s → 400", async (field) => {
    const { save, create, update } = createApp();

    expect((await create({ ...VALID, [field]: "x" })).status).toBe(400);
    expect((await update({ [field]: "x" })).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it.each(["title", "description"] as const)("создание без %s → 400 VALIDATION_ERROR", async (field) => {
    const { create } = createApp();

    const res = await create({ ...VALID, [field]: undefined });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("границы принимаются, title и description обрезаются по краям", async () => {
    const { create } = createApp();

    const res = await create({
      title: ` ${"a".repeat(255)} `,
      description: ` ${"b".repeat(5000)} `,
      linkText: "c".repeat(255),
      linkUrl: LINK,
      videoUrl: LINK,
      expiresInDays: 30,
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      title: "a".repeat(255),
      description: "b".repeat(5000),
      linkUrl: LINK,
      videoUrl: LINK,
    });
    const days = (Date.parse(res.body.data.expiresAt) - Date.parse(res.body.data.createdAt)) / 86_400_000;
    expect(days).toBe(30);
    expect((await create({ ...VALID, expiresInDays: 1 })).status).toBe(201);
  });

  it("пустая строка и null убирают ссылки и текст кнопки", async () => {
    const { update } = createApp();

    for (const empty of ["", null]) {
      await update({ linkUrl: LINK, videoUrl: LINK, linkText: "Подробнее" });
      const res = await update({ linkUrl: empty, videoUrl: empty, linkText: empty });

      expect(res.status).toBe(200);
      for (const field of ["linkUrl", "videoUrl", "linkText"]) expect(res.body.data[field]).toBeUndefined();
    }
  });
});
