/** BE-176: источники списка уведомлений — дедлайны, замена учителя, решение по заявке на выезд. */
import { SubstituteTeacherUseCase } from "../../src/application/admin/SubstituteTeacherUseCase";
import { LeaveRequestExpiryWorker } from "../../src/application/boarding/LeaveRequestExpiryWorker";
import { UpdateLeaveRequestStatusUseCase } from "../../src/application/boarding/UpdateLeaveRequestStatusUseCase";
import { ProcessDeadlineNotificationsUseCase } from "../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { CreateNotificationsUseCase } from "../../src/application/notification/CreateNotificationsUseCase";
import { NotifyLeaveDecisionUseCase } from "../../src/application/notification/NotifyLeaveDecisionUseCase";
import { NotifySubstitutionUseCase } from "../../src/application/notification/NotifySubstitutionUseCase";
import { Deadline } from "../../src/domain/entities/Deadline";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { User } from "../../src/domain/entities/User";
import { WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { DeadlineStatus } from "../../src/domain/value-objects/DeadlineStatus";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockDeadlineNotificationLogRepository } from "../../src/infrastructure/database/memory/MockDeadlineNotificationLogRepository";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserNotificationRepository } from "../../src/infrastructure/database/memory/MockUserNotificationRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockPushNotificationService } from "../../src/infrastructure/external-services/MockPushNotificationService";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";

const NOW = new Date("2026-10-01T10:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;

let list: MockUserNotificationRepository;
let prefs: MockNotificationPreferencesRepository;
let create: CreateNotificationsUseCase;
let errorSpy: jest.SpyInstance;

const listOf = async (userId: string) => (await list.getPage(userId, { limit: 100, offset: 0 })).value.notifications;
const failList = () => jest.spyOn(list, "saveMany").mockResolvedValueOnce(Result.fail("db down"));

beforeEach(() => {
  list = new MockUserNotificationRepository();
  prefs = new MockNotificationPreferencesRepository();
  create = new CreateNotificationsUseCase(list, prefs);
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("Напоминания о дедлайнах", () => {
  let deadlines: MockDeadlineRepository;
  let log: MockDeadlineNotificationLogRepository;
  let push: MockPushNotificationService;
  let process: ProcessDeadlineNotificationsUseCase;

  const add = async (id: string, userId: string, hours = 2) => {
    const due = new Date(NOW.getTime() + hours * HOUR_MS);
    await deadlines.save(new Deadline(id, "Эссе", "секретное описание", due, userId, DeadlineStatus.PENDING, NOW, NOW, undefined, "Литература"));
  };
  const run = async (referenceTime = NOW) => (await process.execute({ referenceTime })).value;

  beforeEach(() => {
    deadlines = new MockDeadlineRepository();
    Reflect.set(deadlines, "deadlines", []);
    log = new MockDeadlineNotificationLogRepository();
    push = new MockPushNotificationService();
    process = new ProcessDeadlineNotificationsUseCase(deadlines, prefs, log, push, create);
  });

  it("запись повторяет push и не содержит описания дедлайна; пачка — один вызов хранилища", async () => {
    await add("d-1", "u-1");
    await add("d-2", "u-2", 24);
    const save = jest.spyOn(list, "saveMany");

    expect(await run()).toEqual({ checkedCount: 2, sentCount: 2 });

    expect(save).toHaveBeenCalledTimes(1);
    const [saved] = await listOf("u-1");
    const [sent] = push.sentNotifications;
    expect(saved).toMatchObject({ type: "DEADLINE_ALERT", title: sent.title, body: sent.body, createdAt: NOW });
    expect(saved.data).toMatchObject({ deadlineId: "d-1", hoursRemaining: 2, title: "Эссе", subject: "Литература" });
    expect(JSON.stringify(saved)).not.toContain("секретное");
    expect((await listOf("u-2"))[0].data.hoursRemaining).toBe(24);
  });

  it("повторный тик и повтор после сбоя push не создают дублей", async () => {
    await add("d-1", "u-1");
    jest.spyOn(push, "send").mockResolvedValueOnce(Result.fail("fcm down"));

    expect((await run()).sentCount).toBe(0);
    expect(await listOf("u-1")).toHaveLength(1);
    expect((await run()).sentCount).toBe(1);
    expect((await run()).sentCount).toBe(0);

    expect(await listOf("u-1")).toHaveLength(1);
  });

  it("два параллельных запуска — одна запись", async () => {
    await add("d-1", "u-1");

    await Promise.all([run(), run()]);

    expect(await listOf("u-1")).toHaveLength(1);
  });

  it("список не записался — порог не занят, push не ушёл, следующий тик повторяет", async () => {
    await add("d-1", "u-1");
    failList();

    expect((await run()).sentCount).toBe(0);
    expect((await log.hasNotificationBeenSent("d-1", 2)).value).toBe(false);
    expect(push.sentNotifications).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalled();

    expect((await run()).sentCount).toBe(1);
    expect(await listOf("u-1")).toHaveLength(1);
  });

  it("push выключен — только список, без дублей; дедлайны выключены — ничего", async () => {
    await add("d-1", "u-1");
    await add("d-2", "u-2");
    await prefs.update("u-1", { pushEnabled: false });
    await prefs.update("u-2", { deadlineNotifications: false });

    expect((await run()).sentCount).toBe(0);
    await run();

    expect(push.sentNotifications).toHaveLength(0);
    expect(await listOf("u-1")).toHaveLength(1);
    expect(await listOf("u-2")).toHaveLength(0);
  });

  it("срок перенесён, журнал сброшен — о новом сроке приходит новая запись", async () => {
    await add("d-1", "u-1");
    await run();
    const moved = (await deadlines.findById("d-1"))!;
    moved.dueDate = new Date(NOW.getTime() + 30 * HOUR_MS);
    await log.unmarkNotificationSent("d-1", 2);

    await run(new Date(NOW.getTime() + 28 * HOUR_MS));

    expect(await listOf("u-1")).toHaveLength(2);
  });
});

describe("Замена учителя", () => {
  const OLD = "teacher-old";
  const NEW = "teacher-new";
  let schedules: MockScheduleRepository;
  let users: MockUserRepository;
  let substitute: SubstituteTeacherUseCase;
  let now: Date;

  const user = (id: string, role: Role, groupName?: string, isActive = true) =>
    new User(
      id, Email.create(`${id}@primakov.school`).value, Password.fromHash("hash"), "Имя", `Фамилия-${id}`, role, NOW, NOW,
      isActive, undefined, undefined, false, undefined, groupName
    );
  const run = (newTeacherId = NEW) => substitute.execute({ lessonId: "l-1", newTeacherId, comment: "болеет ковидом" });

  beforeEach(async () => {
    now = NOW;
    schedules = new MockScheduleRepository();
    users = new MockUserRepository([
      user(OLD, "TEACHER"), user(NEW, "TEACHER"),
      user("s-1", "STUDENT", "10-А"), user("s-2", "STUDENT", "10а"),
      user("s-other", "STUDENT", "10-Б"), user("s-none", "STUDENT"), user("s-blocked", "STUDENT", "10-А", false),
    ]);
    const lesson = new Lesson("l-1", "Химия", OLD, TimeSlot.create("10:00", "10:45").value, Room.create("308", "A", 3).value, 3);
    await schedules.save(new Schedule("sch-1", "10-А", new Date("2026-10-05T00:00:00.000Z"), [lesson], NOW));
    substitute = new SubstituteTeacherUseCase(schedules, users, undefined, new NotifySubstitutionUseCase(users, create, () => now));
  });

  it("получают действующие ученики класса, новый и снятый учитель, без причины и ФИО", async () => {
    expect((await run()).isSuccess).toBe(true);

    const [student] = await listOf("s-1");
    const [teacher] = await listOf(NEW);
    expect(await listOf("s-2")).toHaveLength(1);
    const [removed] = await listOf(OLD);
    for (const id of ["s-other", "s-none", "s-blocked"]) expect(await listOf(id)).toEqual([]);
    expect(student).toMatchObject({ type: "SCHEDULE_CHANGE", data: { lessonId: "l-1", subject: "Химия", date: "2026-10-05", startTime: "10:00" } });
    expect(student.body).toContain("05.10.2026");
    expect(teacher.body).toContain("10-А");
    expect(teacher.body).toContain("308");
    expect(removed).toMatchObject({ type: "SCHEDULE_CHANGE", title: "Урок передан другому учителю", data: { lessonId: "l-1", groupName: "10-А" } });
    expect(JSON.stringify([student, teacher, removed])).not.toMatch(/ковид|Фамилия/);
  });

  it("повтор той же замены не уведомляет, следующая замена — уведомляет", async () => {
    await run();
    await run();
    expect(await listOf("s-1")).toHaveLength(1);

    await run(OLD);

    expect(await listOf("s-1")).toHaveLength(2);
    // Возврат основного учителя: каждому — о снятии и о назначении, слова «замена» нет
    const texts = [...(await listOf(OLD)), ...(await listOf(NEW)), ...(await listOf("s-1"))].map((n) => `${n.title} ${n.body}`);
    expect(texts).toHaveLength(6);
    expect(texts.join()).not.toMatch(/замен/i);
  });

  it("прошедший урок правят без уведомлений, сегодняшний по Москве — с ними", async () => {
    now = new Date("2026-10-05T21:00:00.000Z"); // 6 октября, 00:00 МСК
    expect((await run()).isSuccess).toBe(true);
    expect(await listOf("s-1")).toEqual([]);

    now = new Date("2026-10-05T20:59:00.000Z");
    await run(OLD);
    expect(await listOf("s-1")).toHaveLength(1);
  });

  it("отклонённая замена не уведомляет", async () => {
    expect((await run("s-1")).isFailure).toBe(true);

    expect(await listOf("s-1")).toEqual([]);
  });

  it.each([
    ["список не записался", () => failList()],
    ["ученики не прочитались", () => jest.spyOn(users, "findClassStudentIds").mockResolvedValue(Result.fail("db down"))],
    ["чтение учеников упало", () => jest.spyOn(users, "findClassStudentIds").mockRejectedValue(new Error("db down"))],
  ])("%s — замена сохранена, сбой в логе", async (_name, breakIt) => {
    breakIt();

    expect((await run()).value.teacherId).toBe(NEW);

    expect((await schedules.findById("sch-1"))!.lessons[0].teacherId).toBe(NEW);
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe("Решение по заявке на выезд", () => {
  let boarding: MockBoardingRepository;
  let notify: NotifyLeaveDecisionUseCase;

  const leave = (id: string, studentId: string, departure = "2026-10-02T16:00", back = "2026-10-04T20:00") =>
    new WeekendLeaveRequest(id, studentId, departure, back, "PARENTS", "PENDING", true, NOW);
  const decide = (status: "APPROVED" | "REJECTED", actorId = "staff") =>
    new UpdateLeaveRequestStatusUseCase(boarding, undefined, () => NOW, notify).execute({ requestId: "r-1", status, actorId });

  beforeEach(async () => {
    boarding = new MockBoardingRepository();
    notify = new NotifyLeaveDecisionUseCase(boarding, create);
    await boarding.createLeaveRequest(leave("r-1", "s-1"));
  });

  it.each([["APPROVED", "одобрена"], ["REJECTED", "отклонена"]] as const)("%s — ученик получает одну запись", async (status, word) => {
    expect((await decide(status)).isSuccess).toBe(true);
    expect((await decide(status)).isFailure).toBe(true);

    const saved = await listOf("s-1");
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ type: "LEAVE_DECISION", data: { leaveRequestId: "r-1", decision: status } });
    expect(saved[0].body).toContain(word);
    expect(saved[0].body).toContain("02.10.2026");
    expect(await listOf("staff")).toEqual([]);
  });

  it("отказ в решении (своя заявка) не уведомляет", async () => {
    expect((await decide("APPROVED", "s-1")).isFailure).toBe(true);

    expect(await listOf("s-1")).toEqual([]);
  });

  it.each([
    ["список не записался", () => failList()],
    ["заявка не прочиталась", () => jest.spyOn(boarding, "findLeaveRequestsByIds").mockRejectedValue(new Error("db down"))],
  ])("%s — решение сохранено, сбой в логе", async (_name, breakIt) => {
    breakIt();

    expect((await decide("APPROVED")).isSuccess).toBe(true);

    expect((await boarding.getLeaveRequests({ limit: 1 }))[0].status).toBe("APPROVED");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("автоматическое отклонение просроченных: одна пачка, повторный тик ничего не добавляет", async () => {
    await boarding.createLeaveRequest(leave("r-2", "s-2", "2026-09-25T16:00", "2026-09-27"));
    await boarding.createLeaveRequest(leave("r-3", "s-3", "в пятницу", "2026-09-27"));
    const save = jest.spyOn(list, "saveMany");
    const worker = new LeaveRequestExpiryWorker(boarding, new MockAuditRepository(), () => NOW, notify);

    expect((await worker.tick()).value).toBe(2);
    await worker.tick();

    expect(save).toHaveBeenCalledTimes(1);
    const [expired] = await listOf("s-2");
    expect(expired.data).toEqual({ leaveRequestId: "r-2", decision: "REJECTED" });
    expect(expired.body).toContain("автоматически");
    expect((await listOf("s-3"))[0].body).not.toMatch(/пятниц|NaN|Invalid/);
    expect(await listOf("s-1")).toEqual([]);
  });

  it("после сбоя уведомление досылает следующий тик, причина сохраняется (BE-257)", async () => {
    await boarding.createLeaveRequest(leave("r-2", "s-2", "2026-09-25T16:00", "2026-09-27"));
    const worker = new LeaveRequestExpiryWorker(boarding, new MockAuditRepository(), () => NOW, notify);
    failList();
    await decide("APPROVED");
    failList();
    await notify.resendMissed(); // повтор тоже может не удаться
    expect(await listOf("s-1")).toEqual([]);

    await worker.tick();
    await worker.tick();

    expect((await listOf("s-1")).map((n) => n.data.decision)).toEqual(["APPROVED"]);
    expect((await listOf("s-2"))[0].body).toContain("автоматически");
    expect(await boarding.findUnnotifiedDecisions(10)).toEqual([]);
  });

  it("тип выключен в настройках — повторов нет (BE-257)", async () => {
    jest.spyOn(create, "execute").mockResolvedValue(Result.ok(0));

    await decide("APPROVED");

    expect(await boarding.findUnnotifiedDecisions(10)).toEqual([]);
  });

  it("сбой списка не мешает закрыть просроченную заявку", async () => {
    await boarding.createLeaveRequest(leave("r-2", "s-2", "2026-09-25T16:00", "2026-09-27"));
    failList();

    const closed = await new LeaveRequestExpiryWorker(boarding, new MockAuditRepository(), () => NOW, notify).tick();

    expect(closed.value).toBe(1);
    expect(errorSpy).toHaveBeenCalled();
  });
});
