/** BE-250: сводка не выдумывает значения — нет источника или данных, значит null; настоящий ноль остаётся нулём. */
import { AdminGetDashboardStatsUseCase } from "../../src/application/admin/AdminGetDashboardStatsUseCase";
import { UserSession } from "../../src/domain/entities/UserSession";
import { Rating } from "../../src/domain/entities/Rating";
import { Request } from "../../src/domain/repositories/IRequestRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Result } from "../../src/shared/Result";
import { STORAGE_FAILURE } from "../../src/shared/storageFailure";

/** 00:30 по Москве 2 ноября: по UTC ещё 1 ноября. */
const NOW = new Date("2026-11-01T21:30:00.000Z");

const session = (id: string, userId: string, lastActive: string) =>
  new UserSession(id, userId, "Phone", "Android", new Date("2026-10-20T10:00:00Z"), new Date(lastActive), new Date("2026-11-19T10:00:00Z"));

interface Options {
  requests?: Partial<Request>[];
  ratings?: Rating[];
  sessions?: UserSession[] | null;
  roster?: Array<"PRESENT" | "ABSENT">;
}

async function dashboard({ requests = [], ratings = [], sessions = [], roster }: Options = {}) {
  const requestRepo = new MockRequestRepository();
  jest.spyOn(requestRepo, "getAll").mockResolvedValue(Result.ok(requests as Request[]));
  const boarding = new MockBoardingRepository();
  jest.spyOn(boarding, "getBoardingRoster").mockResolvedValue(
    (roster ?? []).map((status, i) => ({ studentId: `s${i}`, studentName: "", groupName: "", status, hasActiveLeave: false }))
  );
  const sessionRepo = new MockSessionRepository();
  for (const s of sessions ?? []) await sessionRepo.create(s);
  const result = await new AdminGetDashboardStatsUseCase(
    new MockUserRepository(),
    requestRepo,
    new MockRatingRepository(ratings),
    undefined,
    boarding,
    undefined,
    sessions === null ? undefined : sessionRepo,
    () => NOW
  ).execute();
  return result.value;
}

const NEVER_MEASURED = [
  "attendanceRate", "meshSyncStatus", "meshLastSyncTime", "apiLatencyMs", "systemUptime", "canteenOrdersToday", "scheduleCoverageRate",
] as const;

describe("GET /admin/dashboard: значения (BE-250)", () => {
  it("показатели без источника — null и помечены недоступными", async () => {
    const { metrics, weeklyActivity, sources } = await dashboard();

    for (const key of NEVER_MEASURED) {
      expect(metrics[key]).toBeNull();
      expect(sources[key]).toEqual({ available: false, source: null, period: null });
    }
    expect(weeklyActivity).toBeNull();
    expect(sources.weeklyActivity.available).toBe(false);
  });

  it("нет заявок, одобренных отзывов и воспитанников — доли и CSI null, счётчики 0", async () => {
    const { metrics, sources } = await dashboard();

    expect(metrics).toMatchObject({ csiIndex: null, slaComplianceRate: null, boardingPresentRate: null });
    expect(metrics).toMatchObject({ activeRequests: 0, urgentRequestsCount: 0, dauCount: 0, dauPercentage: 0 });
    expect(sources.csiIndex.available).toBe(false);
    expect(sources.csiIndex.source).not.toBeNull();
    expect(sources.dauCount.available).toBe(true);
  });

  it("фактический ноль не превращается в null", async () => {
    const { metrics, sources } = await dashboard({
      requests: [{ status: "COMPLETED", slaBreached: true }],
      roster: ["ABSENT", "ABSENT"],
    });

    expect(metrics).toMatchObject({ slaComplianceRate: 0, boardingPresentRate: 0 });
    expect(sources.slaComplianceRate.available).toBe(true);
    expect(sources.boardingPresentRate.available).toBe(true);
  });

  it("DAU — разные пользователи с активностью с полуночи по Москве, доля — от всех действующих учёток", async () => {
    const { metrics } = await dashboard({
      sessions: [
        session("a", "user-1", "2026-11-01T21:10:00Z"),
        session("b", "user-1", "2026-11-01T21:20:00Z"),
        session("c", "teacher-1", "2026-11-01T21:00:00Z"),
        session("d", "user-2", "2026-11-01T20:59:59Z"),
      ],
    });

    // В MockUserRepository шесть действующих учёток
    expect(metrics).toMatchObject({ dauCount: 2, dauPercentage: 33.3 });
  });

  it("без хранилища сессий DAU недоступен", async () => {
    const { metrics, sources } = await dashboard({ sessions: null });

    expect(metrics).toMatchObject({ dauCount: null, dauPercentage: null });
    expect(sources.dauCount.available).toBe(false);
  });

  it("сбой чтения сессий — отказ сводки, а не «нет данных»", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const sessions = new MockSessionRepository();
    jest.spyOn(sessions, "countActiveUsersSince").mockResolvedValue(Result.fail("db down"));
    const users = new MockUserRepository();
    const useCase = new AdminGetDashboardStatsUseCase(
      users, new MockRequestRepository(), new MockRatingRepository(), undefined, undefined, undefined, sessions
    );

    expect((await useCase.execute()).error).toBe(STORAGE_FAILURE);
    jest.restoreAllMocks();
  });

  it("источник и период есть у каждого значения", async () => {
    const { metrics, sources } = await dashboard();

    expect(Object.keys(sources).sort()).toEqual([...Object.keys(metrics), "weeklyActivity"].sort());
    for (const [key, value] of Object.entries(metrics)) {
      expect(sources[key as keyof typeof sources].available).toBe(value !== null);
    }
  });
});
