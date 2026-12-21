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
import { MockSessionRepository } from "../../infrastructure/database/memory/MockSessionRepository";
import { MockNotificationPreferencesRepository } from "../../infrastructure/database/memory/MockNotificationPreferencesRepository";
import { MockScheduleRepository } from "../../infrastructure/database/memory/MockScheduleRepository";

export const userRoutes = (
  repository: IUserRepository,
  sessionRepository?: ISessionRepository,
  notificationRepository?: INotificationRepository,
  scheduleRepository?: IScheduleRepository
) => {
  const router = Router();
  const sessionRepo = sessionRepository || new MockSessionRepository();
  const notifRepo = notificationRepository || new MockNotificationPreferencesRepository();
  const schedRepo = scheduleRepository || new MockScheduleRepository();

  const controller = new UserController(
    new GetTeachersUseCase(repository),
    new GetCurrentUserUseCase(repository),
    new UpdateProfileUseCase(repository),
    new ChangePasswordUseCase(repository),
    new GetUserSessionsUseCase(sessionRepo),
    new RevokeSessionUseCase(sessionRepo),
    new GetNotificationSettingsUseCase(notifRepo),
    new UpdateNotificationSettingsUseCase(notifRepo),
    new GetUserStatsUseCase(),
    new GetUserProfileUseCase(repository, schedRepo),
    new SearchUsersDirectoryUseCase(repository)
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

  return router;
};
