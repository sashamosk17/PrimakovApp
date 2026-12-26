/**
 * BE-41: Content-Security-Policy через helmet для API и раздаваемой админки (admin-web/dist).
 */
import request from "supertest";
import express from "express";
import { securityHeaders } from "../../src/presentation/middleware/securityHeaders";

function createApp() {
  const app = express();
  app.use(securityHeaders());
  app.get("/api/ping", (_req, res) => {
    res.json({ ok: true });
  });
  app.get("/", (_req, res) => {
    res.type("html").send("<!doctype html><html></html>");
  });
  return app;
}

function parseCsp(header: string | undefined): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of (header ?? "").split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) directives.set(name, values);
  }
  return directives;
}

async function getCsp(path = "/"): Promise<Map<string, string[]>> {
  const res = await request(createApp()).get(path);
  expect(res.headers["content-security-policy"]).toBeDefined();
  return parseCsp(res.headers["content-security-policy"]);
}

describe("securityHeaders: Content-Security-Policy", () => {
  it("отдаёт CSP и на HTML админки, и на ответах API", async () => {
    const app = createApp();
    const html = await request(app).get("/");
    const api = await request(app).get("/api/ping");

    expect(html.headers["content-security-policy"]).toBeDefined();
    expect(api.headers["content-security-policy"]).toBe(html.headers["content-security-policy"]);
  });

  it("скрипты только со своего origin: без unsafe-inline, unsafe-eval и внешних хостов", async () => {
    const csp = await getCsp();

    expect(csp.get("script-src")).toEqual(["'self'"]);
    expect(csp.get("script-src-attr")).toEqual(["'none'"]);
    expect(csp.get("default-src")).toEqual(["'self'"]);
  });

  it("XHR и fetch — только на свой origin", async () => {
    const csp = await getCsp();

    expect(csp.get("connect-src")).toEqual(["'self'"]);
  });

  it("запрещает плагины, подмену base и встраивание чужими сайтами", async () => {
    const csp = await getCsp();

    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'self'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'self'"]);
    expect(csp.get("form-action")).toEqual(["'self'"]);
  });

  it("разрешает шрифты Google Fonts, которые подключает index.html админки", async () => {
    const csp = await getCsp();

    expect(csp.get("style-src")).toEqual(expect.arrayContaining(["'self'", "https://fonts.googleapis.com"]));
    expect(csp.get("font-src")).toEqual(expect.arrayContaining(["'self'", "https://fonts.gstatic.com"]));
  });

  it("картинки сторис по внешним https-ссылкам и data: разрешены", async () => {
    const csp = await getCsp();

    expect(csp.get("img-src")).toEqual(expect.arrayContaining(["'self'", "data:", "https:"]));
  });

  it("музыка сторис по внешним https-ссылкам разрешена, по http — нет (BE-266)", async () => {
    const csp = await getCsp();

    expect(csp.get("media-src")).toEqual(["'self'", "https:"]);
  });

  it("без upgrade-insecure-requests: прод-сервер работает и по http, ассеты не должны переписываться на https", async () => {
    const csp = await getCsp();

    expect(csp.has("upgrade-insecure-requests")).toBe(false);
  });

  it("сохраняет остальные заголовки helmet", async () => {
    const res = await request(createApp()).get("/api/ping");

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
