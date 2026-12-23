/**
 * BE-77: `validate()` передаёт контроллеру результат разбора Zod, а не сырое тело.
 * BE-147: контактные поля в схеме изменения пользователя — иначе схема их срежет.
 */
import request from "supertest";
import express, { Request, Response } from "express";
import { z } from "zod";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { validate, validateParams } from "../../src/presentation/middleware/validationMiddleware";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { signToken } from "../../src/shared/utils/jwt";

const USER_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";

const auth = (role: "STUDENT" | "ADMIN") => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: "actor@primakov.school", role, permissions: [] })}`,
});

async function createApp() {
  const userRepo = new MockUserRepository();
  const requestRepo = new MockRequestRepository();
  await userRepo.save(
    new User(USER_ID, Email.create("target@primakov.school").value!, Password.fromHash("x"), "Имя", "Фамилия", "STUDENT", new Date())
  );
  const app = express();
  app.use(express.json());
  app.use("/api/requests", requestRoutes(requestRepo));
  app.use("/api/admin", adminRoutes({ userRepository: userRepo, requestRepository: requestRepo, ratingRepository: new MockRatingRepository() }));
  app.use(errorHandlerMiddleware);
  return { app, userRepo, requestRepo };
}

describe("validate(): контроллер получает разобранное тело (BE-77)", () => {
  it("заголовок заявки с пробелами по краям сохраняется обрезанным", async () => {
    const { app, requestRepo } = await createApp();

    const res = await request(app)
      .post("/api/requests")
      .set(auth("STUDENT"))
      .send({ type: "IT", title: "  Сломан монитор  " });

    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe("Сломан монитор");
    expect((await requestRepo.getById(res.body.data.id)).value?.title).toBe("Сломан монитор");
  });

  it("преобразования применяются, поля вне схемы отбрасываются, params не меняются", async () => {
    const app = express();
    app.use(express.json());
    app.post(
      "/:id/:other",
      validateParams(z.object({ id: z.string() })),
      validate(z.object({ name: z.string().trim(), limit: z.number().default(10) })),
      (req: Request, res: Response) => res.json({ body: req.body, params: req.params })
    );

    const res = await request(app).post("/1/2").send({ name: " a ", role: "ADMIN" });

    expect(res.body).toEqual({ body: { name: "a", limit: 10 }, params: { id: "1", other: "2" } });
  });
});

describe("PATCH /api/admin/users/:id — контактные поля (BE-147)", () => {
  const patchUser = async (body: object) => {
    const { app, userRepo } = await createApp();
    const res = await request(app).patch(`/api/admin/users/${USER_ID}`).set(auth("ADMIN")).send(body);
    return { res, user: (await userRepo.findById(USER_ID)).value! };
  };

  it("дата рождения, телефон и telegram сохраняются", async () => {
    const contacts = { birthDate: "2010-04-12", phone: "+7 (999) 101-20-01", telegram: "@target" };
    const { res, user } = await patchUser(contacts);

    expect(res.status).toBe(200);
    expect(user).toMatchObject(contacts);
  });

  it("null очищает поля, как отправляет admin-web", async () => {
    const { app, userRepo } = await createApp();
    const patch = (body: object) => request(app).patch(`/api/admin/users/${USER_ID}`).set(auth("ADMIN")).send(body);
    await patch({ birthDate: "2010-04-12", phone: "123", telegram: "@target" });

    const res = await patch({ birthDate: null, phone: null, telegram: null });

    expect(res.status).toBe(200);
    const user = (await userRepo.findById(USER_ID)).value!;
    expect([user.birthDate, user.phone, user.telegram]).toEqual([undefined, undefined, undefined]);
  });

  it.each([
    ["birthDate", "abc"],
    ["birthDate", "2010-02-30"],
    ["birthDate", "0000-01-01"],
    ["phone", 79991012001],
    ["phone", { a: 1 }],
    ["phone", "1".repeat(51)],
    ["telegram", "a".repeat(101)],
  ])("400 VALIDATION_ERROR: %s = %p, профиль не меняется", async (field, value) => {
    const { res, user } = await patchUser({ firstName: "Новое", [field]: value });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].field).toBe(field);
    expect(user.firstName).toBe("Имя");
  });
});
