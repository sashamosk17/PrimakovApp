import express, { Request, Response } from "express";
import request from "supertest";
import { z } from "zod";
import { sanitizeInput } from "../../src/presentation/middleware/sanitizationMiddleware";

// Литерал { __proto__: ... } не создаёт собственный ключ, поэтому тело берём из JSON.parse, как express.json().
const sanitizeJson = (json: string): unknown => {
  const req = { body: JSON.parse(json) as unknown } as Request;
  const next = jest.fn();

  sanitizeInput(req, {} as Response, next);

  expect(next).toHaveBeenCalledWith();
  return req.body;
};

describe("sanitizeInput: ключ __proto__ (BE-193)", () => {
  it("не переносит __proto__ верхнего уровня и не меняет прототип", () => {
    const body = sanitizeJson('{"name":" Анна ","__proto__":{"role":"ADMIN"}}') as Record<string, unknown>;

    expect(Object.getPrototypeOf(body)).toBe(Object.prototype);
    expect(body.role).toBeUndefined();
    expect(Object.keys(body)).toEqual(["name"]);
    expect(body.name).toBe("Анна");
  });

  it("не переносит __proto__ во вложенном объекте", () => {
    const body = sanitizeJson('{"user":{"id":1,"__proto__":{"role":"ADMIN"}}}') as { user: Record<string, unknown> };

    expect(Object.getPrototypeOf(body.user)).toBe(Object.prototype);
    expect(body.user.role).toBeUndefined();
    expect(Object.keys(body.user)).toEqual(["id"]);
  });

  it("не переносит __proto__ в элементах массива", () => {
    const body = sanitizeJson('[{"id":1,"__proto__":{"role":"ADMIN"}}]') as Record<string, unknown>[];

    expect(Object.getPrototypeOf(body[0])).toBe(Object.prototype);
    expect(body[0].role).toBeUndefined();
    expect(Object.keys(body[0])).toEqual(["id"]);
  });

  it("поля из __proto__ не доходят до обработчика через схему .strict()", async () => {
    const schema = z.object({ name: z.string(), role: z.string().optional() }).strict();
    const app = express();
    app.use(express.json());
    app.use(sanitizeInput);
    app.post("/", (req, res) => {
      res.json(schema.parse(req.body));
    });

    const response = await request(app)
      .post("/")
      .set("Content-Type", "application/json")
      .send('{"name":"Анна","__proto__":{"role":"ADMIN"}}');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ name: "Анна" });
  });
});
