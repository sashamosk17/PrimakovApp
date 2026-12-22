/** BE-170: предмет, урок и замену можно назначить только активному учителю. */
import express from "express";
import request from "supertest";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Subject } from "../../src/domain/entities/Subject";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockSubjectRepository } from "../../src/infrastructure/database/memory/MockSubjectRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const uuid = (n: number) => `3f1f7c7e-4a57-4b5e-9a0e-0000000000${String(n).padStart(2, "0")}`;
const [TARGET, SUBJECT, SCHEDULE, LESSON, UNKNOWN] = [1, 2, 3, 4, 5].map(uuid);
const DAY = new Date("2020-10-01T00:00:00.000Z");
const auth = {
  Authorization: `Bearer ${signToken({
    userId: uuid(99), email: "admin@primakov.school", role: "ADMIN", permissions: ROLE_PERMISSIONS.ADMIN,
  })}`,
};

async function setup(role: Role, isActive = true) {
  const target = new User(
    TARGET, Email.create("target@primakov.school").value, Password.fromHash("x"), "Имя", "Фамилия", role, DAY, DAY, isActive
  );
  const users = new MockUserRepository([target]);
  const subjects = new MockSubjectRepository();
  await subjects.create(new Subject(SUBJECT, "Астрономия", undefined, DAY, DAY));
  const schedules = new MockScheduleRepository();
  const lesson = new Lesson(LESSON, "Физика", uuid(50), TimeSlot.create("08:30", "09:15").value, Room.create("301", "A", 3).value, 3);
  await schedules.save(new Schedule(SCHEDULE, "10-Т", DAY, [lesson], DAY));

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: users,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    subjectRepository: subjects,
    scheduleRepository: schedules,
  }));
  app.use(errorHandlerMiddleware);

  /** Все три операции; уроки по времени не пересекаются. */
  const assignEverywhere = async (teacherId = TARGET) => [
    await request(app).post(`/api/admin/teachers/${teacherId}/subjects`).set(auth).send({ subjectId: SUBJECT }),
    await request(app).post("/api/admin/schedules/lessons").set(auth).send({
      scheduleId: SCHEDULE, subject: "Химия", teacherId, startTime: "12:00", endTime: "12:45", roomNumber: "205",
    }),
    await request(app).patch(`/api/admin/schedules/lessons/${LESSON}/substitute`).set(auth).send({ newTeacherId: teacherId }),
  ];
  const teachersOfLessons = async () => (await schedules.findById(SCHEDULE))!.lessons.map((l) => l.teacherId);
  const assignedSubjects = async () => (await subjects.getTeacherSubjects(TARGET)).value.map((s) => s.id);
  return { users, assignEverywhere, teachersOfLessons, assignedSubjects };
}

describe("Назначить можно только активного учителя (BE-170)", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each<[string, Role, boolean, string]>([
    ["STUDENT", "STUDENT", true, "User is not a teacher"],
    ["STAFF", "STAFF", true, "User is not a teacher"],
    ["ADMIN", "ADMIN", true, "User is not a teacher"],
    ["заблокированный TEACHER", "TEACHER", false, "Teacher account is inactive"],
  ])("%s → 400 для предмета, урока и замены, ничего не записано", async (_name, role, isActive, message) => {
    const { assignEverywhere, teachersOfLessons, assignedSubjects } = await setup(role, isActive);

    const responses = await assignEverywhere();

    expect(responses.map((r) => [r.status, r.body.error?.message])).toEqual(Array(3).fill([400, message]));
    expect(await teachersOfLessons()).toEqual([uuid(50)]);
    expect(await assignedSubjects()).toEqual([]);
  });

  it("активный TEACHER → успех всех трёх операций", async () => {
    const { assignEverywhere, teachersOfLessons, assignedSubjects } = await setup("TEACHER");

    const responses = await assignEverywhere();

    expect(responses.map((r) => r.status)).toEqual([200, 201, 200]);
    expect(await teachersOfLessons()).toEqual([TARGET, TARGET]);
    expect(await assignedSubjects()).toEqual([SUBJECT]);
  });

  it("неизвестный учитель — прежние коды и тексты", async () => {
    const { assignEverywhere } = await setup("TEACHER");

    const responses = await assignEverywhere(UNKNOWN);

    expect(responses.map((r) => [r.status, r.body.error.message])).toEqual([
      [404, "Teacher or subject not found"],
      [400, "Teacher not found"],
      [400, "Teacher not found"],
    ]);
  });

  it("сбой чтения учителя → 500 без текста БД", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { users, assignEverywhere } = await setup("TEACHER");
    jest.spyOn(users, "findById").mockResolvedValue(Result.fail("connection refused 10.0.0.5"));

    for (const res of await assignEverywhere()) {
      expect(res.status).toBe(500);
      expect(res.body.error).toEqual({ code: "INTERNAL_ERROR", message: "Internal server error" });
    }
  });
});
