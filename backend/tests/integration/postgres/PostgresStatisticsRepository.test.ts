/** BE-297, BE-298: статистика дашборда на настоящем Postgres. */
import { randomUUID } from "crypto";
import { UserSession } from "../../../src/domain/entities/UserSession";
import { PostgresSessionRepository } from "../../../src/infrastructure/database/postgres/PostgresSessionRepository";
import { PostgresStatisticsRepository } from "../../../src/infrastructure/database/postgres/PostgresStatisticsRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const NOW = new Date("2026-12-23T09:00:00Z");
const TODAY = "2026-12-23";
const period = { from: "2026-12-16", to: "2026-12-29" };

describeWithDb("PostgresStatisticsRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresStatisticsRepository;

  beforeAll(async () => {
    db = await createTestDatabase("statistics_repo");
    repo = new PostgresStatisticsRepository(db.pool);
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterAll(() => db?.drop(), 180_000);

  async function addUser(role: string, group: string | null = null, lastName = "Иванова", active = true): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, is_active, created_at, updated_at)
       VALUES ($1, $2, 'x', 'Анна', $3, $4, $5, $6, now(), now())`,
      [id, `${id}@example.org`, lastName, role, group, active]
    );
    return id;
  }
  const addRequest = (creator: string, type: string, status: string, created: string, completed: string | null, deadline: string | null = null) =>
    db.pool.query(
      `INSERT INTO requests (type, title, description, status, creator_id, created_at, completed_at, sla_deadline_at)
       VALUES ($1, 'Т', 'О', $2, $3, $4, $5, $6)`,
      [type, status, creator, created, completed, deadline]
    );
  const visit = (userId: string, day: string) =>
    db.pool.query("INSERT INTO user_activity_days (user_id, day) VALUES ($1, $2)", [userId, day]);
  async function addLesson(teacherId: string, group: string, subject: string, date: string, homework: string | null = null) {
    const { rows: [{ id }] } = await db.pool.query(
      `INSERT INTO schedules (id, group_id, date) VALUES (gen_random_uuid(), $1, $2)
       ON CONFLICT (group_id, date) DO UPDATE SET group_id = EXCLUDED.group_id RETURNING id`,
      [group, date]
    );
    await db.pool.query(
      `INSERT INTO lessons (id, schedule_id, subject, teacher_id, start_time, end_time, room_number, room_building, homework_description)
       VALUES (gen_random_uuid(), $1, $2, $3, '09:00', '09:45', '1', 'A', $4)`,
      [id, subject, teacherId, homework]
    );
  }

  it("заявки: открытые и просроченные сейчас, остальное за период по дням Москвы", async () => {
    const student = await addUser("STUDENT", "10А");
    const staff = await addUser("STAFF");
    // 21:30 UTC 15 декабря — уже 16 декабря в Москве
    await addRequest(student, "IT", "COMPLETED", "2026-12-15T21:30:00Z", "2026-12-16T01:30:00Z");
    await addRequest(student, "IT", "PENDING", "2026-12-22T09:00:00Z", null, "2026-12-23T08:00:00Z");
    await addRequest(staff, "CLEANING", "COMPLETED", "2026-12-21T09:00:00Z", "2026-12-21T11:00:00Z");
    await addRequest(staff, "MAINTENANCE", "IN_PROGRESS", "2026-11-01T09:00:00Z", null, "2026-12-30T09:00:00Z");

    expect((await repo.getRequests(period, NOW)).value).toEqual({
      open: 2, overdue: 1, created: 3, completed: 2, averageHours: 3,
      byType: [{ type: "IT", count: 2 }, { type: "CLEANING", count: 1 }],
      byWeek: [
        { weekStart: "2026-12-14", created: 1, completed: 1 },
        { weekStart: "2026-12-21", created: 2, completed: 1 },
        { weekStart: "2026-12-28", created: 0, completed: 0 },
      ],
    });
    expect((await repo.getRequests({ ...period, groupId: "10А" }, NOW)).value).toMatchObject({ open: 1, overdue: 1, created: 2, averageHours: 4 });
    expect((await repo.getRequests({ from: "2026-10-01", to: "2026-10-02" }, NOW)).value).toMatchObject({ created: 0, averageHours: null, byType: [] });
  });

  it("заходы: дни до начала записи и будущие не выдаются за нули", async () => {
    expect((await repo.getStudentActivity(period, TODAY)).value).toEqual({ total: 0, active: 0, byDay: [], collectedSince: null });

    const [a, b] = [await addUser("STUDENT", "10А"), await addUser("STUDENT", "9Б")];
    const teacher = await addUser("TEACHER");
    await addUser("STUDENT", "10А", "Архивный", false);
    await visit(a, "2026-12-20");
    await visit(b, "2026-12-20");
    await visit(a, "2026-12-22");
    await visit(teacher, "2026-12-21");

    expect((await repo.getStudentActivity(period, TODAY)).value).toEqual({
      total: 2, active: 2, collectedSince: "2026-12-20",
      byDay: [{ day: "2026-12-20", count: 2 }, { day: "2026-12-21", count: 0 }, { day: "2026-12-22", count: 1 }, { day: TODAY, count: 0 }],
    });
    expect((await repo.getStudentActivity({ ...period, groupId: "9Б" }, TODAY)).value).toMatchObject({ total: 1, active: 1 });
  });

  it("вход и обращение к API записывают день по Москве один раз; старые дни удаляются", async () => {
    const id = await addUser("STUDENT", "10А");
    const sessions = new PostgresSessionRepository(db.pool);
    const login = new Date("2026-12-20T21:30:00Z");
    const session = new UserSession(randomUUID(), id, "Телефон", "ANDROID", login, login, new Date("2026-12-28T00:00:00Z"));
    expect((await sessions.create(session)).isSuccess).toBe(true);
    await sessions.touch(session.id, new Date("2026-12-21T10:00:00Z"));
    await sessions.touch(session.id, new Date("2026-12-22T10:00:00Z"));
    const days = async () => (await db.pool.query("SELECT day::text FROM user_activity_days ORDER BY day")).rows.map(({ day }) => day);
    expect(await days()).toEqual(["2026-12-21", "2026-12-22"]);
    expect((await repo.deleteActivityBefore("2026-12-22")).value).toBe(1);
    expect(await days()).toEqual(["2026-12-22"]);
  });

  it("учителя: уроки по сегодня, фильтры; один учитель видит только свои классы и предметы", async () => {
    const [anna, boris] = [await addUser("TEACHER", null, "Аксёнова"), await addUser("TEACHER", null, "Борисова")];
    await addLesson(anna, "10А", "Алгебра", "2026-12-21", "№ 5");
    await addLesson(anna, "10А", "Алгебра", "2026-12-22", "  ");
    await addLesson(anna, "9Б", "Геометрия", "2026-12-22");
    await addLesson(anna, "10А", "Алгебра", "2026-12-24", "ещё не прошёл");
    await addLesson(boris, "11В", "Химия", "2026-12-22");
    await visit(anna, "2026-12-22");

    const all = (await repo.getTeacherActivity(period, TODAY)).value;
    expect(all).toEqual([
      { teacherId: anna, teacherName: "Аксёнова Анна", activeDays: 1, lessons: 3, withHomework: 1 },
      { teacherId: boris, teacherName: "Борисова Анна", activeDays: 0, lessons: 1, withHomework: 0 },
    ]);
    expect((await repo.getTeacherActivity({ ...period, subject: "Химия" }, TODAY)).value.map((t) => t.teacherId)).toEqual([boris]);

    expect((await repo.getOptions()).value).toEqual({ groups: ["9Б", "10А", "11В"], subjects: ["Алгебра", "Геометрия", "Химия"] });
    expect((await repo.getOptions(anna)).value).toEqual({ groups: ["9Б", "10А"], subjects: ["Алгебра", "Геометрия"] });
    expect((await repo.getTeaching(anna, period, TODAY)).value).toEqual([
      { groupId: "9Б", subject: "Геометрия", lessons: 1, withHomework: 0 },
      { groupId: "10А", subject: "Алгебра", lessons: 2, withHomework: 1 },
    ]);
    expect((await repo.getTeaching(anna, { ...period, groupId: "11В" }, TODAY)).value).toEqual([]);
  });
});
