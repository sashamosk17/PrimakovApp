import { ServiceDeskSLAWorker } from "../../src/application/request/ServiceDeskSLAWorker";
import { UpdateRequestStatusUseCase } from "../../src/application/request/UpdateRequestStatusUseCase";
import { Request, RequestPriority } from "../../src/domain/repositories/IRequestRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { Result } from "../../src/shared/Result";

const createdAt = new Date("2026-01-10T10:00:00.000Z");
const hoursAfterCreation = (hours: number) => new Date(createdAt.getTime() + hours * 60 * 60 * 1000);

describe("Request priority change moves the SLA deadline (BE-230)", () => {
  let requests: MockRequestRepository;
  let audit: MockAuditRepository;
  let useCase: UpdateRequestStatusUseCase;
  let worker: ServiceDeskSLAWorker;

  beforeEach(() => {
    jest.useFakeTimers({ now: hoursAfterCreation(3) });
    requests = new MockRequestRepository();
    audit = new MockAuditRepository();
    useCase = new UpdateRequestStatusUseCase(requests, audit);
    worker = new ServiceDeskSLAWorker(requests, audit);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function seed(overrides: Partial<Request> = {}): Promise<Request> {
    const request: Request = {
      id: "req-priority",
      type: "IT",
      title: "Не работает проектор",
      description: "Кабинет 12",
      status: "PENDING",
      priority: "MEDIUM",
      creatorId: "teacher-1",
      createdAt,
      updatedAt: createdAt,
      slaDeadlineAt: hoursAfterCreation(24),
      slaBreached: false,
      ...overrides,
    };
    await requests.save(request);
    return request;
  }

  const change = (command: { priority?: RequestPriority; status?: Request["status"]; notes?: string }) =>
    useCase.execute({ id: "req-priority", actorId: "admin-1", actorRole: "ADMIN", ...command });
  const stored = async () => (await requests.getById("req-priority")).value!;
  const breaches = async () => (await audit.getRecent({ action: "SLA_BREACH_DETECTED" })).value;

  it.each<[RequestPriority, number]>([
    ["URGENT", 2],
    ["HIGH", 4],
    ["LOW", 48],
  ])("counts the %s deadline from the creation time", async (priority, hours) => {
    await seed();

    const result = await change({ priority });

    expect(result.value.slaDeadlineAt).toEqual(hoursAfterCreation(hours));
    expect((await stored()).slaDeadlineAt).toEqual(hoursAfterCreation(hours));
  });

  it("lets the worker record a breach once the raised priority is overdue", async () => {
    await seed();
    await change({ priority: "URGENT" });

    const tick = await worker.tick();

    expect(tick.value.newlyBreached).toBe(1);
    expect((await stored()).slaBreached).toBe(true);
    expect(await breaches()).toHaveLength(1);
  });

  it("keeps an already recorded breach when the priority is lowered", async () => {
    await seed({ priority: "URGENT", slaDeadlineAt: hoursAfterCreation(2), slaBreached: true });

    await change({ priority: "LOW" });

    expect(await stored()).toMatchObject({ slaDeadlineAt: hoursAfterCreation(48), slaBreached: true });
  });

  it("does not touch the deadline when the priority stays the same", async () => {
    const custom = hoursAfterCreation(10);
    await seed({ slaDeadlineAt: custom });

    await change({ priority: "MEDIUM", notes: "взял в работу" });

    expect((await stored()).slaDeadlineAt).toEqual(custom);
  });

  it.each(["COMPLETED", "CANCELLED"] as const)("keeps the deadline of a %s request", async (status) => {
    await seed({ status });

    const result = await change({ priority: "URGENT" });

    expect(result.isSuccess).toBe(true);
    expect((await stored()).slaDeadlineAt).toEqual(hoursAfterCreation(24));
  });

  it.each(["COMPLETED", "CANCELLED"] as const)("keeps the deadline when the same change makes it %s", async (status) => {
    await seed();

    const result = await change({ priority: "URGENT", status });

    expect(result.value).toMatchObject({ status, priority: "URGENT", slaDeadlineAt: hoursAfterCreation(24) });
  });

  it("does not let a worker holding a stale copy restore the old deadline", async () => {
    const stale = await seed({ priority: "URGENT", slaDeadlineAt: hoursAfterCreation(2) });
    jest.spyOn(requests, "getActive").mockResolvedValueOnce(Result.ok([{ ...stale }]));
    await change({ priority: "LOW" });

    const tick = await worker.tick();

    expect(tick.value.newlyBreached).toBe(0);
    expect(await stored()).toMatchObject({ slaDeadlineAt: hoursAfterCreation(48), slaBreached: false });
    expect(await breaches()).toHaveLength(0);
  });
});
