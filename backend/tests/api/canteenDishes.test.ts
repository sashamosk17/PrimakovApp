/** BE-290: список блюд столовой — добавить, изменить, убрать, загрузить фото. */
import fs from "fs";
import os from "os";
import path from "path";
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { mediaRoutes } from "../../src/presentation/routes/mediaRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockDishRepository } from "../../src/infrastructure/database/memory/MockDishRepository";
import { FileMediaStorage } from "../../src/infrastructure/storage/FileMediaStorage";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { jsonBodyParser } from "../../src/presentation/middleware/jsonBodyParser";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const BASE = "https://school.test:9443";
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from("RIFF\x10\x00\x00\x00WEBP", "latin1"), Buffer.alloc(32)]);
const URL_BASE = "/api/admin/canteen/dishes";
const as = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: "a@primakov.school", role, permissions: [] })}`,
});

let dir: string;
beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), "dish-photos-"))));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function createApp(photos: { publicBaseUrl?: string; quotaBytes?: number } = { publicBaseUrl: BASE }) {
  const app = express();
  const auditRepository = new MockAuditRepository();
  app.use("/media", mediaRoutes({ stories: dir, dishes: dir }));
  app.use(jsonBodyParser());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      auditRepository,
      dishRepository: new MockDishRepository(),
      dishPhotos: { storage: new FileMediaStorage(dir), ...photos },
    })
  );
  app.use(errorHandlerMiddleware);
  return { app, auditRepository };
}

const add = (app: express.Express, body: object, role: Role = "STAFF") =>
  request(app).post(URL_BASE).set(as(role)).send(body);
const list = async (app: express.Express) => (await request(app).get(URL_BASE).set(as("STAFF"))).body.data;

describe("Блюда столовой (BE-290)", () => {
  it("новое блюдо сразу видно в списке, пустой перевод хранится как null", async () => {
    const { app } = createApp();

    const res = await add(app, { name: "  Борщ ", nameEn: " ", category: "Супы", calories: 220, allergens: ["молоко"] });

    expect(res.status).toBe(201);
    expect(await list(app)).toEqual([
      expect.objectContaining({
        id: res.body.data.id, name: "Борщ", nameEn: null, category: "Супы", calories: 220, allergens: ["молоко"], isVegan: false,
      }),
    ]);
  });

  it("второе блюдо с тем же названием — 409, и при переименовании тоже", async () => {
    const { app } = createApp();
    await add(app, { name: "Борщ" });
    const soup = await add(app, { name: "Щи" });

    expect((await add(app, { name: "борщ" })).status).toBe(409);
    const renamed = await request(app).put(`${URL_BASE}/${soup.body.data.id}`).set(as("STAFF")).send({ name: "БОРЩ" });
    expect(renamed.status).toBe(409);
  });

  it("блюдо меняется целиком и убирается; название убранного снова свободно", async () => {
    const { app } = createApp();
    const { id } = (await add(app, { name: "Борщ", price: 100 })).body.data;

    const updated = await request(app).put(`${URL_BASE}/${id}`).set(as("ADMIN")).send({ name: "Борщ", nameEn: "Borscht" });
    expect(updated.body.data).toMatchObject({ id, nameEn: "Borscht", price: null });

    expect((await request(app).delete(`${URL_BASE}/${id}`).set(as("STAFF"))).status).toBe(200);
    expect(await list(app)).toEqual([]);
    expect((await request(app).delete(`${URL_BASE}/${id}`).set(as("STAFF"))).status).toBe(404);
    expect((await request(app).put(`${URL_BASE}/${id}`).set(as("STAFF")).send({ name: "Борщ" })).status).toBe(404);
    expect((await add(app, { name: "Борщ" })).status).toBe(201);
  });

  it.each([
    [{}],
    [{ name: " " }],
    [{ name: "Борщ", imageUrl: "javascript:alert(1)" }],
    [{ name: "Борщ", imageUrl: "http://a.test/a.png" }],
    [{ name: "Борщ", calories: -1 }],
    [{ name: "Борщ", archivedAt: null }],
  ])("неверное тело %j — 400", async (body) => {
    expect((await add(createApp().app, body)).status).toBe(400);
  });

  it.each<Role>(["STUDENT", "TEACHER"])("%s не видит и не меняет список", async (role) => {
    const { app } = createApp();
    expect((await request(app).get(URL_BASE).set(as(role))).status).toBe(403);
    expect((await add(app, { name: "Борщ" }, role)).status).toBe(403);
    expect((await request(app).post(`${URL_BASE}/photo`).set(as(role)).set("Content-Type", "image/png").send(PNG)).status).toBe(403);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("без токена — 401", async () => {
    expect((await request(createApp().app).get(URL_BASE)).status).toBe(401);
  });
});

describe("Фото блюда (BE-290)", () => {
  const upload = (app: express.Express, body: Buffer) =>
    request(app).post(`${URL_BASE}/photo`).set(as("STAFF")).set("Content-Type", "application/octet-stream").send(body);

  it.each([
    ["png", PNG, "image/png"],
    ["jpg", JPG, "image/jpeg"],
    ["webp", WEBP, "image/webp"],
  ])("%s сохраняется, отдаётся без токена и подходит блюду", async (ext, body, type) => {
    const { app } = createApp();

    const res = await upload(app, body);

    expect(res.status).toBe(201);
    const { url } = res.body.data;
    expect(url).toMatch(new RegExp(`^${BASE}/media/dishes/[0-9a-f-]{36}\\.${ext}$`));
    const file = await request(app).get(new URL(url).pathname);
    expect([file.status, file.headers["content-type"]]).toEqual([200, type]);
    expect((await add(app, { name: "Борщ", imageUrl: url })).status).toBe(201);
  });

  it("SVG, HTML и пустое тело — 400, файл не сохраняется", async () => {
    const { app } = createApp();
    for (const body of ["<svg onload='alert(1)'/>", "<html></html>", ""]) {
      expect((await upload(app, Buffer.from(body))).status).toBe(400);
    }
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("больше 5 МБ — 413; нет места — 507; адрес сервера не задан — 503", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    expect((await upload(createApp().app, big)).status).toBe(413);
    expect((await upload(createApp({ publicBaseUrl: BASE, quotaBytes: 10 }).app, PNG)).status).toBe(507);
    expect((await upload(createApp({}).app, PNG)).status).toBe(503);
  });
});
