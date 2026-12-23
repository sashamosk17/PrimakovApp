/**
 * BE-173: несуществующий id в админке — 404, в том числе повторный DELETE и гонка с чужим удалением.
 * Сбой БД на этих маршрутах остаётся 500 — tests/api/adminStorageErrors.test.ts.
 */
import request from "supertest";
import express from "express";
import { randomUUID } from "crypto";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockSubjectRepository } from "../../src/infrastructure/database/memory/MockSubjectRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Subject } from "../../src/domain/entities/Subject";
import { signToken } from "../../src/shared/utils/jwt";

const [TEACHER, SUBJECT, MENU, ITEM] = Array.from({ length: 4 }, () => randomUUID());
const DAY = new Date("2026-11-02T00:00:00.000Z");
const auth = {
  Authorization: `Bearer ${signToken({ userId: randomUUID(), email: "admin@primakov.school", role: "ADMIN", permissions: [] })}`,
};

async function createContext() {
  const subjects = new MockSubjectRepository();
  await subjects.create(new Subject(SUBJECT, "Астрономия"));
  await subjects.assignTeacherSubject(TEACHER, SUBJECT);
  const canteen = new MockCanteenMenuRepository();
  const item = { id: ITEM, menuId: MENU, name: "Суп", isVegetarian: false, isVegan: false, displayOrder: 1, createdAt: DAY };
  await canteen.save({ id: MENU, date: DAY, mealType: "LUNCH", isActive: true, items: [item], createdAt: DAY, updatedAt: DAY });

  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      subjectRepository: subjects,
      canteenMenuRepository: canteen,
    })
  );
  app.use(errorHandlerMiddleware);
  return { app, canteen };
}

const notFound = (message: string) => ({ status: "error", error: { message } });

describe("Админка: несуществующий id → 404 (BE-173)", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["предмет", `/subjects/${randomUUID()}`, "Subject not found"],
    ["назначение: нет учителя", `/teachers/${randomUUID()}/subjects/${SUBJECT}`, "Teacher assignment not found"],
    ["назначение: нет предмета", `/teachers/${TEACHER}/subjects/${randomUUID()}`, "Teacher assignment not found"],
    ["блюдо", `/canteen/items/${randomUUID()}`, "Menu item not found"],
  ])("DELETE, неизвестный id (%s) → 404", async (_name, path, message) => {
    const { app } = await createContext();

    const res = await request(app).delete(`/api/admin${path}`).set(auth);

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFound(message));
  });

  it.each([
    [`/subjects/${SUBJECT}`, { status: "success", message: "Subject deleted successfully" }],
    [`/teachers/${TEACHER}/subjects/${SUBJECT}`, { status: "success", message: "Assignment removed successfully" }],
    [`/canteen/items/${ITEM}`, { status: "success", data: null }],
  ])("повторный DELETE %s → 404, первый — прежний успех", async (path, success) => {
    const { app } = await createContext();

    const first = await request(app).delete(`/api/admin${path}`).set(auth);
    const second = await request(app).delete(`/api/admin${path}`).set(auth);

    expect(first.status).toBe(200);
    expect(first.body).toEqual(success);
    expect(second.status).toBe(404);
  });

  it.each([
    ["блюдо", randomUUID(), MENU, "Menu item not found"],
    ["меню", ITEM, randomUUID(), "Menu not found"],
  ])("PUT блюда: неизвестное %s → 404", async (_name, itemId, menuId, message) => {
    const { app } = await createContext();

    const res = await request(app).put(`/api/admin/canteen/items/${itemId}`).set(auth).send({ menuId, name: "Борщ" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFound(message));
  });

  it("PUT блюда, удалённого между чтением и записью → 404", async () => {
    const { app, canteen } = await createContext();
    const found = await canteen.findById(MENU);
    const snapshot = { ...found, value: { ...found.value!, items: [...found.value!.items] } } as typeof found;
    jest.spyOn(canteen, "findById").mockResolvedValue(snapshot);
    await canteen.removeMenuItem(ITEM);

    const res = await request(app).put(`/api/admin/canteen/items/${ITEM}`).set(auth).send({ menuId: MENU, name: "Борщ" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFound("Menu item not found"));
  });

  it("POST блюда в неизвестное меню → 404 (BE-217)", async () => {
    const { app } = await createContext();

    const res = await request(app).post("/api/admin/canteen/items").set(auth).send({ menuId: randomUUID(), name: "Борщ" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFound("Menu not found"));
  });

  it("POST блюда в меню, удалённое между чтением и записью → 404 (BE-217)", async () => {
    const { app, canteen } = await createContext();
    jest.spyOn(canteen, "findById").mockResolvedValue(await canteen.findById(MENU));
    await canteen.deleteMenu(MENU);

    const res = await request(app).post("/api/admin/canteen/items").set(auth).send({ menuId: MENU, name: "Борщ" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFound("Menu not found"));
  });

  it("POST блюда с пустым названием остаётся 400", async () => {
    const { app } = await createContext();

    const res = await request(app).post("/api/admin/canteen/items").set(auth).send({ menuId: MENU, name: " " });

    expect(res.status).toBe(400);
  });

  it("PUT блюда с пустым названием остаётся 400", async () => {
    const { app } = await createContext();

    const res = await request(app).put(`/api/admin/canteen/items/${ITEM}`).set(auth).send({ menuId: MENU, name: " " });

    expect(res.status).toBe(400);
  });
});
