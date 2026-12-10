import { Router } from "express";
import { z } from "zod";
import {
  createUserSchema,
  importUsersSchema,
  updateUserStatusSchema,
  userIdParamsSchema,
} from "../../domain/validation/adminUserSchemas";
import { adminUpdateRequestSchema, requestIdParamsSchema } from "../../domain/validation/requestSchemas";
import { importMeshGradesSchema } from "../../domain/validation/gradeSchemas";
import { writeRateLimiter } from "../../infrastructure/config/rateLimiter";
import { AdminController } from "../controllers/AdminController";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { IRatingRepository } from "../../domain/repositories/IRatingRepository";
import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { ISubjectRepository } from "../../domain/repositories/ISubjectRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { ICanteenMenuRepository } from "../../domain/repositories/ICanteenMenuRepository";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { createAuditMiddleware } from "../middleware/auditMiddleware";
import { validate, validateParams } from "../middleware/validationMiddleware";

export interface AdminRoutesDependencies {
  userRepository: IUserRepository;
  requestRepository: IRequestRepository;
  ratingRepository: IRatingRepository;
  announcementRepository?: IAnnouncementRepository;
  subjectRepository?: ISubjectRepository;
  scheduleRepository?: IScheduleRepository;
  canteenMenuRepository?: ICanteenMenuRepository;
  gradeRepository?: IGradeRepository;
  boardingRepository?: IBoardingRepository;
  auditRepository?: IAuditRepository;
}


const UpdateUserSchema = z.object({
  email: z.string().email().optional(),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  role: z.enum(["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"]).optional(),
  groupName: z.string().optional(),
  isActive: z.boolean().optional(),
});

const ModerateRatingSchema = z.object({
  status: z.enum(["APPROVED", "HIDDEN", "PENDING"]),
});

/** Ссылки на изображения — только https (никаких javascript:, data:, http:). */
const httpsUrl = z
  .string()
  .url()
  .refine((value) => value.startsWith("https://"), { message: "Only https URLs are allowed" });

const AdminCreateAnnouncementSchema = z.object({
  title: z.string().min(1),
  category: z.string().min(1),
  content: z.string().min(1),
  description: z.string().optional(),
  imageUrl: httpsUrl.optional(),
});

const AdminUpdateAnnouncementSchema = AdminCreateAnnouncementSchema.partial();

const CreateSubjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
});

const AssignTeacherSubjectSchema = z.object({
  subjectId: z.string().uuid(),
});

const SubstituteTeacherSchema = z.object({
  newTeacherId: z.string().min(1),
  comment: z.string().optional(),
  scheduleId: z.string().optional(),
});

const CreateScheduleSchema = z.object({
  groupId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const AddLessonSchema = z.object({
  scheduleId: z.string().min(1),
  subject: z.string().min(1),
  teacherId: z.string().min(1),
  startTime: z.string().min(3),
  endTime: z.string().min(3),
  roomNumber: z.string().min(1),
  building: z.string().optional(),
  floor: z.number().optional(),
  hasHomework: z.boolean().optional(),
  homeworkDescription: z.string().optional(),
});

const CreateCanteenMenuSchema = z.object({
  id: z.string().optional(),
  date: z.string().min(1),
  mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
  isActive: z.boolean().optional(),
});

const AddCanteenMenuItemSchema = z.object({
  menuId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  category: z.string().optional(),
  calories: z.number().optional(),
  protein: z.number().optional(),
  carbs: z.number().optional(),
  fat: z.number().optional(),
  weight: z.number().optional(),
  price: z.number().optional(),
  imageUrl: httpsUrl.optional(),
  isVegetarian: z.boolean().optional(),
  isVegan: z.boolean().optional(),
  allergens: z.array(z.string()).optional(),
  displayOrder: z.number().optional(),
});

const UpdateCanteenMenuItemSchema = z.object({
  menuId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  category: z.string().optional(),
  calories: z.number().optional(),
  protein: z.number().optional(),
  carbs: z.number().optional(),
  fat: z.number().optional(),
  weight: z.number().optional(),
  price: z.number().optional(),
  imageUrl: httpsUrl.optional(),
  isVegetarian: z.boolean().optional(),
  isVegan: z.boolean().optional(),
  allergens: z.array(z.string()).optional(),
  displayOrder: z.number().optional(),
});

const CopyWeekMenuSchema = z.object({
  fromWeekStart: z.string().min(1),
  toWeekStart: z.string().min(1),
});

export function adminRoutes(deps: AdminRoutesDependencies): Router {
  const router = Router();
  const controller = new AdminController(
    deps.userRepository,
    deps.requestRepository,
    deps.ratingRepository,
    deps.announcementRepository,
    deps.subjectRepository,
    deps.scheduleRepository,
    deps.canteenMenuRepository,
    deps.gradeRepository,
    deps.boardingRepository,
    deps.auditRepository
  );

  // 1. Must be authenticated
  router.use(authMiddleware);

  // 2. Must have ADMIN or SUPERADMIN role
  router.use(requireRoles("ADMIN", "SUPERADMIN"));

  // 3. Universal Audit Middleware for all mutating admin actions
  if (deps.auditRepository) {
    router.use(createAuditMiddleware(deps.auditRepository));
  }

  // Dashboard Overview
  router.get("/dashboard", controller.getDashboard);

  // Audit Logs (Security & Compliance)
  router.get("/audit-logs", controller.getAuditLogs);

  // Users Management
  router.get("/users", controller.getUsers);
  router.get("/users/:id/profile", controller.getUserProfile);
  router.post("/users", validate(createUserSchema), controller.createUser);
  router.put("/users/:id", validate(UpdateUserSchema), controller.updateUser);
  router.patch("/users/:id", validate(UpdateUserSchema), controller.updateUser);
  router.patch(
    "/users/:id/status",
    validateParams(userIdParamsSchema),
    validate(updateUserStatusSchema),
    controller.updateUserStatus
  );
  router.delete("/users/:id", controller.deleteUser);
  router.post("/users/import", validate(importUsersSchema), controller.importUsers);
  router.post("/users/:id/reset-password", writeRateLimiter, controller.resetUserPassword);

  // Service Requests
  router.get("/requests", controller.getRequests);
  router.patch(
    "/requests/:id",
    validateParams(requestIdParamsSchema),
    validate(adminUpdateRequestSchema),
    controller.updateRequest
  );

  // Ratings Moderation
  router.get("/ratings", controller.getRatings);
  router.patch("/ratings/:id/status", validate(ModerateRatingSchema), controller.moderateRating);
  router.delete("/ratings/:id", controller.deleteRating);

  // Subjects Management (Sprint 1 - Feature 3)
  router.get("/subjects", controller.getSubjects);
  router.post("/subjects", validate(CreateSubjectSchema), controller.createSubject);
  router.delete("/subjects/:id", controller.deleteSubject);

  // Teacher-Subject Assignments (Sprint 1 - Feature 3)
  router.get("/teachers/:teacherId/subjects", controller.getTeacherSubjects);
  router.post(
    "/teachers/:teacherId/subjects",
    validate(AssignTeacherSubjectSchema),
    controller.assignTeacherSubject
  );
  router.delete("/teachers/:teacherId/subjects/:subjectId", controller.removeTeacherSubject);
  router.get("/teacher-assignments", controller.getAllTeacherAssignments);

  // Schedules & Substitutions Management (Sprint 1 - Feature 3)
  router.get("/schedules", controller.getSchedules);
  router.post("/schedules", validate(CreateScheduleSchema), controller.createSchedule);
  router.patch(
    "/schedules/lessons/:id/substitute",
    validate(SubstituteTeacherSchema),
    controller.substituteTeacher
  );
  router.post("/schedules/lessons", validate(AddLessonSchema), controller.addLesson);
  router.delete("/schedules/:scheduleId/lessons/:lessonId", controller.deleteLesson);

  // Announcements Management
  router.post(
    "/announcements",
    validate(AdminCreateAnnouncementSchema),
    controller.createAnnouncement
  );
  router.put("/announcements/:id", validate(AdminUpdateAnnouncementSchema), controller.updateAnnouncement);
  router.delete("/announcements/:id", controller.deleteAnnouncement);

  // Canteen Menu Management (Sprint 2 - ADM-01)
  router.get("/canteen/menu/:date", controller.getCanteenMenuByDate);
  router.post(
    "/canteen/menu",
    validate(CreateCanteenMenuSchema),
    controller.createOrUpdateCanteenMenu
  );
  router.post("/canteen/items", validate(AddCanteenMenuItemSchema), controller.addCanteenMenuItem);
  router.put(
    "/canteen/items/:id",
    validate(UpdateCanteenMenuItemSchema),
    controller.updateCanteenMenuItem
  );
  router.delete("/canteen/items/:id", controller.deleteCanteenMenuItem);
  router.post("/canteen/copy-week", validate(CopyWeekMenuSchema), controller.copyWeekCanteenMenu);

  // Mesh Grades Import (Sprint 3 / Block 1)
  router.post("/grades/import", validate(importMeshGradesSchema), controller.importMeshGrades);

  // Boarding Life Roster (Sprint 3 / Block 3)
  router.get("/boarding/roster", controller.getBoardingRoster);

  return router;
}
