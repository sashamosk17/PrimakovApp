/** BE-127: урок и замена с несуществующим учителем отвечают понятной ошибкой и не меняют расписание. */
import request from "supertest";
import express from "express";
import { randomUUID } from "crypto";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Lesson } from "../../src/domain/entities/Lesson";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { Room } from "../../src/domain/value-objects/Room";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

const token = signToken({
  userId: "admin-1",
  email: "admin@primakov.school",
  role: "ADMIN",
  permissions: ROLE_PERMISSIONS.ADMIN,
});
const DAY = new Date("2026-11-02T00:00:00.000Z");
const SCHEDULE_ID = "3f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";
const LESSON_ID = "4f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";

const TEACHER_ID = "5f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";

async function setup() {
  const userRepository = new MockUserRepository();
  const scheduleRepository = new MockScheduleRepository();
  await userRepository.save(
    new User(TEACHER_ID, Email.create("uuid.teacher@primakov.school").value, Password.fromHash("x"), "Имя", "Фамилия", "TEACHER", new Date(), new Date(), true)
  );
  const lesson = new Lesson(
    LESSON_ID,
    "Математика",
    "teacher-1",
    TimeSlot.create("08:30", "09:15").value,
    Room.create("301", "A", 3).value,
    3
  );
  await scheduleRepository.save(new Schedule(SCHEDULE_ID, "10-Т", DAY, [lesson], DAY));

  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository,
      scheduleRepository,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
    })
  );
  app.use(errorHandlerMiddleware);

  const addLesson = (teacherId: string) =>
    request(app).post("/api/admin/schedules/lessons").set("Authorization", `Bearer ${token}`).send({
      scheduleId: SCHEDULE_ID,
      subject: "Биология",
      teacherId,
      startTime: "12:00",
      endTime: "12:45",
      roomNumber: "205",
    });
  const substitute = (newTeacherId: string) =>
    request(app)
      .patch(`/api/admin/schedules/lessons/${LESSON_ID}/substitute`)
      .set("Authorization", `Bearer ${token}`)
      .send({ scheduleId: SCHEDULE_ID, newTeacherId });
  const lessons = async () => (await scheduleRepository.findById(SCHEDULE_ID))!.lessons;

  return { userRepository, addLesson, substitute, lessons };
}

describe("Расписание: учитель должен существовать (BE-127)", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("урок с неизвестным учителем → 400 Teacher not found, урок не добавлен", async () => {
    const { addLesson, lessons } = await setup();

    const res = await addLesson(randomUUID());

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Teacher not found");
    expect(await lessons()).toHaveLength(1);
  });

  it("замена на неизвестного учителя → 400 Teacher not found, учитель прежний", async () => {
    const { substitute, lessons } = await setup();

    const res = await substitute(randomUUID());

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Teacher not found");
    expect((await lessons())[0].teacherId).toBe("teacher-1");
  });

  it("удалённый учитель считается несуществующим", async () => {
    const { userRepository, addLesson, substitute } = await setup();
    await userRepository.delete(TEACHER_ID);

    expect((await addLesson(TEACHER_ID)).body.error?.message).toBe("Teacher not found");
    expect((await substitute(TEACHER_ID)).body.error?.message).toBe("Teacher not found");
  });

  it("сбой чтения учителя — не «не найден» и без текста БД", async () => {
    const { userRepository, addLesson, substitute, lessons } = await setup();
    jest.spyOn(userRepository, "findById").mockResolvedValue(Result.fail("connection refused 10.0.0.5"));

    for (const res of [await addLesson(TEACHER_ID), await substitute(TEACHER_ID)]) {
      expect(res.status).toBe(500);
      expect(res.body.error).toEqual({ code: "INTERNAL_ERROR", message: "Internal server error" });
    }
    expect(await lessons()).toHaveLength(1);
  });

  it("существующий учитель: урок добавляется, замена проходит", async () => {
    const { addLesson, substitute, lessons } = await setup();

    expect((await addLesson(TEACHER_ID)).status).toBe(201);
    expect((await substitute(TEACHER_ID)).status).toBe(200);
    expect((await lessons()).map((l) => l.teacherId)).toEqual([TEACHER_ID, TEACHER_ID]);
  });
});
