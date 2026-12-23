/** BE-176: список уведомлений в Postgres. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются. */
import { randomUUID } from "crypto";
import { SubstituteTeacherUseCase } from "../../../src/application/admin/SubstituteTeacherUseCase";
import { LeaveRequestExpiryWorker } from "../../../src/application/boarding/LeaveRequestExpiryWorker";
import { ProcessDeadlineNotificationsUseCase } from "../../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { CreateNotificationsUseCase } from "../../../src/application/notification/CreateNotificationsUseCase";
import { NotifyLeaveDecisionUseCase } from "../../../src/application/notification/NotifyLeaveDecisionUseCase";
import { NotifySubstitutionUseCase } from "../../../src/application/notification/NotifySubstitutionUseCase";
import { PurgeExpiredNotificationsUseCase } from "../../../src/application/notification/PurgeExpiredNotificationsUseCase";
import { Deadline } from "../../../src/domain/entities/Deadline";
import { Lesson } from "../../../src/domain/entities/Lesson";
import { Schedule } from "../../../src/domain/entities/Schedule";
import { NewUserNotification } from "../../../src/domain/entities/UserNotification";
import { WeekendLeaveRequest } from "../../../src/domain/entities/WeekendLeaveRequest";
import { DeadlineStatus } from "../../../src/domain/value-objects/DeadlineStatus";
import { Room } from "../../../src/domain/value-objects/Room";
import { TimeSlot } from "../../../src/domain/value-objects/TimeSlot";
import {
  PostgresAuditRepository,
  PostgresBoardingRepository,
  PostgresDeadlineNotificationLogRepository,
  PostgresDeadlineRepository,
  PostgresNotificationPreferencesRepository,
  PostgresScheduleRepository,
  PostgresUserNotificationRepository,
  PostgresUserRepository,
} from "../../../src/infrastructure/database/postgres";
import { MockPushNotificationService } from "../../../src/infrastructure/external-services/MockPushNotificationService";
import { Result } from "../../../src/shared/Result";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const NOW = new Date("2026-10-01T10:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE = { limit: 100, offset: 0 };

describeWithDb("PostgresUserNotificationRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresUserNotificationRepository;
  let prefs: PostgresNotificationPreferencesRepository;
  let create: CreateNotificationsUseCase;
  let me: string;
  let other: string;

  const insertUser = async (role = "STUDENT", group: string | null = null, active = true, deleted = false): Promise<string> => {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, is_active, deleted_at, created_at, updated_at)
       VALUES ($1, $2, 'hash', 'Иван', 'Петров', $3, $4, $5, $6, NOW(), NOW())`,
      [id, `${id}@primakov.school`, role, group, active, deleted ? NOW : null]
    );
    return id;
  };
  const draft = (userId: string, overrides: Partial<NewUserNotification> = {}): NewUserNotification => ({
    userId, type: "SCHEDULE_CHANGE", title: "Замена", body: "Текст с 'кавычками' {и} \"скобками\"", data: { room: "3\"08" }, ...overrides,
  });
  const listOf = async (userId: string) => (await repo.getPage(userId, PAGE)).value.notifications;

  beforeAll(async () => {
    db = await createTestDatabase("user_notif_repo");
    repo = new PostgresUserNotificationRepository(db.pool);
    prefs = new PostgresNotificationPreferencesRepository(db.pool);
    create = new CreateNotificationsUseCase(repo, prefs);
  }, 180_000);
  beforeEach(async () => {
    await db.truncateAll();
    me = await insertUser();
    other = await insertUser();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  it("пачка сохраняется и читается без искажений", async () => {
    expect((await repo.saveMany([draft(me), draft(other, { type: "LEAVE_DECISION" })], NOW)).value).toBe(2);

    expect(await listOf(me)).toEqual([
      expect.objectContaining({ ...draft(me), id: expect.any(String), createdAt: NOW, readAt: null }),
    ]);
    expect((await listOf(other))[0].type).toBe("LEAVE_DECISION");
  });

  it("страницы: новые сначала, одинаковое время не теряет и не повторяет записи", async () => {
    await repo.saveMany(Array.from({ length: 5 }, (_, i) => draft(me, { title: `old${i}` })), NOW);
    await repo.saveMany([draft(me, { title: "new" })], new Date(NOW.getTime() + 1000));
    await repo.saveMany([draft(other)], NOW);

    const pages = await Promise.all([0, 2, 4, 6].map((offset) => repo.getPage(me, { limit: 2, offset })));

    const titles = pages.flatMap((p) => p.value.notifications.map((n) => n.title));
    expect(titles[0]).toBe("new");
    expect([...titles].sort()).toEqual(["new", "old0", "old1", "old2", "old3", "old4"]);
    expect(pages.map((p) => p.value.unreadCount)).toEqual([6, 6, 6, 6]);
  });

  it("дубли: повтор, повтор внутри пачки и параллельные пачки — одна запись на пользователя", async () => {
    const batch = [draft(me, { dedupeKey: "k" }), draft(other, { dedupeKey: "k" })];

    const results = await Promise.all([repo.saveMany(batch, NOW), repo.saveMany([...batch].reverse(), NOW)]);
    expect((await repo.saveMany([...batch, ...batch], NOW)).value).toBe(0);

    expect(results.map((r) => r.value).reduce((a, b) => a + b)).toBe(2);
    expect(await listOf(me)).toHaveLength(1);
    expect((await repo.saveMany([draft(me), draft(me)], NOW)).value).toBe(2); // без ключа дубли не ищутся
  });

  it("удалённый или стёртый получатель не срывает пачку", async () => {
    const deleted = await insertUser("STUDENT", null, true, true);

    expect((await repo.saveMany([draft(deleted), draft(randomUUID()), draft(me)], NOW)).value).toBe(1);
  });

  it("отметка: только своё, время первого прочтения сохраняется", async () => {
    await repo.saveMany([draft(me), draft(other)], NOW);
    const [{ id }] = await listOf(me);
    const later = new Date(NOW.getTime() + 1000);

    expect((await repo.markRead(id, other, NOW)).value).toBeNull();
    expect((await repo.markRead(randomUUID(), me, NOW)).value).toBeNull();
    expect((await repo.markRead(id, me, NOW)).value?.readAt).toEqual(NOW);
    expect((await repo.markRead(id, me, later)).value?.readAt).toEqual(NOW);

    expect((await repo.getPage(me, PAGE)).value.unreadCount).toBe(0);
    expect((await repo.getPage(other, PAGE)).value.unreadCount).toBe(1);
  });

  it("read-all меняет только свои непрочитанные", async () => {
    await repo.saveMany([draft(me), draft(me), draft(other)], NOW);

    expect((await repo.markAllRead(me, NOW)).value).toBe(2);
    expect((await repo.markAllRead(me, NOW)).value).toBe(0);

    expect((await repo.getPage(other, PAGE)).value.unreadCount).toBe(1);
  });

  it("retention удаляет старше 90 дней, прочитанные и нет", async () => {
    for (const days of [89, 91, 92]) await repo.saveMany([draft(me, { title: `${days}` })], new Date(NOW.getTime() - days * DAY_MS));

    expect((await new PurgeExpiredNotificationsUseCase(repo, { retentionDays: 90, now: () => NOW }).execute()).value).toBe(2);

    expect((await listOf(me)).map((n) => n.title)).toEqual(["89"]);
  });

  it("неизвестный тип отклоняет БД; ошибки — Result.fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await repo.saveMany([draft(me, { type: "SPAM" as never })], NOW)).isFailure).toBe(true);
    jest.spyOn(db.pool, "query").mockImplementation(() => {
      throw new Error("db down");
    });
    const results = await Promise.all([
      repo.getPage(me, PAGE), repo.markRead(randomUUID(), me, NOW), repo.markAllRead(me, NOW), repo.deleteOlderThan(NOW), prefs.findByUserIds([me]),
    ]);
    expect(results.every((r) => r.isFailure)).toBe(true);
  });

  it("findByUserIds возвращает только сохранённые настройки", async () => {
    await prefs.update(me, { scheduleNotifications: false });

    const saved = (await prefs.findByUserIds([me, other])).value;

    expect(saved).toEqual([expect.objectContaining({ userId: me, scheduleNotifications: false, deadlineNotifications: true })]);
  });

  it("дедлайн: повторный тик не создаёт дублей", async () => {
    const deadlines = new PostgresDeadlineRepository(db.pool);
    await deadlines.save(new Deadline(randomUUID(), "Эссе", "", new Date(NOW.getTime() + 60 * 60 * 1000), me, DeadlineStatus.PENDING, NOW));
    await prefs.update(me, { pushEnabled: false }); // порог не занимается, дубли отсекает только ключ
    const process = new ProcessDeadlineNotificationsUseCase(
      deadlines, prefs, new PostgresDeadlineNotificationLogRepository(db.pool), new MockPushNotificationService(), create
    );

    await process.execute({ referenceTime: NOW });
    await process.execute({ referenceTime: NOW });

    expect(await listOf(me)).toHaveLength(1);
  });

  it("замена: действующие ученики класса (10-А = 10а) и новый учитель", async () => {
    const [oldTeacher, newTeacher] = [await insertUser("TEACHER"), await insertUser("TEACHER")];
    const inClass = [await insertUser("STUDENT", "10-А"), await insertUser("STUDENT", "10а")];
    const outside = [
      await insertUser("STUDENT", "10-Б"), await insertUser("STUDENT", "10-А", false),
      await insertUser("STUDENT", "10-А", true, true), await insertUser("TEACHER", "10-А"),
    ];
    const users = new PostgresUserRepository(db.pool);
    const schedules = new PostgresScheduleRepository(db.pool);
    const lesson = new Lesson(randomUUID(), "Химия", oldTeacher, TimeSlot.create("10:00", "10:45").value, Room.create("308", "A", 3).value, 3);
    await schedules.save(new Schedule(randomUUID(), "10-А", new Date("2026-10-05T00:00:00.000Z"), [lesson], NOW));
    const useCase = new SubstituteTeacherUseCase(schedules, users, undefined, new NotifySubstitutionUseCase(users, create, () => new Date("2026-10-01T10:00:00.000Z")));

    for (const id of [newTeacher, newTeacher.toUpperCase()]) {
      expect((await useCase.execute({ lessonId: lesson.id, newTeacherId: id })).isSuccess).toBe(true);
    }

    for (const id of [...inClass, newTeacher, oldTeacher]) expect(await listOf(id)).toHaveLength(1);
    for (const id of [...outside, me]) expect(await listOf(id)).toEqual([]);
    expect((await listOf(inClass[0]))[0].body).toContain("05.10.2026");
    expect((await users.findClassStudentIds("—")).value).toEqual([]); // класс без букв не совпадает с учениками без класса
  });

  it("решения по выезду, о которых не удалось уведомить, досылаются один раз (BE-257)", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const boarding = new PostgresBoardingRepository(db.pool);
    const at = new Date("2026-09-24T10:00:00.000Z");
    const make = (student: string, departure: string, back: string) =>
      new WeekendLeaveRequest(randomUUID(), student, departure, back, "PARENTS", "PENDING", true, at);
    const approved = make(me, "2026-10-02T16:00", "2026-10-04");
    const expired = make(other, "2026-09-25T16:00", "2026-09-27");
    for (const leave of [approved, expired]) await boarding.createLeaveRequest(leave);
    const notify = new NotifyLeaveDecisionUseCase(boarding, create);
    const worker = new LeaveRequestExpiryWorker(boarding, new PostgresAuditRepository(db.pool), () => NOW, notify);
    const save = jest.spyOn(repo, "saveMany").mockResolvedValue(Result.fail("db down"));

    expect(await boarding.updateLeaveRequestStatus(approved.id, "APPROVED", other, NOW)).toBe("UPDATED");
    await notify.execute({ requestIds: [approved.id] });
    expect((await worker.tick()).value).toBe(1);
    expect([...(await listOf(me)), ...(await listOf(other))]).toEqual([]);

    save.mockRestore();
    await worker.tick();
    const again = jest.spyOn(repo, "saveMany");
    await worker.tick();

    expect(again).not.toHaveBeenCalled();
    expect((await listOf(me)).map((n) => n.title)).toEqual(["Заявка на выезд одобрена"]);
    const [late] = await listOf(other);
    expect(late.title).toBe("Заявка на выезд отклонена");
    expect(late.body).toContain("автоматически");
  });

  it("решения, принятые до учёта уведомлений, не досылаются (BE-257)", async () => {
    await db.pool.query(
      `INSERT INTO weekend_leave_requests (student_id, departure_date, return_date, transport_type, status)
       VALUES ($1, '2026-10-02', '2026-10-04', 'PARENTS', 'APPROVED')`,
      [me]
    );

    expect(await new PostgresBoardingRepository(db.pool).findUnnotifiedDecisions(10)).toEqual([]);
  });

  it("просроченная заявка на выезд: ученик получает одну запись", async () => {
    const boarding = new PostgresBoardingRepository(db.pool);
    await boarding.createLeaveRequest(
      new WeekendLeaveRequest(randomUUID(), me, "2026-09-25T16:00", "2026-09-27", "PARENTS", "PENDING", true, new Date("2026-09-24T10:00:00.000Z"))
    );
    const worker = new LeaveRequestExpiryWorker(
      boarding, new PostgresAuditRepository(db.pool), () => NOW, new NotifyLeaveDecisionUseCase(boarding, create)
    );

    await worker.tick();
    await worker.tick();

    const saved = await listOf(me);
    expect(saved).toHaveLength(1);
    expect(saved[0].body).toContain("25.09.2026");
  });
});
