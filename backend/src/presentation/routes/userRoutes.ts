import { Router } from "express";
import { UserController } from "../controllers/UserController";
import { GetTeachersUseCase } from "../../application/user/GetTeachersUseCase";
import { GetCurrentUserUseCase } from "../../application/user/GetCurrentUserUseCase";
import { UpdateProfileUseCase } from "../../application/user/UpdateProfileUseCase";
import { ChangePasswordUseCase } from "../../application/user/ChangePasswordUseCase";
import { GetUserSessionsUseCase } from "../../application/user/GetUserSessionsUseCase";
import { RevokeSessionUseCase } from "../../application/user/RevokeSessionUseCase";
import { GetNotificationSettingsUseCase } from "../../application/user/GetNotificationSettingsUseCase";
import { UpdateNotificationSettingsUseCase } from "../../application/user/UpdateNotificationSettingsUseCase";
import { GetUserStatsUseCase } from "../../application/user/GetUserStatsUseCase";
import { GetUserAvatarUseCase } from "../../application/user/GetUserAvatarUseCase";
import { GetUserProfileUseCase } from "../../application/user/GetUserProfileUseCase";
import { SearchUsersDirectoryUseCase } from "../../application/user/SearchUsersDirectoryUseCase";
import { authMiddleware } from "../middleware/authMiddleware";
import { validate, validateParams, validateQuery } from "../middleware/validationMiddleware";
import { changePasswordSchema } from "../../domain/validation/authSchemas";
import { directoryQuerySchema, updateProfileSchema, updateNotificationSettingsSchema } from "../../domain/validation/userSchemas";
import { profileParamsSchema, profileQuerySchema } from "../../domain/validation/readParamsSchemas";
import { createPasswordChangeLimiter } from "../../infrastructure/config/rateLimiter";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import type { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import type { INotificationRepository } from "../../domain/repositories/INotificationRepository";
import type { IScheduleRepository } from "../../domain/repositories/IScheduleRepository";
import type { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import type { IDeadlineRepository } from "../../domain/repositories/IDeadlineRepository";
import { MockNotificationPreferencesRepository } from "../../infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockScheduleRepository } from "../../infrastructure/database/memory/MockScheduleRepository";
import { MockGradeRepository } from "../../infrastructure/database/memory/MockGradeRepository";
import { MockDeadlineRepository } from "../../infrastructure/database/memory/MockDeadlineRepository";

/** Сессии обязательны (BE-164). Без остальных репозиториев маршруты работают на моке — так собираются тесты; `main.ts` передаёт настоящие. */
export interface UserRoutesDependencies {
  sessionRepository: ISessionRepository;
  notificationRepository?: INotificationRepository;
  scheduleRepository?: IScheduleRepository;
  gradeRepository?: IGradeRepository;
  deadlineRepository?: IDeadlineRepository;
}

export const userRoutes = (repository: IUserRepository, deps: UserRoutesDependencies) => {
  const router = Router();
  const notifRepo = deps.notificationRepository || new MockNotificationPreferencesRepository();
  const schedRepo = deps.scheduleRepository || new MockScheduleRepository();
  const gradeRepo = deps.gradeRepository || new MockGradeRepository();
  const deadlineRepo = deps.deadlineRepository || new MockDeadlineRepository();

  const controller = new UserController(
    new GetTeachersUseCase(repository),
    new GetCurrentUserUseCase(repository),
    new UpdateProfileUseCase(repository),
    new ChangePasswordUseCase(repository),
    new GetUserSessionsUseCase(deps.sessionRepository),
    new RevokeSessionUseCase(deps.sessionRepository),
    new GetNotificationSettingsUseCase(notifRepo),
    new UpdateNotificationSettingsUseCase(notifRepo),
    new GetUserStatsUseCase(gradeRepo, deadlineRepo),
    new GetUserProfileUseCase(repository, schedRepo),
    new SearchUsersDirectoryUseCase(repository),
    new GetUserAvatarUseCase(repository)
  );

  // Список учителей для рейтингов — только для вошедших (BE-33)
  router.get("/teachers",                    authMiddleware, controller.getTeachers);

  // Защищённые — работа с профилем текущего пользователя
  router.get("/me",                        authMiddleware, controller.getMe);
  router.put("/me",                        authMiddleware, validate(updateProfileSchema), controller.updateProfile);
  router.put("/me/password", authMiddleware, validate(changePasswordSchema), createPasswordChangeLimiter(), controller.changePassword);
  router.get("/me/sessions",                 authMiddleware, controller.getSessions);
  router.delete("/me/sessions/:sessionId",   authMiddleware, controller.revokeSession);
  router.get("/me/notifications",            authMiddleware, controller.getNotificationSettings);
  router.put("/me/notifications",            authMiddleware, validate(updateNotificationSettingsSchema), controller.updateNotificationSettings);
  router.get("/me/stats",                    authMiddleware, controller.getStats);

  // Справочник кампуса и публичный профиль любого пользователя
  router.get("/directory",                   authMiddleware, validateQuery(directoryQuerySchema), controller.getDirectory);
  router.get(
    "/:id/profile",
    authMiddleware,
    validateParams(profileParamsSchema),
    validateQuery(profileQuerySchema),
    controller.getUserProfile
  );
  router.get("/:id/avatar", authMiddleware, validateParams(profileParamsSchema), controller.getUserAvatar);

  return router;
};
