import { BoardingCurfewWorker } from "../../src/application/boarding/BoardingCurfewWorker";
import { GetBoardingRosterUseCase } from "../../src/application/boarding/GetBoardingRosterUseCase";
import { GetStudentBoardingStatusUseCase } from "../../src/application/boarding/GetStudentBoardingStatusUseCase";
import { BoardingCheckIn } from "../../src/domain/entities/BoardingCheckIn";
import { LeaveStatus, WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";

// BE-82: отъезд действует только между выездом и возвращением.

const leave = (departure: string, returns: string, status: LeaveStatus = "APPROVED", id = "leave-1") =>
  new WeekendLeaveRequest(id, "s1", departure, returns, "PARENTS", status, true, new Date("2026-10-01T10:00:00Z"));

describe("WeekendLeaveRequest.isActiveAt", () => {
  it.each([
    ["до выезда", "2026-10-02T15:59:59.999Z", false],
    ["в момент выезда", "2026-10-02T16:00:00Z", true],
    ["во время выезда", "2026-10-03T12:00:00Z", true],
    ["за миг до возвращения", "2026-10-04T18:59:59.999Z", true],
    ["в момент возвращения", "2026-10-04T19:00:00Z", false],
    ["после возвращения", "2026-10-10T12:00:00Z", false],
  ])("%s", (_name, now, expected) => {
    expect(leave("2026-10-02T16:00:00Z", "2026-10-04T19:00:00Z").isActiveAt(new Date(now))).toBe(expected);
  });

  it.each<LeaveStatus>(["PENDING", "REJECTED"])("заявка %s не действует и в даты выезда", (status) => {
    const request = leave("2026-10-02T16:00:00Z", "2026-10-04T19:00:00Z", status);

    expect(request.isActiveAt(new Date("2026-10-03T12:00:00Z"))).toBe(false);
  });

  // 17:00 МСК = 14:00 UTC, 20:00 МСК = 17:00 UTC
  it.each([
    ["мобильный клиент, микросекунды", "2026-10-02T17:00:00.000000", "2026-10-04T20:00:00.000000"],
    ["без секунд", "2026-10-02T17:00", "2026-10-04T20:00"],
    ["формат демо-сида", "2026-10-02 17:00", "2026-10-04 20:00"],
    ["явное смещение", "2026-10-02T17:00:00+03:00", "2026-10-04T20:00:00+03:00"],
  ])("время без зоны — московское: %s", (_name, departure, returns) => {
    const request = leave(departure, returns);

    expect(request.isActiveAt(new Date("2026-10-02T13:59:59Z"))).toBe(false);
    expect(request.isActiveAt(new Date("2026-10-02T14:00:00Z"))).toBe(true);
    expect(request.isActiveAt(new Date("2026-10-04T16:59:59Z"))).toBe(true);
    expect(request.isActiveAt(new Date("2026-10-04T17:00:00Z"))).toBe(false);
  });

  it("даты без времени — с начала дня выезда до конца дня возвращения по Москве", () => {
    const request = leave("2026-10-02", "2026-10-04");

    expect(request.isActiveAt(new Date("2026-10-01T20:59:59Z"))).toBe(false);
    expect(request.isActiveAt(new Date("2026-10-01T21:00:00Z"))).toBe(true);
    expect(request.isActiveAt(new Date("2026-10-04T20:59:59Z"))).toBe(true);
    expect(request.isActiveAt(new Date("2026-10-04T21:00:00Z"))).toBe(false);
  });

  it("неразбираемая дата — отъезд не действует", () => {
    const now = new Date("2026-10-03T12:00:00Z");

    expect(leave("в пятницу", "2026-10-04").isActiveAt(now)).toBe(false);
    expect(leave("2026-10-02", "").isActiveAt(now)).toBe(false);
  });
});

describe("активный отъезд в реестре, статусе ученика и у воркера", () => {
  let repo: MockBoardingRepository;

  beforeEach(async () => {
    repo = new MockBoardingRepository();
    await repo.checkIn(new BoardingCheckIn("c1", "s1", new Date("2026-10-01T18:00:00Z"), "PRESENT"));
    await repo.createLeaveRequest(leave("2026-10-02T16:00:00Z", "2026-10-04T17:00:00Z"));
  });

  it.each([
    ["во время выезда", "2026-10-03T20:00:00Z", true],
    ["вечером после возвращения", "2026-10-04T20:00:00Z", false],
  ])("%s", async (_name, iso, onLeave) => {
    const now = () => new Date(iso);

    const roster = await new GetBoardingRosterUseCase(repo, now).execute();
    const status = await new GetStudentBoardingStatusUseCase(repo, now).execute({ studentId: "s1" });
    const report = await new BoardingCurfewWorker(repo, undefined, { now }).tick();

    expect(roster.value.map((r) => r.hasActiveLeave)).toEqual([onLeave]);
    expect(status.value.activeLeave?.id).toBe(onLeave ? "leave-1" : undefined);
    expect(report.value.onLeaveCount).toBe(onLeave ? 1 : 0);
    expect(report.value.unaccountedAbsences.map((s) => s.studentId)).toEqual(onLeave ? [] : ["s1"]);
  });
});
