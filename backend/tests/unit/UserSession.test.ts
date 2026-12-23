import { SESSION_TOUCH_INTERVAL_MS, UserSession } from "../../src/domain/entities/UserSession";
import { describeDevice } from "../../src/domain/services/describeDevice";
import { PurgeInactiveSessionsUseCase } from "../../src/application/user/PurgeInactiveSessionsUseCase";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { Result } from "../../src/shared/Result";

const NOW = new Date("2026-12-22T09:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const after = (ms: number) => new Date(NOW.getTime() + ms);

describe("describeDevice (BE-164)", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0", "Edge, Windows", "Windows"],
    ["Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/128.0 YaBrowser/24.10 Safari/537.36", "Яндекс Браузер, Windows", "Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", "Safari, macOS", "macOS"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0 Safari/604.1", "Chrome, iOS", "iOS"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36", "Chrome, Android", "Android"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0", "Firefox, Linux", "Linux"],
    ["Dart/3.5 (dart:io)", "Мобильное приложение", "unknown"],
    ["curl/8.0", "Неизвестное устройство", "unknown"],
    [undefined, "Неизвестное устройство", "unknown"],
  ])("%s → %s", (userAgent, device, platform) => {
    expect(describeDevice(userAgent)).toEqual({ device, platform });
  });

  it("текст заголовка в результат не попадает, разбирается только его начало", () => {
    const hostile = `<script>alert(1)</script>${"a".repeat(100_000)} Chrome/1 Windows`;
    expect(describeDevice(hostile)).toEqual({ device: "Неизвестное устройство", platform: "unknown" });
  });
});

describe("UserSession (BE-164)", () => {
  it("новая сессия активна семь дней", () => {
    const session = UserSession.start("user-1", undefined, NOW);

    expect(session.isActive(after(7 * DAY - 1))).toBe(true);
    expect(session.isActive(after(7 * DAY))).toBe(false);
  });

  it("отозванная не активна", () => {
    const session = new UserSession("s", "user-1", "d", "p", NOW, NOW, after(DAY), NOW);
    expect(session.isActive(NOW)).toBe(false);
  });

  it("активность пора записать только через SESSION_TOUCH_INTERVAL_MS", () => {
    const session = UserSession.start("user-1", undefined, NOW);
    expect(session.needsTouch(after(SESSION_TOUCH_INTERVAL_MS - 1))).toBe(false);
    expect(session.needsTouch(after(SESSION_TOUCH_INTERVAL_MS))).toBe(true);
  });
});

describe("PurgeInactiveSessionsUseCase (BE-164)", () => {
  it("удаляет истёкшие и отозванные, активные оставляет", async () => {
    const repo = new MockSessionRepository();
    await repo.create(new UserSession("expired", "user-1", "d", "p", NOW, NOW, NOW));
    await repo.create(new UserSession("revoked", "user-1", "d", "p", NOW, NOW, after(DAY), NOW));
    await repo.create(new UserSession("active", "user-1", "d", "p", NOW, NOW, after(DAY)));

    const result = await new PurgeInactiveSessionsUseCase(repo, () => NOW).execute();

    expect(result.value).toBe(2);
    expect((await repo.findActiveByUserId("user-1", NOW)).value.map((s) => s.id)).toEqual(["active"]);
  });

  it("возвращает ошибку репозитория", async () => {
    const repo = new MockSessionRepository();
    jest.spyOn(repo, "deleteInactive").mockResolvedValue(Result.fail("db down"));

    expect((await new PurgeInactiveSessionsUseCase(repo, () => NOW).execute()).error).toBe("db down");
  });
});
