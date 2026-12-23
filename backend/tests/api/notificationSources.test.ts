/** BE-176: действие сотрудника через API появляется в списке уведомлений ученика. */
import express from "express";
import request from "supertest";
import { CreateNotificationsUseCase } from "../../src/application/notification/CreateNotificationsUseCase";
import { NotifyLeaveDecisionUseCase } from "../../src/application/notification/NotifyLeaveDecisionUseCase";
import { NotifySubstitutionUseCase } from "../../src/application/notification/NotifySubstitutionUseCase";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { User } from "../../src/domain/entities/User";
import { WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserNotificationRepository } from "../../src/infrastructure/database/memory/MockUserNotificationRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { boardingRoutes } from "../../src/presentation/routes/boardingRoutes";
import { notificationRoutes } from "../../src/presentation/routes/notificationRoutes";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const STUDENT = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const TEACHER = "3f4e5d6c-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const ADMIN = "4a5b6c7d-8e9f-4a0b-9c1d-3b4c5d6e7f8a";
const LEAVE = "11111111-1111-4111-8111-111111111111";
const LESSON = "22222222-2222-4222-8222-222222222222";
const CREATED = new Date("2026-10-01T10:00:00.000Z");

const auth = (userId: string, role: Role) => ({
  Authorization: `Bearer ${signToken({ userId, email: "u@primakov.school", role, permissions: [] })}`,
});
const user = (id: string, role: Role, groupName?: string) =>
  new User(
    id, Email.create(`${id}@primakov.school`).value, Password.fromHash("hash"), "Имя", "Фамилия", role, CREATED, CREATED,
    true, undefined, undefined, false, undefined, groupName
  );

describe("Источники списка уведомлений через API (BE-176)", () => {
  let app: express.Express;

  const listOf = async (userId: string, role: Role) =>
    (await request(app).get("/api/notifications").set(auth(userId, role))).body.data.notifications;

  beforeEach(async () => {
    const list = new MockUserNotificationRepository();
    const create = new CreateNotificationsUseCase(list, new MockNotificationPreferencesRepository());
    const users = new MockUserRepository([user(STUDENT, "STUDENT", "10-А"), user(TEACHER, "TEACHER")]);
    const boarding = new MockBoardingRepository();
    await boarding.createLeaveRequest(
      new WeekendLeaveRequest(LEAVE, STUDENT, "2040-10-05T16:00", "2040-10-07T20:00", "PARENTS", "PENDING", true, CREATED)
    );
    const schedules = new MockScheduleRepository();
    const lesson = new Lesson(LESSON, "Химия", "t-old", TimeSlot.create("10:00", "10:45").value, Room.create("308", "A", 3).value, 3);
    await schedules.save(new Schedule("sch-1", "10-А", new Date("2040-10-05T00:00:00.000Z"), [lesson], CREATED));

    app = express();
    app.use(express.json());
    app.use("/api/notifications", notificationRoutes(list));
    app.use("/api/boarding", boardingRoutes(boarding, undefined, undefined, new NotifyLeaveDecisionUseCase(boarding, create)));
    app.use("/api/admin", adminRoutes({
      userRepository: users,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      scheduleRepository: schedules,
      notifySubstitution: new NotifySubstitutionUseCase(users, create),
    }));
    app.use(errorHandlerMiddleware);
  });

  it("решение по заявке на выезд", async () => {
    const res = await request(app).patch(`/api/boarding/admin/leave-requests/${LEAVE}/status`).set(auth(ADMIN, "ADMIN")).send({ status: "APPROVED" });
    expect(res.status).toBe(200);

    expect(await listOf(STUDENT, "STUDENT")).toEqual([
      expect.objectContaining({ payload: { type: "LEAVE_DECISION", leaveRequestId: LEAVE, decision: "APPROVED" }, isRead: false }),
    ]);
  });

  it("замена учителя", async () => {
    const res = await request(app).patch(`/api/admin/schedules/lessons/${LESSON}/substitute`).set(auth(ADMIN, "ADMIN")).send({ newTeacherId: TEACHER });
    expect(res.status).toBe(200);

    expect(await listOf(STUDENT, "STUDENT")).toHaveLength(1);
    expect((await listOf(TEACHER, "TEACHER"))[0].payload).toMatchObject({ lessonId: LESSON, groupName: "10-А" });
  });
});
