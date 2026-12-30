import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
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
import { Role } from "../../shared/types";
import { respondWithError } from "./respondWithError";

export class UserController {
  constructor(
    private readonly getTeachersUseCase: GetTeachersUseCase,
    private readonly getCurrentUserUseCase: GetCurrentUserUseCase,
    private readonly updateProfileUseCase: UpdateProfileUseCase,
    private readonly changePasswordUseCase: ChangePasswordUseCase,
    private readonly getUserSessionsUseCase: GetUserSessionsUseCase,
    private readonly revokeSessionUseCase: RevokeSessionUseCase,
    private readonly getNotificationSettingsUseCase: GetNotificationSettingsUseCase | undefined,
    private readonly updateNotificationSettingsUseCase: UpdateNotificationSettingsUseCase | undefined,
    private readonly getUserStatsUseCase: GetUserStatsUseCase,
    private readonly getUserProfileUseCase?: GetUserProfileUseCase,
    private readonly searchUsersDirectoryUseCase?: SearchUsersDirectoryUseCase,
    private readonly getUserAvatarUseCase?: GetUserAvatarUseCase
  ) {}

  public getTeachers = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.getTeachersUseCase.execute();

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      const teachers = result.value?.map(teacher => ({
        id: teacher.id,
        firstName: teacher.firstName,
        lastName: teacher.lastName,
        middleName: teacher.middleName ?? null,
        fullName: teacher.fullName,
      })) || [];

      return res.json({ status: "success", data: teachers });
    } catch (error) {
      return next(error);
    }
  };

  // --- GET /api/users/me ---
  public getMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const result = await this.getCurrentUserUseCase.execute(userId);

      if (result.isFailure) {
        return respondWithError(res, next, result.error, 404);
      }

      return res.json({
        status: "success",
        data: result.value.toJSON()
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- PUT /api/users/me ---
  public updateProfile = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { firstName, lastName, avatarUrl, twoFactorEnabled, birthDate, phone, telegram, showPhone, showTelegram } = req.body;

      const result = await this.updateProfileUseCase.execute({
        userId,
        firstName,
        lastName,
        avatarUrl,
        twoFactorEnabled,
        birthDate,
        phone,
        telegram,
        showPhone,
        showTelegram,
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.json({
        status: "success",
        data: result.value.toJSON()
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- PUT /api/users/me/password ---
  public changePassword = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      // Тело уже проверено changePasswordSchema в роуте
      const { currentPassword, newPassword } = req.body;

      const result = await this.changePasswordUseCase.execute({
        userId,
        currentPassword,
        newPassword,
        userAgent: req.headers["user-agent"],
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.json({
        status: "success",
        data: { message: "Password changed successfully", token: result.value!.token }
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- GET /api/users/me/sessions ---
  public getSessions = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { userId, jti } = req.user!;
      const result = await this.getUserSessionsUseCase.execute(userId, jti);

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.json({
        status: "success",
        data: result.value
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- DELETE /api/users/me/sessions/:sessionId ---
  public revokeSession = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const sessionId = req.params.sessionId;

      const result = await this.revokeSessionUseCase.execute(userId, sessionId);

      if (result.isFailure) {
        return respondWithError(res, next, result.error, 404);
      }

      return res.json({
        status: "success",
        data: { message: "Session revoked successfully" }
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- GET /api/users/me/notifications ---
  public getNotificationSettings = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.getNotificationSettingsUseCase) {
        return res.json({
          status: "success",
          data: {
            pushEnabled: true,
            deadlineNotifications: true,
            scheduleNotifications: true,
            announcementNotifications: true
          }
        });
      }

      const userId = req.user!.userId;
      const result = await this.getNotificationSettingsUseCase.execute(userId);

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.json({
        status: "success",
        data: result.value?.toJSON()
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- PUT /api/users/me/notifications ---
  public updateNotificationSettings = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.updateNotificationSettingsUseCase) {
        return res.json({ status: "success", data: req.body });
      }

      const userId = req.user!.userId;
      const { pushEnabled, deadlineNotifications, scheduleNotifications, announcementNotifications } = req.body;

      const result = await this.updateNotificationSettingsUseCase.execute({
        userId,
        pushEnabled,
        deadlineNotifications,
        scheduleNotifications,
        announcementNotifications
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.json({
        status: "success",
        data: result.value?.toJSON()
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- GET /api/users/me/stats ---
  public getStats = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const result = await this.getUserStatsUseCase.execute(userId);

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.json({
        status: "success",
        data: result.value?.toJSON()
      });
    } catch (error) {
      return next(error);
    }
  };

  // --- GET /api/users/directory ---
  public getDirectory = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.searchUsersDirectoryUseCase) {
        return res.status(501).json({ status: "error", error: { message: "Directory search not configured" } });
      }

      const { query, role, groupName, page, limit } = req.query;

      const result = await this.searchUsersDirectoryUseCase.execute({
        query: query ? String(query) : undefined,
        role: role as Role | undefined, // проверена validateQuery(directoryQuerySchema) в роуте
        groupName: groupName ? String(groupName) : undefined,
        page: page ? parseInt(String(page), 10) : undefined,
        limit: limit ? parseInt(String(limit), 10) : undefined,
        viewer: { userId: req.user!.userId, role: req.user!.role },
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.json({ status: "success", data: result.value });
    } catch (error) {
      return next(error);
    }
  };

  // --- GET /api/users/:id/avatar ---
  public getUserAvatar = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.getUserAvatarUseCase) {
        return res.status(501).json({ status: "error", error: { message: "User photo service not configured" } });
      }

      const result = await this.getUserAvatarUseCase.execute(req.params.id, {
        userId: req.user!.userId,
        role: req.user!.role,
      });
      if (result.isFailure) {
        return respondWithError(res, next, result.error, 404);
      }

      // private: общий прокси не отдаст фото без токена. ETag и 304 добавляет Express.
      res.set("Cache-Control", "private, max-age=300");
      res.vary("Authorization");
      return res.type(`image/${result.value.type}`).send(result.value.bytes);
    } catch (error) {
      return next(error);
    }
  };

  // --- GET /api/users/:id/profile ---
  public getUserProfile = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.getUserProfileUseCase) {
        return res.status(501).json({ status: "error", error: { message: "User profile service not configured" } });
      }

      const targetUserId = req.params.id;
      const { date } = req.query;

      const result = await this.getUserProfileUseCase.execute({
        targetUserId,
        date: date ? String(date) : undefined,
        viewer: { userId: req.user!.userId, role: req.user!.role },
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error, 404);
      }

      return res.json({ status: "success", data: result.value });
    } catch (error) {
      return next(error);
    }
  };
}
