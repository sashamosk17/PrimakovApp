import express from "express";
import request from "supertest";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { jsonBodyParser } from "../../src/presentation/middleware/jsonBodyParser";
import { MAX_BODY_DEPTH, sanitizeInput } from "../../src/presentation/middleware/sanitizationMiddleware";

const app = express();
app.use(jsonBodyParser());
app.use(sanitizeInput);
app.post("/", (req, res) => {
  res.json(req.body);
});
app.use(errorHandlerMiddleware);

type Wrap = (inner: string) => string;
const asObject: Wrap = (inner) => `{"a":${inner}}`;
const asArray: Wrap = (inner) => `[${inner}]`;
const mixed: Wrap[] = [asObject, asArray];

/** JSON с `depth` вложенными контейнерами вокруг строки. */
const nested = (depth: number, wraps: Wrap[] = mixed): string =>
  Array.from({ length: depth }).reduce<string>((inner, _, i) => wraps[i % wraps.length](inner), '"x"');

const post = (body: string) => request(app).post("/").set("Content-Type", "application/json").send(body);

const tooDeep = { status: "error", error: { code: "BODY_TOO_DEEP", message: "Request body is nested too deeply" } };

describe("sanitizeInput: предел вложенности тела (BE-222)", () => {
  let errorLog: jest.SpyInstance;

  beforeEach(() => {
    errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["объекты", [asObject]],
    ["массивы", [asArray]],
    ["вперемешку", mixed],
  ])("пропускает тело глубиной ровно в предел: %s", async (_label, wraps) => {
    const body = nested(MAX_BODY_DEPTH, wraps);

    const response = await post(body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(JSON.parse(body));
  });

  it.each([
    ["объекты", [asObject]],
    ["массивы", [asArray]],
    ["вперемешку", mixed],
  ])("отклоняет 400 тело на уровень глубже предела: %s", async (_label, wraps) => {
    const response = await post(nested(MAX_BODY_DEPTH + 1, wraps));

    expect(response.status).toBe(400);
    expect(response.body).toEqual(tooDeep);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("отклоняет 400 вложенность 5000 без стека в логе", async () => {
    const response = await post(nested(5000, [asArray]));

    expect(response.status).toBe(400);
    expect(response.body).toEqual(tooDeep);
    expect(errorLog).not.toHaveBeenCalled();
  });
});
