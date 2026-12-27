import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { TicketAutoRouter } from "../../src/domain/services/TicketAutoRouter";
import { ServiceDeskSLAWorker } from "../../src/application/request/ServiceDeskSLAWorker";
import { Request } from "../../src/domain/repositories/IRequestRepository";
import { Result } from "../../src/shared/Result";

describe("Service Desk SLA Watchdog & Auto-Routing", () => {
  let requestRepo: MockRequestRepository;
  let auditRepo: MockAuditRepository;
  let slaWorker: ServiceDeskSLAWorker;

  beforeEach(() => {
    requestRepo = new MockRequestRepository();
    auditRepo = new MockAuditRepository();
    slaWorker = new ServiceDeskSLAWorker(requestRepo, auditRepo);
  });

  afterEach(async () => {
    await slaWorker.stop();
  });

  describe("TicketAutoRouter Domain Service", () => {
    it("calculates correct SLA deadlines based on priority tier", () => {
      const now = new Date("2026-11-04T12:00:00.000Z");

      const urgentDeadline = TicketAutoRouter.calculateSlaDeadline(now, "URGENT");
      expect(urgentDeadline.getTime() - now.getTime()).toBe(2 * 60 * 60 * 1000); // 2 hours

      const highDeadline = TicketAutoRouter.calculateSlaDeadline(now, "HIGH");
      expect(highDeadline.getTime() - now.getTime()).toBe(4 * 60 * 60 * 1000); // 4 hours

      const mediumDeadline = TicketAutoRouter.calculateSlaDeadline(now, "MEDIUM");
      expect(mediumDeadline.getTime() - now.getTime()).toBe(24 * 60 * 60 * 1000); // 24 hours

      const lowDeadline = TicketAutoRouter.calculateSlaDeadline(now, "LOW");
      expect(lowDeadline.getTime() - now.getTime()).toBe(48 * 60 * 60 * 1000); // 48 hours
    });

    it("determines department routing according to request type", () => {
      const itRoute = TicketAutoRouter.determineRouting("IT");
      expect(itRoute.department).toBe("IT-служба");
      expect(itRoute.defaultAssigneeEmail).toBe("it-support@primakov.school");

      expect(TicketAutoRouter.determineRouting("OTHER").department).toBe("Администрация гимназии");
      const cleaningRoute = TicketAutoRouter.determineRouting("CLEANING");
      expect(cleaningRoute.department).toBe("Служба клининга");

      const maintenanceRoute = TicketAutoRouter.determineRouting("MAINTENANCE");
      expect(maintenanceRoute.department).toBe("Инженерная служба");
    });
  });

  describe("ServiceDeskSLAWorker Watchdog", () => {
    it("detects overdue tickets, marks slaBreached=true, and emits audit alert", async () => {
      // Create a ticket created 5 hours ago with HIGH priority (SLA is 4 hours -> already breached)
      const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000);
      const overdueTicket: Request = {
        id: "req-overdue-1",
        type: "IT",
        title: "Не работает интерактивная доска",
        description: "В кабинете 405 не реагирует сенсор",
        status: "PENDING",
        priority: "HIGH",
        creatorId: "teacher-1",
        createdAt: fiveHoursAgo,
        updatedAt: fiveHoursAgo,
        slaDeadlineAt: new Date(fiveHoursAgo.getTime() + 4 * 60 * 60 * 1000),
        slaBreached: false,
      };

      // Create a ticket created 10 minutes ago with HIGH priority (SLA is 4 hours -> NOT breached)
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
      const activeTicket: Request = {
        id: "req-active-2",
        type: "MAINTENANCE",
        title: "Заменить лампу",
        description: "Мерцает лампа в коридоре 2 этажа",
        status: "PENDING",
        priority: "HIGH",
        creatorId: "teacher-2",
        createdAt: tenMinutesAgo,
        updatedAt: tenMinutesAgo,
        slaDeadlineAt: new Date(tenMinutesAgo.getTime() + 4 * 60 * 60 * 1000),
        slaBreached: false,
      };

      await requestRepo.save(overdueTicket);
      await requestRepo.save(activeTicket);

      const result = await slaWorker.tick();

      expect(result.isSuccess).toBe(true);
      expect(result.value.newlyBreached).toBeGreaterThanOrEqual(1);

      // Verify overdue ticket is now flagged slaBreached = true
      const updatedOverdue = (await requestRepo.getById("req-overdue-1")).value;
      expect(updatedOverdue?.slaBreached).toBe(true);

      // Verify active ticket remains slaBreached = false
      const updatedActive = (await requestRepo.getById("req-active-2")).value;
      expect(updatedActive?.slaBreached).toBe(false);

      // Verify audit log entry was created for SLA breach
      const logs = (await auditRepo.getRecent()).value || [];
      const breachLog = logs.find(
        (l) => l.action === "SLA_BREACH_DETECTED" && l.entityId === "req-overdue-1"
      );
      expect(breachLog).toBeDefined();
    });

    it("records the breach as a system event without client IP, author data or the ticket title (BE-121)", async () => {
      // Arrange
      const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000);
      await requestRepo.save({
        id: "req-overdue-audit",
        type: "IT",
        title: "Не работает проектор",
        description: "Кабинет 12, Иванов Иван",
        status: "PENDING",
        priority: "HIGH",
        creatorId: "teacher-1",
        createdAt: fiveHoursAgo,
        updatedAt: fiveHoursAgo,
        slaDeadlineAt: new Date(fiveHoursAgo.getTime() + 4 * 60 * 60 * 1000),
        slaBreached: false,
      });

      // Act
      await slaWorker.tick();

      // Assert
      const logs = (await auditRepo.getRecent()).value || [];
      const breachLog = logs.find((l) => l.entityId === "req-overdue-audit");
      expect(breachLog?.ipAddress).toBeUndefined();
      expect(breachLog?.details?.source).toBe("SYSTEM");
      expect(Object.keys(breachLog?.details ?? {}).sort()).toEqual(
        ["breachedAt", "priority", "slaDeadlineAt", "source", "type"]
      );
    });

    describe("concurrent changes (BE-130)", () => {
      const createdAt = new Date("2026-01-10T10:00:00.000Z");
      const overdue: Request = {
        id: "req-race",
        type: "IT",
        title: "Не работает проектор",
        description: "Кабинет 12",
        status: "PENDING",
        priority: "HIGH",
        creatorId: "teacher-1",
        createdAt,
        updatedAt: createdAt,
        slaBreached: false,
      };
      const breachLogs = async () => (await auditRepo.getRecent({ action: "SLA_BREACH_DETECTED" })).value;

      /** В хранилище уже `stored`, а воркер успел прочитать прежнюю копию. */
      async function tickWithStaleCopy(stored: Partial<Request>) {
        await requestRepo.save({ ...overdue, ...stored });
        jest.spyOn(requestRepo, "getActive").mockResolvedValueOnce(Result.ok([{ ...overdue }]));
        const result = await slaWorker.tick();
        return { result, after: (await requestRepo.getById(overdue.id)).value! };
      }

      it("does not reopen a request closed after it was read and records no breach", async () => {
        const { result, after } = await tickWithStaleCopy({ status: "COMPLETED", completedAt: createdAt });

        expect(after).toMatchObject({ status: "COMPLETED", completedAt: createdAt, slaBreached: false });
        expect(result.value.newlyBreached).toBe(0);
        expect(await breachLogs()).toHaveLength(0);
      });

      it("writes only SLA fields: a newer status, assignee and notes stay", async () => {
        const changes = { status: "IN_PROGRESS", assigneeId: "staff-1", notes: "взял в работу" } as const;

        const { after } = await tickWithStaleCopy(changes);

        expect(after).toMatchObject({ ...changes, slaBreached: true });
        expect(after.slaDeadlineAt).toEqual(new Date("2026-01-10T14:00:00.000Z"));
        expect(await breachLogs()).toHaveLength(1);
      });

      it("logs a failed write and records no breach", async () => {
        const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
        jest.spyOn(requestRepo, "updateSla").mockResolvedValue(Result.fail("db down"));

        const { result } = await tickWithStaleCopy({});

        expect(result.value.newlyBreached).toBe(0);
        expect(await breachLogs()).toHaveLength(0);
        expect(log).toHaveBeenCalledWith(expect.stringContaining("SLA"), overdue.id, "db down");
        log.mockRestore();
      });
    });

    it("stop() waits for the breach being recorded and leaves the rest to the next start (BE-226)", async () => {
      const createdAt = new Date("2026-01-10T10:00:00.000Z");
      const overdue = (id: string): Request => ({
        id,
        type: "IT",
        title: "Не работает проектор",
        description: "Кабинет 12",
        status: "PENDING",
        priority: "HIGH",
        creatorId: "teacher-1",
        createdAt,
        updatedAt: createdAt,
        slaBreached: false,
      });
      const requests = [overdue("req-stop-1"), overdue("req-stop-2")];
      for (const item of requests) await requestRepo.save(item);
      jest.spyOn(requestRepo, "getActive").mockResolvedValue(Result.ok(requests));
      let resume: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (resume = resolve));
      const save = auditRepo.record.bind(auditRepo);
      const record = jest.spyOn(auditRepo, "record").mockImplementation(async (entry) => {
        await gate;
        return save(entry);
      });
      const tick = slaWorker.tick();
      await new Promise((resolve) => setImmediate(resolve));

      let stopped = false;
      const stopping = Promise.resolve(slaWorker.stop()).then(() => (stopped = true));
      await new Promise((resolve) => setImmediate(resolve));
      expect(stopped).toBe(false);

      resume();
      await Promise.all([stopping, tick]);

      expect(record).toHaveBeenCalledTimes(1);
      expect((await requestRepo.getById("req-stop-1")).value?.slaBreached).toBe(true);
      expect((await requestRepo.getById("req-stop-2")).value?.slaBreached).toBe(false);

      slaWorker.start();
      await slaWorker.tick();
      expect((await requestRepo.getById("req-stop-2")).value?.slaBreached).toBe(true);
    });

    describe("failed tick (BE-158)", () => {
      beforeEach(() => jest.useFakeTimers());
      afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
      });

      it("logs a tick that could not read the requests and keeps running", async () => {
        const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const getActive = jest.spyOn(requestRepo, "getActive").mockResolvedValue(Result.fail("db down"));

        slaWorker.start(1000);
        await jest.advanceTimersByTimeAsync(2000);

        expect(getActive).toHaveBeenCalledTimes(2);
        expect(log).toHaveBeenCalledTimes(2);
        expect(log).toHaveBeenCalledWith("ServiceDeskSLAWorker tick failed:", "db down");
      });

      it("logs nothing when the tick succeeds", async () => {
        const log = jest.spyOn(console, "error").mockImplementation(() => undefined);

        slaWorker.start(1000);
        await jest.advanceTimersByTimeAsync(1000);

        expect(log).not.toHaveBeenCalled();
      });
    });

    it("ignores completed or cancelled tickets even if past deadline", async () => {
      const longAgo = new Date(Date.now() - 100 * 60 * 60 * 1000);
      const completedTicket: Request = {
        id: "req-completed-old",
        type: "CLEANING",
        title: "Влажная уборка",
        description: "Уборка завершена вовремя",
        status: "COMPLETED",
        priority: "LOW",
        creatorId: "teacher-1",
        createdAt: longAgo,
        updatedAt: longAgo,
        completedAt: new Date(longAgo.getTime() + 2 * 60 * 60 * 1000),
        slaDeadlineAt: new Date(longAgo.getTime() + 48 * 60 * 60 * 1000),
        slaBreached: false,
      };

      await requestRepo.save(completedTicket);

      const result = await slaWorker.tick();
      expect(result.isSuccess).toBe(true);

      const fetched = (await requestRepo.getById("req-completed-old")).value;
      expect(fetched?.slaBreached).toBe(false);
    });
  });
});
