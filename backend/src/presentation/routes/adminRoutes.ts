import { RequestHandler, Router } from "express";
import {
  createUserSchema,
  importUsersSchema,
  updateUserSchema,
  updateUserStatusSchema,
} from "../../domain/validation/adminUserSchemas";
import {
  addLessonSchema,
  updateLessonHomeworkSchema,
  assignTeacherSubjectSchema,
  canteenMenuItemSchema,
  copyWeekMenuSchema,
  createAnnouncementSchema,
  createCanteenMenuSchema,
  createScheduleSchema,
  createSubjectSchema,
  moderateRatingSchema,
  substituteTeacherSchema,
  updateAnnouncementSchema,
} from "../../domain/validation/adminContentSchemas";
import {
  announcementIdParamsSchema,
  canteenItemIdParamsSchema,
  lessonIdParamsSchema,
  ratingIdParamsSchema,
  scheduleLessonParamsSchema,
  subjectIdParamsSchema,
  teacherIdParamsSchema,
  teacherSubjectParamsSchema,
  userIdParamsSchema,
} from "../../domain/validation/adminParamsSchemas";
import {
  adminUsersQuerySchema,
  auditExportQuerySchema,
  auditFilterOptionsQuerySchema,
  auditLogsQuerySchema,
} from "../../domain/validation/adminQuerySchemas";
import { dateParamsSchema, profileQuerySchema } from "../../domain/validation/readParamsSchemas";
import { adminUpdateRequestSchema, requestIdParamsSchema, requestListQuerySchema } from "../../domain/validation/requestSchemas";
import { importMapQuerySchema, mapVersionIdParamsSchema, rollbackMapQuerySchema } from "../../domain/validation/campusSchemas";
import { importMeshGradesSchema } from "../../domain/validation/gradeSchemas";
import { writeRateLimiter } from "../../infrastructure/config/rateLimiter";
import { AdminController } from "../controllers/AdminController";
import { CampusAdminController } from "../controllers/CampusAdminController";
import { IIndoorMapRepository } from "../../domain/repositories/IIndoorMapRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { IRequestRepository } from "../../domain/repositories/IRequestRepository";
import { IRatingRepository } from "../../domain/repositories/IRatingRepository";
import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { ISubjectRepository } from "../../domain/repositories/ISubjectRepository";
import { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import { NotifySubstitutionUseCase } from "../../application/notification/NotifySubstitutionUseCase";
import { IDeadlineRepository } from "../../domain/repositories/IDeadlineRepository";
import { ICanteenMenuRepository } from "../../domain/repositories/ICanteenMenuRepository";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import type { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { asyncHandler } from "../middleware/asyncHandler";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { IDishRepository } from "../../domain/repositories/IDishRepository";
import { DishPhotoUploadOptions } from "../../application/canteen/UploadDishPhotoUseCase";
import { addDishRoutes } from "./dishRoutes";
import { addImportRoutes } from "./excelImport";
import { SheetImport } from "../../application/import/SheetImport";
import { menuImport } from "../../application/canteen/menuImport";
import { menuImportTemplate } from "../../application/canteen/menuImportSheet";
import { ICanteenPlanRepository } from "../../domain/repositories/ICanteenPlanRepository";
import type { ISurveyRepository } from "../../domain/repositories/ISurveyRepository";
import type { IStatisticsRepository } from "../../domain/repositories/IStatisticsRepository";
import { addStatisticsAdminRoutes, StatisticsWriters } from "./statisticsRoutes";
import { addSurveyAdminRoutes } from "./surveyRoutes";
import { addCanteenPlanRoutes } from "./canteenPlanRoutes";
import { BoardingHours } from "../../application/boarding/curfewClock";
import { createAuditMiddleware } from "../middleware/auditMiddleware";
import { AuditLogController } from "../controllers/AuditLogController";
import { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
import { validate, validateParams, validateQuery } from "../middleware/validationMiddleware";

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
  boardingHours?: BoardingHours;
  deadlineRepository?: IDeadlineRepository;
  notifySubstitution?: NotifySubstitutionUseCase;
  /** Без него DAU на дашборде — null. */
  sessionRepository?: ISessionRepository;
  /** Без него маршрутов списка блюд нет. */
  dishRepository?: IDishRepository;
  /** Без него фото блюда не загрузить. */
  dishPhotos?: DishPhotoUploadOptions;
  /** Без него маршрутов статистики нет. */
  statistics?: StatisticsWriters & { repository: IStatisticsRepository };
  /** Без него маршрутов СОП нет. */
  surveyRepository?: ISurveyRepository;
  /** Без него маршрутов готовых меню и недель нет. */
  canteenPlanRepository?: ICanteenPlanRepository;
  /** Без него маршрутов планов этажей нет. */
  indoorMapRepository?: IIndoorMapRepository;
  /** Без него нет выгрузки журнала в Excel. */
  spreadsheet?: ISpreadsheet;
  /** Разрешает публикацию демонстрационных планов. */
  demoMode?: boolean;
}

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
    deps.auditRepository,
    deps.boardingHours,
    deps.deadlineRepository,
    deps.notifySubstitution,
    deps.sessionRepository
  );

  const audit: RequestHandler[] = deps.auditRepository
    ? [createAuditMiddleware(deps.auditRepository)]
    : [];

  // 1. Must be authenticated
  router.use(authMiddleware);

  // 2. Canteen Menu Management (Sprint 2 - ADM-01, BE-24c): единственное поддерево /admin, куда допущен STAFF.
  //    Маршруты объявлены до общей проверки ADMIN/SUPERADMIN; несовпавший /canteen/* уходит в неё → 403.
  const canteenManagers = requireRoles("STAFF", "ADMIN", "SUPERADMIN");
  const canteenAccess = [canteenManagers, ...audit];
  router.get("/canteen/menu/:date", canteenAccess, validateParams(dateParamsSchema), controller.getCanteenMenuByDate);
  router.post(
    "/canteen/menu",
    canteenAccess,
    validate(createCanteenMenuSchema),
    controller.createOrUpdateCanteenMenu
  );
  router.post(
    "/canteen/items",
    canteenAccess,
    validate(canteenMenuItemSchema),
    controller.addCanteenMenuItem
  );
  router.put(
    "/canteen/items/:id",
    canteenAccess,
    validateParams(canteenItemIdParamsSchema),
    validate(canteenMenuItemSchema),
    controller.updateCanteenMenuItem
  );
  router.delete(
    "/canteen/items/:id",
    canteenAccess,
    validateParams(canteenItemIdParamsSchema),
    controller.deleteCanteenMenuItem
  );
  router.post(
    "/canteen/copy-week",
    canteenAccess,
    validate(copyWeekMenuSchema),
    controller.copyWeekCanteenMenu
  );

  if (deps.dishRepository) {
    addDishRoutes(router, { access: canteenAccess, dishes: deps.dishRepository, photos: deps.dishPhotos });
  }

  if (deps.canteenPlanRepository) addCanteenPlanRoutes(router, canteenAccess, deps.canteenPlanRepository);

  if (deps.dishRepository && deps.canteenPlanRepository && deps.spreadsheet) {
    const { spreadsheet } = deps;
    const menuImportRouter = Router();
    addImportRoutes(menuImportRouter, {
      importer: new SheetImport(spreadsheet, menuImport(deps.dishRepository, deps.canteenPlanRepository)),
      templateName: "canteen-menu-template.xlsx",
      template: () => menuImportTemplate(spreadsheet),
      managers: canteenManagers,
      audit: deps.auditRepository ? [createAuditMiddleware(deps.auditRepository, "/canteen")] : [],
    });
    router.use("/canteen", menuImportRouter);
  }

  // 3. Everything else: ADMIN or SUPERADMIN only
  router.use(requireRoles("ADMIN", "SUPERADMIN"));

  // 4. Universal Audit Middleware for all mutating admin actions
  if (audit.length > 0) {
    router.use(audit);
  }

  // Планы этажей: тело импорта в журнал не пишется, большие пакеты загружает CLI (npm run indoor)
  if (deps.indoorMapRepository) {
    const campus = new CampusAdminController(deps.indoorMapRepository, deps.demoMode ?? false);
    router.get("/campus/versions", asyncHandler(campus.listVersions));
    router.post("/campus/import", validateQuery(importMapQuerySchema), asyncHandler(campus.importPackage));
    router.post("/campus/versions/:id/publish", validateParams(mapVersionIdParamsSchema), asyncHandler(campus.publish));
    router.post(
      "/campus/versions/:id/rollback",
      validateParams(mapVersionIdParamsSchema),
      validateQuery(rollbackMapQuerySchema),
      asyncHandler(campus.rollback)
    );
  }

  if (deps.statistics) addStatisticsAdminRoutes(router, deps.statistics.repository, deps.statistics);
  if (deps.surveyRepository) addSurveyAdminRoutes(router, deps.surveyRepository, deps.spreadsheet);

  // Dashboard Overview
  router.get("/dashboard", controller.getDashboard);

  // Audit Logs (Security & Compliance)
  if (deps.auditRepository) {
    const auditLogs = new AuditLogController(deps.auditRepository);
    router.get("/audit-logs", validateQuery(auditLogsQuerySchema), asyncHandler(auditLogs.list));
    router.get("/audit-logs/filters", validateQuery(auditFilterOptionsQuerySchema), asyncHandler(auditLogs.filters));
    if (deps.spreadsheet) {
      router.get(
        "/audit-logs/export",
        writeRateLimiter,
        validateQuery(auditExportQuerySchema),
        asyncHandler(auditLogs.exportXlsx(deps.spreadsheet))
      );
    }
  }

  // Users Management
  router.get("/users", validateQuery(adminUsersQuerySchema), controller.getUsers);
  router.get(
    "/users/:id/profile",
    validateParams(userIdParamsSchema),
    validateQuery(profileQuerySchema),
    controller.getUserProfile
  );
  router.post("/users", validate(createUserSchema), controller.createUser);
  router.put(
    "/users/:id",
    validateParams(userIdParamsSchema),
    validate(updateUserSchema),
    controller.updateUser
  );
  router.patch(
    "/users/:id",
    validateParams(userIdParamsSchema),
    validate(updateUserSchema),
    controller.updateUser
  );
  router.patch(
    "/users/:id/status",
    validateParams(userIdParamsSchema),
    validate(updateUserStatusSchema),
    controller.updateUserStatus
  );
  router.delete("/users/:id", validateParams(userIdParamsSchema), controller.deleteUser);
  router.post("/users/import", validate(importUsersSchema), controller.importUsers);
  router.post(
    "/users/:id/reset-password",
    writeRateLimiter,
    validateParams(userIdParamsSchema),
    controller.resetUserPassword
  );

  // Service Requests
  router.get("/requests", validateQuery(requestListQuerySchema), controller.getRequests);
  router.patch(
    "/requests/:id",
    validateParams(requestIdParamsSchema),
    validate(adminUpdateRequestSchema),
    controller.updateRequest
  );

  // Ratings Moderation
  router.get("/ratings", controller.getRatings);
  router.patch(
    "/ratings/:id/status",
    validateParams(ratingIdParamsSchema),
    validate(moderateRatingSchema),
    controller.moderateRating
  );
  router.delete("/ratings/:id", validateParams(ratingIdParamsSchema), controller.deleteRating);

  // Subjects Management (Sprint 1 - Feature 3)
  router.get("/subjects", controller.getSubjects);
  router.post("/subjects", validate(createSubjectSchema), controller.createSubject);
  router.delete("/subjects/:id", validateParams(subjectIdParamsSchema), controller.deleteSubject);

  // Teacher-Subject Assignments (Sprint 1 - Feature 3)
  router.get("/teachers/:teacherId/subjects", validateParams(teacherIdParamsSchema), controller.getTeacherSubjects);
  router.post(
    "/teachers/:teacherId/subjects",
    validateParams(teacherIdParamsSchema),
    validate(assignTeacherSubjectSchema),
    controller.assignTeacherSubject
  );
  router.delete(
    "/teachers/:teacherId/subjects/:subjectId",
    validateParams(teacherSubjectParamsSchema),
    controller.removeTeacherSubject
  );
  router.get("/teacher-assignments", controller.getAllTeacherAssignments);

  // Schedules & Substitutions Management (Sprint 1 - Feature 3)
  router.get("/schedules", controller.getSchedules);
  router.post("/schedules", validate(createScheduleSchema), controller.createSchedule);
  router.patch(
    "/schedules/lessons/:id/substitute",
    validateParams(lessonIdParamsSchema),
    validate(substituteTeacherSchema),
    controller.substituteTeacher
  );
  router.patch(
    "/schedules/lessons/:id/homework",
    validateParams(lessonIdParamsSchema),
    validate(updateLessonHomeworkSchema),
    controller.updateLessonHomework
  );
  router.post("/schedules/lessons", validate(addLessonSchema), controller.addLesson);
  router.delete(
    "/schedules/:scheduleId/lessons/:lessonId",
    validateParams(scheduleLessonParamsSchema),
    controller.deleteLesson
  );

  // Announcements Management
  router.get("/announcements", controller.getAnnouncements);
  router.post(
    "/announcements",
    validate(createAnnouncementSchema),
    controller.createAnnouncement
  );
  router.put(
    "/announcements/:id",
    validateParams(announcementIdParamsSchema),
    validate(updateAnnouncementSchema),
    controller.updateAnnouncement
  );
  router.delete(
    "/announcements/:id",
    validateParams(announcementIdParamsSchema),
    controller.deleteAnnouncement
  );

  // Mesh Grades Import (Sprint 3 / Block 1)
  router.post("/grades/import", validate(importMeshGradesSchema), controller.importMeshGrades);

  // Boarding Life Roster (Sprint 3 / Block 3)
  router.get("/boarding/roster", controller.getBoardingRoster);

  return router;
}
