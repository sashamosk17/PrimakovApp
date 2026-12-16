/**
 * BE-69: урок без учителя (учётка стёрта) отдаётся с пустым teacherId.
 * Строка, а не null: установленные APK читают teacherId как обязательную строку.
 */
import request from "supertest";
import express from "express";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { MockScheduleRepository } from "../../src/infrastructure/database/mock/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Lesson } from "../../src/domain/entities/Lesson";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { Room } from "../../src/domain/value-objects/Room";
import { signToken } from "../../src/shared/utils/jwt";

const auth = {
  Authorization: `Bearer ${signToken({
    userId: "teacher-1",
    email: "teacher-1@primakov.school",
    role: "TEACHER",
    permissions: [],
  })}`,
};

describe("GET /api/schedule/:groupId — урок без учителя", () => {
  it("отдаёт teacherId пустой строкой, без teacherName и не ищет пользователя", async () => {
    const userRepository = new MockUserRepository();
    const findById = jest.spyOn(userRepository, "findById");
    const scheduleRepository = new MockScheduleRepository();
    const lesson = new Lesson(
      "lesson-orphan",
      "Алгебра",
      "",
      TimeSlot.create("09:00", "09:45").value,
      Room.create("305", "A", 3).value,
      3,
      false,
    );
    const day = new Date("2026-11-02");
    await scheduleRepository.save(new Schedule("schedule-orphan", "group-orphan", day, [lesson], day, day));
    const app = express();
    app.use("/api/schedule", scheduleRoutes(scheduleRepository, userRepository));
    app.use(errorHandlerMiddleware);

    const res = await request(app).get("/api/schedule/group-orphan").set(auth);

    expect(res.status).toBe(200);
    expect(res.body.data.lessons[0].teacherId).toBe("");
    expect(res.body.data.lessons[0]).not.toHaveProperty("teacherName");
    expect(findById).not.toHaveBeenCalledWith("");
  });
});
