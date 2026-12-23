import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { deadlineRoutes } from "../../src/presentation/routes/deadlineRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/memory/MockAnnouncementRepository";
import { MockSubjectRepository } from "../../src/infrastructure/database/memory/MockSubjectRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockDeadlineNotificationLogRepository } from "../../src/infrastructure/database/memory/MockDeadlineNotificationLogRepository";
import { MockPushNotificationService } from "../../src/infrastructure/external-services/MockPushNotificationService";
import { ProcessDeadlineNotificationsUseCase } from "../../src/application/deadline/ProcessDeadlineNotificationsUseCase";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Schedule } from "../../src/domain/entities/Schedule";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Lesson } from "../../src/domain/entities/Lesson";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { Room } from "../../src/domain/value-objects/Room";
import { Deadline } from "../../src/domain/entities/Deadline";
import { DeadlineStatus } from "../../src/domain/value-objects/DeadlineStatus";
import { Result } from "../../src/shared/Result";
import { randomUUID } from "crypto";

/** Вне недель, на которые мок расписания создаёт уроки: занятость учителей не зависит от дня запуска. */
const LESSON_DAY = new Date("2020-10-01T00:00:00.000Z");

const TEACHER_ID = "5f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";

function makeToken(userId = "admin-1", role: Role = "ADMIN") {
  return signToken({
    userId,
    email: "admin@primakov.school",
    role,
    permissions: ROLE_PERMISSIONS[role] || [],
  });
}

function createFullApp() {
  const userRepo = new MockUserRepository();
  const requestRepo = new MockRequestRepository();
  const ratingRepo = new MockRatingRepository();
  const announcementRepo = new MockAnnouncementRepository();
  const subjectRepo = new MockSubjectRepository();
  const scheduleRepo = new MockScheduleRepository();
  const deadlineRepo = new MockDeadlineRepository();
  const notifPrefRepo = new MockNotificationPreferencesRepository();
  const notifLogRepo = new MockDeadlineNotificationLogRepository();
  const pushService = new MockPushNotificationService();

  const processDeadlineNotificationsUseCase = new ProcessDeadlineNotificationsUseCase(
    deadlineRepo,
    notifPrefRepo,
    notifLogRepo,
    pushService
  );

  const app = express();
  app.use(express.json());

  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: userRepo,
      requestRepository: requestRepo,
      ratingRepository: ratingRepo,
      announcementRepository: announcementRepo,
      subjectRepository: subjectRepo,
      scheduleRepository: scheduleRepo,
    })
  );

  app.use("/api/deadlines", deadlineRoutes(deadlineRepo, processDeadlineNotificationsUseCase));

  app.use(errorHandlerMiddleware);

  return {
    app,
    userRepo,
    subjectRepo,
    scheduleRepo,
    deadlineRepo,
    pushService,
  };
}

describe("Admin API - Subjects, Schedules & Push Alerts (Sprint 1)", () => {
  const adminToken = makeToken("admin-1", "ADMIN");

  describe("Subjects & Teacher Assignments API", () => {
    it("GET /api/admin/subjects returns seeded subjects", async () => {
      const { app } = createFullApp();
      const res = await request(app)
        .get("/api/admin/subjects")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].name).toBeDefined();
    });

    it("POST /api/admin/subjects creates a new subject", async () => {
      const { app } = createFullApp();
      const res = await request(app)
        .post("/api/admin/subjects")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Робототехника",
          description: "Конструирование и программирование микроконтроллеров",
        });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe("success");
      expect(res.body.data.name).toBe("Робототехника");
    });

    it("DELETE /api/admin/subjects/:id removes a subject", async () => {
      const { app } = createFullApp();
      // First create one
      const createRes = await request(app)
        .post("/api/admin/subjects")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "Черчение" });

      const subjectId = createRes.body.data.id;

      const delRes = await request(app)
        .delete(`/api/admin/subjects/${subjectId}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(delRes.status).toBe(200);
      expect(delRes.body.status).toBe("success");
    });

    it("POST /api/admin/teachers/:teacherId/subjects assigns teacher to subject", async () => {
      const { app, subjectRepo, userRepo } = createFullApp();
      const teacherId = randomUUID();
      await userRepo.save(
        new User(teacherId, Email.create("new.teacher@primakov.school").value, Password.fromHash("x"), "Имя", "Фамилия", "TEACHER", new Date())
      );
      const subjects = (await subjectRepo.findAll()).value;
      const targetSubject = subjects[0];

      const res = await request(app)
        .post(`/api/admin/teachers/${teacherId}/subjects`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ subjectId: targetSubject.id });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");

      // Verify with GET
      const getRes = await request(app)
        .get(`/api/admin/teachers/${teacherId}/subjects`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(getRes.status).toBe(200);
      expect(getRes.body.data.some((s: { id: string }) => s.id === targetSubject.id)).toBe(true);
    });

    it("DELETE /api/admin/teachers/:teacherId/subjects/:subjectId unassigns teacher", async () => {
      const { app, subjectRepo } = createFullApp();
      const teacherId = randomUUID();
      const subjects = (await subjectRepo.findAll()).value;
      const targetSubject = subjects[0];

      await subjectRepo.assignTeacherSubject(teacherId, targetSubject.id);

      const res = await request(app)
        .delete(`/api/admin/teachers/${teacherId}/subjects/${targetSubject.id}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
    });
  });

  describe("Schedules & Substitutions API", () => {
    it("GET /api/admin/schedules returns list of schedules", async () => {
      const { app } = createFullApp();
      const res = await request(app)
        .get("/api/admin/schedules")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it("PATCH /api/admin/schedules/lessons/:id/substitute updates lesson teacher", async () => {
      const { app, userRepo, scheduleRepo } = createFullApp();
      await userRepo.save(
        new User(TEACHER_ID, Email.create("uuid.teacher@primakov.school").value, Password.fromHash("x"), "Имя", "Фамилия", "TEACHER", new Date(), new Date(), true)
      );
      const scheduleId = randomUUID();
      const lessonId = randomUUID();
      const origTeacher = randomUUID();
      const newTeacher = TEACHER_ID;

      const timeSlot = TimeSlot.create("08:30", "09:15").value;
      const room = Room.create("301", "A", 3).value;
      const lesson = new Lesson(lessonId, "Математика", origTeacher, timeSlot, room, 3);
      const schedule = new Schedule(scheduleId, "10-A", LESSON_DAY, [lesson], new Date());
      await scheduleRepo.save(schedule);

      const res = await request(app)
        .patch(`/api/admin/schedules/lessons/${lessonId}/substitute`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          scheduleId,
          newTeacherId: newTeacher,
          comment: "Больничный лист",
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
      expect(res.body.data.teacherId).toBe(newTeacher);
    });

    it("POST /api/admin/schedules/lessons adds a lesson to a schedule", async () => {
      const { app, userRepo, scheduleRepo } = createFullApp();
      await userRepo.save(
        new User(TEACHER_ID, Email.create("uuid.teacher@primakov.school").value, Password.fromHash("x"), "Имя", "Фамилия", "TEACHER", new Date(), new Date(), true)
      );
      const scheduleId = randomUUID();
      const schedule = new Schedule(scheduleId, "9-A", LESSON_DAY, [], new Date());
      await scheduleRepo.save(schedule);

      const res = await request(app)
        .post("/api/admin/schedules/lessons")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          scheduleId,
          subject: "Биология",
          teacherId: TEACHER_ID,
          startTime: "12:00",
          endTime: "12:45",
          roomNumber: "205",
          building: "A",
          floor: 2,
        });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe("success");
      expect(res.body.data.subject).toBe("Биология");
    });
  });

  describe("Deadline Alert Worker Check API", () => {
    it("POST /api/deadlines/check-alerts triggers deadline alert worker check", async () => {
      const { app, deadlineRepo, pushService } = createFullApp();
      Reflect.set(deadlineRepo, "deadlines", []);
      const now = new Date();
      const dueDate = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24h away

      const deadline = new Deadline(
        randomUUID(),
        "Эссе по МХК",
        "Сдать реферат",
        dueDate,
        "user-student-1",
        DeadlineStatus.PENDING,
        now,
        now,
        undefined,
        "МХК"
      );
      await deadlineRepo.save(deadline);

      const res = await request(app)
        .post("/api/deadlines/check-alerts")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
      // Названия личных дедлайнов администратору не отдаются (BE-152)
      expect(res.body.data).toEqual({ checkedCount: 1, sentCount: 1 });
      expect(pushService.sentNotifications.length).toBe(1);
    });

    it("400 на referenceTime: проверка всегда идёт по часам сервера (BE-152)", async () => {
      const { app, pushService } = createFullApp();

      const res = await request(app)
        .post("/api/deadlines/check-alerts")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ referenceTime: "2030-01-01T00:00:00.000Z" });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(pushService.sentNotifications).toHaveLength(0);
    });

    it("500 без текста БД при сбое (BE-152)", async () => {
      const { app, deadlineRepo } = createFullApp();
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
      jest.spyOn(deadlineRepo, "getPendingDeadlines").mockResolvedValue(Result.fail('relation "deadlines" does not exist'));

      const res = await request(app).post("/api/deadlines/check-alerts").set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain("relation");
      errorSpy.mockRestore();
    });
  });
});
