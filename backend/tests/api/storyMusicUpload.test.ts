/** BE-268: музыку истории загружают файлом; сервер сам проверяет содержимое, имя и размер. */
import fs from "fs";
import os from "os";
import path from "path";
import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { mediaRoutes } from "../../src/presentation/routes/mediaRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { FileMediaStorage } from "../../src/infrastructure/storage/FileMediaStorage";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { jsonBodyParser } from "../../src/presentation/middleware/jsonBodyParser";
import { signToken } from "../../src/shared/utils/jwt";

const BASE = "https://school.test:9443";
const MP3 = Buffer.concat([Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00", "latin1"), Buffer.alloc(64)]);
const M4A = Buffer.concat([Buffer.from("\x00\x00\x00\x20ftypM4A ", "latin1"), Buffer.alloc(64)]);
const bearer = (role: "ADMIN" | "TEACHER" | "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: "actor@primakov.school", role, permissions: [] })}`,
});

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "story-music-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function createApp(options: { publicBaseUrl?: string; quotaBytes?: number } = { publicBaseUrl: BASE }) {
  const app = express();
  app.use("/media", mediaRoutes({ stories: dir, dishes: dir }));
  app.use(jsonBodyParser());
  app.use(
    "/api/stories",
    storyRoutes(new MockStoryRepository(), undefined, {
      storage: new FileMediaStorage(dir),
      publicBaseUrl: options.publicBaseUrl,
      quotaBytes: options.quotaBytes,
    })
  );
  app.use(errorHandlerMiddleware);
  const upload = (body: Buffer, role: "ADMIN" | "TEACHER" | "STUDENT" = "ADMIN", type = "audio/mpeg") =>
    request(app).post("/api/stories/music").set(bearer(role)).set("Content-Type", type).send(body);
  return { app, upload };
}

describe("POST /api/stories/music (BE-268)", () => {
  it.each([
    ["mp3", MP3, "audio/mpeg"],
    ["m4a", M4A, "audio/mp4"],
  ])("%s сохраняется под случайным именем и отдаётся по ссылке без токена", async (ext, body, type) => {
    const { app, upload } = createApp();

    const res = await upload(body, "TEACHER", type);

    expect(res.status).toBe(201);
    expect(res.body.data.url).toMatch(new RegExp(`^${BASE}/media/stories/[0-9a-f-]{36}\\.${ext}$`));
    const file = await request(app).get(new URL(res.body.data.url).pathname);
    expect([file.status, file.headers["content-type"]]).toEqual([200, type]);
    expect(file.headers["cross-origin-resource-policy"]).toBe("cross-origin");
  });

  it("ссылку на загруженный файл принимает создание истории", async () => {
    const { app, upload } = createApp();
    const { url } = (await upload(MP3)).body.data;

    const created = await request(app)
      .post("/api/stories")
      .set(bearer("ADMIN"))
      .send({ title: "T", description: "D", musicUrl: url });

    expect([created.status, created.body.data.musicUrl]).toEqual([201, url]);
  });

  it("без токена — 401, ученику — 403, файл не пишется", async () => {
    const { app, upload } = createApp();

    const anonymous = await request(app).post("/api/stories/music").set("Content-Type", "audio/mpeg").send(MP3);
    const student = await upload(MP3, "STUDENT");

    expect([anonymous.status, student.status]).toEqual([401, 403]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it.each([
    ["html под видом mp3", Buffer.from("<html><script>alert(1)</script></html>")],
    ["png", Buffer.from("\x89PNG\r\n\x1a\n0000000000", "latin1")],
    ["пустое тело", Buffer.alloc(0)],
    ["слишком короткое", Buffer.from("ID")],
  ])("%s → 400 UNSUPPORTED_AUDIO", async (_name, body) => {
    const { upload } = createApp();

    const res = await upload(body);

    expect([res.status, res.body.error.code]).toEqual([400, "UNSUPPORTED_AUDIO"]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("JSON вместо файла → 400", async () => {
    const { app } = createApp();

    const res = await request(app).post("/api/stories/music").set(bearer("ADMIN")).send({ file: "a.mp3" });

    expect([res.status, res.body.error.code]).toEqual([400, "UNSUPPORTED_AUDIO"]);
  });

  it("файл больше 10 МБ → 413", async () => {
    const { upload } = createApp();

    const res = await upload(Buffer.concat([MP3, Buffer.alloc(10 * 1024 * 1024)]));

    expect([res.status, res.body.error.code]).toEqual([413, "PAYLOAD_TOO_LARGE"]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("место для файлов кончилось → 507", async () => {
    const { upload } = createApp({ publicBaseUrl: BASE, quotaBytes: MP3.length + 10 });
    await upload(MP3);

    const res = await upload(MP3);

    expect([res.status, res.body.error.code]).toEqual([507, "STORAGE_FULL"]);
    expect(fs.readdirSync(dir)).toHaveLength(1);
  });

  it("без PUBLIC_BASE_URL → 503, ссылку из заголовка Host сервер не строит", async () => {
    const { upload } = createApp({});

    const res = await upload(MP3);

    expect([res.status, res.body.error.code]).toEqual([503, "UPLOAD_NOT_CONFIGURED"]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it.each(["/media/stories/..%2F..%2Fpackage.json", "/media/stories/secret.txt", "/media/stories/none.mp3"])(
    "%s → 404",
    async (url) => {
      fs.writeFileSync(path.join(dir, "secret.txt"), "secret");
      const { app } = createApp();

      expect((await request(app).get(url)).status).toBe(404);
    }
  );
});

describe("журнал действий (BE-268)", () => {
  it("загрузка пишется отдельным действием, без содержимого файла", async () => {
    const audit = new MockAuditRepository();
    const record = jest.spyOn(audit, "record");
    const app = express();
    app.use(jsonBodyParser());
    app.use(
      "/api/stories",
      storyRoutes(new MockStoryRepository(), audit, { storage: new FileMediaStorage(dir), publicBaseUrl: BASE })
    );

    await request(app).post("/api/stories/music").set(bearer("ADMIN")).set("Content-Type", "audio/mpeg").send(MP3);
    await new Promise((resolve) => setImmediate(resolve));

    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0][0].action).toBe("UPLOAD_STORY_MUSIC");
    expect(JSON.stringify(record.mock.calls[0][0]).length).toBeLessThan(600);
  });
});
