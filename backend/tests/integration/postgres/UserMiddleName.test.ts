/** BE-304: отчество в SQL — учётка, поиск, удаление и имя учителя в уроках. Без MIGRATION_TEST_DATABASE_URL пропускается. */
import { randomUUID } from "crypto";
import { PostgresScheduleRepository } from "../../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { PostgresSubjectRepository } from "../../../src/infrastructure/database/postgres/PostgresSubjectRepository";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { Lesson } from "../../../src/domain/entities/Lesson";
import { Schedule } from "../../../src/domain/entities/Schedule";
import { User } from "../../../src/domain/entities/User";
import { Email } from "../../../src/domain/value-objects/Email";
import { Password } from "../../../src/domain/value-objects/Password";
import { Room } from "../../../src/domain/value-objects/Room";
import { TimeSlot } from "../../../src/domain/value-objects/TimeSlot";
import { Role } from "../../../src/shared/types";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const FULL_NAME = "Соколова Елена Андреевна";

describeWithDb("Отчество (Postgres)", () => {
  let db: PgTestDatabase;
  let users: PostgresUserRepository;

  beforeAll(async () => {
    db = await createTestDatabase("middle_name");
    users = new PostgresUserRepository(db.pool);
  }, 180_000);

  beforeEach(() => db.truncateAll());

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  async function create(role: Role, middleName?: string): Promise<User> {
    const id = randomUUID();
    const user = new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("x"), "Елена", "Соколова", role, new Date());
    user.middleName = middleName;
    expect((await users.save(user)).isSuccess).toBe(true);
    return user;
  }
  const stored = async (id: string) => (await db.pool.query("SELECT middle_name FROM users WHERE id = $1", [id])).rows[0].middle_name;

  it("сохраняется, меняется и очищается; повторный save его не теряет", async () => {
    const { id } = await create("TEACHER", "Андреевна");
    const loaded = (await users.findById(id)).value!;
    expect(loaded.fullName).toBe(FULL_NAME);

    await users.save(loaded);
    expect(await stored(id)).toBe("Андреевна");
    expect((await users.update(id, { middleName: "Игоревна" })).value.middleName).toBe("Игоревна");
    expect((await users.update(id, { middleName: "" })).value.middleName).toBeUndefined();
    expect(await stored(id)).toBeNull();
  });

  it("мягкое удаление стирает отчество сразу", async () => {
    const { id } = await create("TEACHER", "Андреевна");
    await users.delete(id);

    expect(await stored(id)).toBeNull();
  });

  it("поиск по отчеству находит учителя, но не ученика", async () => {
    const teacher = await create("TEACHER", "Андреевна");
    await create("STUDENT", "Андреевна");

    const found = (await users.findAll({ search: "андрее" })).value!;

    expect(found.users.map((u) => u.id)).toEqual([teacher.id]);
    expect(found.total).toBe(1);
  });

  it("уроки и назначения называют учителя по ФИО", async () => {
    const teacher = await create("TEACHER", "Андреевна");
    const schedules = new PostgresScheduleRepository(db.pool);
    const lesson = new Lesson(randomUUID(), "Алгебра", teacher.id, TimeSlot.create("09:00", "09:45").value, Room.create("305", "A", 3).value, 3, false);
    const day = new Date("2027-03-01");
    const schedule = new Schedule(randomUUID(), "10А", day, [lesson], day, day);
    expect((await schedules.save(schedule)).isSuccess).toBe(true);
    const subjectId = randomUUID();
    await db.pool.query("INSERT INTO subjects (id, name) VALUES ($1, 'Алгебра')", [subjectId]);
    await db.pool.query("INSERT INTO teacher_subjects (teacher_id, subject_id) VALUES ($1, $2)", [teacher.id, subjectId]);

    expect((await schedules.findById(schedule.id))!.lessons[0].teacherName).toBe(FULL_NAME);
    expect((await schedules.getLessonsByTeacher(teacher.id, day)).value[0].teacherName).toBe(FULL_NAME);
    const room = await schedules.getRoomLessons({ building: "A", number: "305" }, "2027-03-01", "2027-03-01");
    expect(room.value.lessons[0].lesson.teacherName).toBe(FULL_NAME);
    expect((await new PostgresSubjectRepository(db.pool).getAllAssignments()).value[0].teacherName).toBe(FULL_NAME);
  });
});
