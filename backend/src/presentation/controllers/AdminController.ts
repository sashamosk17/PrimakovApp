import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { AppError } from "../../shared/errors/AppError";
import { AdminGetDashboardStatsUseCase } from "../../application/admin/AdminGetDashboardStatsUseCase";
import { AdminGetUsersUseCase } from "../../application/admin/AdminGetUsersUseCase";
import { AdminCreateUserUseCase } from "../../application/admin/AdminCreateUserUseCase";
import { AdminUpdateUserStatusUseCase } from "../../application/admin/AdminUpdateUserStatusUseCase";
import { AdminDeleteUserUseCase } from "../../application/admin/AdminDeleteUserUseCase";
import { AdminBatchImportUsersUseCase } from "../../application/admin/AdminBatchImportUsersUseCase";
import { AdminResetPasswordUseCase } from "../../application/admin/AdminResetPasswordUseCase";
import { GetSubjectsUseCase } from "../../application/admin/GetSubjectsUseCase";
import { CreateSubjectUseCase } from "../../application/admin/CreateSubjectUseCase";
import { DeleteSubjectUseCase } from "../../application/admin/DeleteSubjectUseCase";
import { AssignTeacherSubjectUseCase } from "../../application/admin/AssignTeacherSubjectUseCase";
import { RemoveTeacherSubjectUseCase } from "../../application/admin/RemoveTeacherSubjectUseCase";
import { GetTeacherSubjectsUseCase } from "../../application/admin/GetTeacherSubjectsUseCase";
import { GetAllSchedulesAdminUseCase } from "../../application/admin/GetAllSchedulesAdminUseCase";
import { CreateScheduleUseCase } from "../../application/admin/CreateScheduleUseCase";
import { SubstituteTeacherUseCase } from "../../application/admin/SubstituteTeacherUseCase";
import { AddLessonToScheduleUseCase } from "../../application/admin/AddLessonToScheduleUseCase";
import { UpdateLessonHomeworkUseCase } from "../../application/admin/UpdateLessonHomeworkUseCase";
import { AutoHomeworkSyncUseCase } from "../../application/schedule/AutoHomeworkSyncUseCase";
import { IRequestRepository, REQUEST_CONFLICT } from "../../domain/repositories/IRequestRepository";
import { UpdateRequestStatusUseCase, REQUEST_NOT_FOUND } from "../../application/request/UpdateRequestStatusUseCase";
import { AdminUpdateRequestInput, RequestListQuery } from "../../domain/validation/requestSchemas";
import { IRatingRepository, RATING_CONFLICT, RATING_NOT_FOUND } from "../../domain/repositories/IRatingRepository";
import {
  IUserRepository,
  LAST_SUPERADMIN,
  USER_EMAIL_TAKEN,
  USER_NOT_FOUND,
  USER_ROLE_CHANGED,
} from "../../domain/repositories/IUserRepository";
import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import {
  ASSIGNMENT_TARGET_NOT_FOUND,
  ISubjectRepository,
  SUBJECT_EXISTS,
  SUBJECT_NOT_FOUND,
  TEACHER_ASSIGNMENT_NOT_FOUND,
} from "../../domain/repositories/ISubjectRepository";
import { IScheduleRepository, LESSON_NOT_FOUND } from "../../domain/repositories/IScheduleRepository";
import { IDeadlineRepository } from "../../domain/repositories/IDeadlineRepository";
import {
  ICanteenMenuRepository,
  MENU_ITEM_NOT_FOUND,
  MENU_NOT_FOUND,
  MENU_SLOT_TAKEN,
} from "../../domain/repositories/ICanteenMenuRepository";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { MockSubjectRepository } from "../../infrastructure/database/memory/MockSubjectRepository";
import { MockScheduleRepository } from "../../infrastructure/database/memory/MockScheduleRepository";
import { MockDeadlineRepository } from "../../infrastructure/database/memory/MockDeadlineRepository";
import { MockCanteenMenuRepository } from "../../infrastructure/database/memory/MockCanteenMenuRepository";
import { MockGradeRepository } from "../../infrastructure/database/memory/MockGradeRepository";
import { MockBoardingRepository } from "../../infrastructure/database/memory/MockBoardingRepository";
import { NotifySubstitutionUseCase } from "../../application/notification/NotifySubstitutionUseCase";
import { AdminImportMeshGradesUseCase } from "../../application/grades/AdminImportMeshGradesUseCase";
import { BoardingHours } from "../../application/boarding/curfewClock";
import { GetBoardingRosterUseCase } from "../../application/boarding/GetBoardingRosterUseCase";
import { AdminCreateOrUpdateMenuUseCase } from "../../application/admin/canteen/AdminCreateOrUpdateMenuUseCase";
import { AdminAddMenuItemUseCase } from "../../application/admin/canteen/AdminAddMenuItemUseCase";
import { AdminUpdateMenuItemUseCase } from "../../application/admin/canteen/AdminUpdateMenuItemUseCase";
import { AdminDeleteMenuItemUseCase } from "../../application/admin/canteen/AdminDeleteMenuItemUseCase";
import { AdminCopyWeekMenuUseCase } from "../../application/admin/canteen/AdminCopyWeekMenuUseCase";
import { AdminUpdateUserUseCase } from "../../application/admin/AdminUpdateUserUseCase";
import { DeleteLessonFromScheduleUseCase } from "../../application/admin/DeleteLessonFromScheduleUseCase";
import { ModerateRatingUseCase } from "../../application/admin/ModerateRatingUseCase";
import { DeleteRatingUseCase } from "../../application/admin/DeleteRatingUseCase";
import { toModeratedRating } from "../../application/rating/ratingAuthorPolicy";
import { CreateAnnouncementUseCase } from "../../application/announcement/CreateAnnouncementUseCase";
import { DeleteAnnouncementUseCase } from "../../application/announcement/DeleteAnnouncementUseCase";
import { UpdateAnnouncementUseCase } from "../../application/announcement/UpdateAnnouncementUseCase";
import { GetAdminAnnouncementsUseCase } from "../../application/announcement/GetAdminAnnouncementsUseCase";
import { GetUserProfileUseCase } from "../../application/user/GetUserProfileUseCase";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { MockAuditRepository } from "../../infrastructure/database/memory/MockAuditRepository";
import { GetAuditLogsUseCase } from "../../application/admin/GetAuditLogsUseCase";
import { Actor, ACCOUNT_MANAGEMENT_FORBIDDEN, SELF_ACCOUNT_FORBIDDEN } from "../../application/admin/userManagementPolicy";
import { AdminUsersQuery, AuditLogsQuery } from "../../domain/validation/adminQuerySchemas";
import { recordAuditCreated, recordAuditUnconfirmed, setAuditEntityId } from "../middleware/auditMiddleware";
import { respondWithError } from "./respondWithError";

export class AdminController {
  private getDashboardStatsUseCase: AdminGetDashboardStatsUseCase;
  private getUsersUseCase: AdminGetUsersUseCase;
  private createUserUseCase: AdminCreateUserUseCase;
  private updateUserStatusUseCase: AdminUpdateUserStatusUseCase;
  private deleteUserUseCase: AdminDeleteUserUseCase;
  private batchImportUsersUseCase: AdminBatchImportUsersUseCase;
  private resetPasswordUseCase: AdminResetPasswordUseCase;
  private getUserProfileUseCase: GetUserProfileUseCase;

  // Sprint 1 (v0.4.0) Features
  private getSubjectsUseCase: GetSubjectsUseCase;
  private createSubjectUseCase: CreateSubjectUseCase;
  private deleteSubjectUseCase: DeleteSubjectUseCase;
  private assignTeacherSubjectUseCase: AssignTeacherSubjectUseCase;
  private removeTeacherSubjectUseCase: RemoveTeacherSubjectUseCase;
  private getTeacherSubjectsUseCase: GetTeacherSubjectsUseCase;
  private getAllSchedulesUseCase: GetAllSchedulesAdminUseCase;
  private createScheduleUseCase: CreateScheduleUseCase;
  private substituteTeacherUseCase: SubstituteTeacherUseCase;
  private addLessonToScheduleUseCase: AddLessonToScheduleUseCase;

  // Sprint 2 (v0.4.5) Features - Canteen Management
  private adminCreateOrUpdateMenuUseCase: AdminCreateOrUpdateMenuUseCase;
  private adminAddMenuItemUseCase: AdminAddMenuItemUseCase;
  private adminUpdateMenuItemUseCase: AdminUpdateMenuItemUseCase;
  private adminDeleteMenuItemUseCase: AdminDeleteMenuItemUseCase;
  private adminCopyWeekMenuUseCase: AdminCopyWeekMenuUseCase;

  // School Institutional Control Features
  private updateUserUseCase: AdminUpdateUserUseCase;
  private updateLessonHomeworkUseCase: UpdateLessonHomeworkUseCase;
  private deleteLessonUseCase: DeleteLessonFromScheduleUseCase;
  private moderateRatingUseCase: ModerateRatingUseCase;
  private deleteRatingUseCase: DeleteRatingUseCase;
  private createAnnouncementUseCase?: CreateAnnouncementUseCase;
  private deleteAnnouncementUseCase?: DeleteAnnouncementUseCase;
  private updateAnnouncementUseCase?: UpdateAnnouncementUseCase;
  private getAdminAnnouncementsUseCase?: GetAdminAnnouncementsUseCase;

  private subjectRepo: ISubjectRepository;
  private scheduleRepo: IScheduleRepository;
  private canteenMenuRepo: ICanteenMenuRepository;
  private gradeRepo: IGradeRepository;
  private boardingRepo: IBoardingRepository;
  private auditRepo: IAuditRepository;
  private getAuditLogsUseCase: GetAuditLogsUseCase;

  constructor(
    private readonly userRepo: IUserRepository,
    private readonly requestRepo: IRequestRepository,
    private readonly ratingRepo: IRatingRepository,
    private readonly announcementRepo?: IAnnouncementRepository,
    subjectRepository?: ISubjectRepository,
    scheduleRepository?: IScheduleRepository,
    canteenMenuRepository?: ICanteenMenuRepository,
    gradeRepository?: IGradeRepository,
    boardingRepository?: IBoardingRepository,
    auditRepository?: IAuditRepository,
    private readonly boardingHours?: BoardingHours,
    deadlineRepository?: IDeadlineRepository,
    notifySubstitution?: NotifySubstitutionUseCase,
    sessionRepository?: ISessionRepository
  ) {
    this.subjectRepo = subjectRepository || new MockSubjectRepository();
    this.scheduleRepo = scheduleRepository || new MockScheduleRepository();
    this.canteenMenuRepo = canteenMenuRepository || new MockCanteenMenuRepository();
    this.gradeRepo = gradeRepository || new MockGradeRepository();
    this.boardingRepo = boardingRepository || new MockBoardingRepository();
    this.auditRepo = auditRepository || new MockAuditRepository();
    this.getAuditLogsUseCase = new GetAuditLogsUseCase(this.auditRepo);

    this.getDashboardStatsUseCase = new AdminGetDashboardStatsUseCase(
      userRepo,
      requestRepo,
      ratingRepo,
      announcementRepo,
      this.boardingRepo,
      this.boardingHours,
      sessionRepository
    );
    this.getUsersUseCase = new AdminGetUsersUseCase(userRepo);
    this.createUserUseCase = new AdminCreateUserUseCase(userRepo);
    this.updateUserStatusUseCase = new AdminUpdateUserStatusUseCase(userRepo);
    this.deleteUserUseCase = new AdminDeleteUserUseCase(userRepo);
    this.batchImportUsersUseCase = new AdminBatchImportUsersUseCase(userRepo);
    this.resetPasswordUseCase = new AdminResetPasswordUseCase(userRepo);

    this.getSubjectsUseCase = new GetSubjectsUseCase(this.subjectRepo);
    this.createSubjectUseCase = new CreateSubjectUseCase(this.subjectRepo);
    this.deleteSubjectUseCase = new DeleteSubjectUseCase(this.subjectRepo);
    this.assignTeacherSubjectUseCase = new AssignTeacherSubjectUseCase(this.subjectRepo, this.userRepo);
    this.removeTeacherSubjectUseCase = new RemoveTeacherSubjectUseCase(this.subjectRepo);
    this.getTeacherSubjectsUseCase = new GetTeacherSubjectsUseCase(this.subjectRepo);
    this.getAllSchedulesUseCase = new GetAllSchedulesAdminUseCase(this.scheduleRepo);
    this.createScheduleUseCase = new CreateScheduleUseCase(this.scheduleRepo);
    this.substituteTeacherUseCase = new SubstituteTeacherUseCase(this.scheduleRepo, this.userRepo, undefined, notifySubstitution);
    const deadlineRepo =
      deadlineRepository || new MockDeadlineRepository({ schedules: this.scheduleRepo, users: this.userRepo });
    const homeworkSync = new AutoHomeworkSyncUseCase(deadlineRepo);
    this.updateLessonHomeworkUseCase = new UpdateLessonHomeworkUseCase(this.scheduleRepo, homeworkSync);
    this.addLessonToScheduleUseCase = new AddLessonToScheduleUseCase(
      this.scheduleRepo,
      this.userRepo,
      undefined,
      homeworkSync
    );

    this.adminCreateOrUpdateMenuUseCase = new AdminCreateOrUpdateMenuUseCase(this.canteenMenuRepo);
    this.adminAddMenuItemUseCase = new AdminAddMenuItemUseCase(this.canteenMenuRepo);
    this.adminUpdateMenuItemUseCase = new AdminUpdateMenuItemUseCase(this.canteenMenuRepo);
    this.adminDeleteMenuItemUseCase = new AdminDeleteMenuItemUseCase(this.canteenMenuRepo);
    this.adminCopyWeekMenuUseCase = new AdminCopyWeekMenuUseCase(this.canteenMenuRepo);

    this.updateUserUseCase = new AdminUpdateUserUseCase(this.userRepo);
    this.deleteLessonUseCase = new DeleteLessonFromScheduleUseCase(this.scheduleRepo, homeworkSync);
    this.moderateRatingUseCase = new ModerateRatingUseCase(this.ratingRepo);
    this.deleteRatingUseCase = new DeleteRatingUseCase(this.ratingRepo);
    this.getUserProfileUseCase = new GetUserProfileUseCase(this.userRepo, this.scheduleRepo);
    if (this.announcementRepo) {
      this.createAnnouncementUseCase = new CreateAnnouncementUseCase(this.announcementRepo);
      this.deleteAnnouncementUseCase = new DeleteAnnouncementUseCase(this.announcementRepo);
      this.updateAnnouncementUseCase = new UpdateAnnouncementUseCase(this.announcementRepo);
      this.getAdminAnnouncementsUseCase = new GetAdminAnnouncementsUseCase(this.announcementRepo, userRepo);
    }
  }

  getDashboard = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.getDashboardStatsUseCase.execute();
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  getAuditLogs = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // Проверено auditLogsQuerySchema в adminRoutes
      const query = req.query as unknown as AuditLogsQuery;
      const result = await this.getAuditLogsUseCase.execute(query);
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  getUsers = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // Проверено adminUsersQuerySchema в adminRoutes
      const filter = req.query as unknown as AdminUsersQuery;
      const result = await this.getUsersUseCase.execute(filter);

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  createUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // Поля выбираются явно: пароль из тела не принимается — его генерирует сервер (ACC-01)
      const { email, firstName, lastName, role, isActive, isBoarding } = req.body;
      const result = await this.createUserUseCase.execute({
        email,
        firstName,
        lastName,
        role,
        isActive,
        isBoarding,
        actor: actorOf(req),
        onUnconfirmed: (userId) => recordAuditUnconfirmed(res, userId),
      });
      if (result.isFailure || !result.value) {
        return respondWithError(res, next, result.error, userErrorStatus(result.error));
      }
      setAuditEntityId(res, result.value.user.id);
      // Временный пароль отдаётся один раз — повторно его получить нельзя, только сбросить
      return res.status(201).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  updateUserStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      // Тело проверено updateUserStatusSchema в adminRoutes.
      const { isActive } = req.body as { isActive: boolean };

      const result = await this.updateUserStatusUseCase.execute(id, isActive, actorOf(req));
      if (result.isFailure) {
        return respondWithError(res, next, result.error, userErrorStatus(result.error));
      }

      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  deleteUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const result = await this.deleteUserUseCase.execute(id, actorOf(req));
      if (result.isFailure) {
        return respondWithError(res, next, result.error, userErrorStatus(result.error));
      }

      return res.status(200).json({
        status: "success",
        message: "User deleted successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  updateUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { firstName, lastName, email, role, groupName, isActive, isBoarding, birthDate, phone, telegram } = req.body;

      const result = await this.updateUserUseCase.execute({
        userId: id,
        firstName,
        lastName,
        email,
        role,
        groupName,
        isActive,
        isBoarding,
        birthDate,
        phone,
        telegram,
        actor: actorOf(req),
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error, userErrorStatus(result.error));
      }

      const u = result.value;
      return res.status(200).json({
        status: "success",
        data: {
          id: u.id,
          email: u.email.value,
          firstName: u.firstName,
          lastName: u.lastName,
          role: u.role,
          groupName: u.groupName,
          isActive: u.isActive,
          isBoarding: u.isBoarding,
          birthDate: u.birthDate,
          phone: u.phone,
          telegram: u.telegram,
          createdAt: u.createdAt.toISOString(),
          updatedAt: u.updatedAt.toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  };

  getUserProfile = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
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

      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  resetUserPassword = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.resetPasswordUseCase.execute(req.params.id, actorOf(req));
      if (result.isFailure) {
        return respondWithError(res, next, result.error, userErrorStatus(result.error));
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  importUsers = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // Размер пакета проверен importUsersSchema; каждую строку проверяет use case (ошибки — в errors[])
      const result = await this.batchImportUsersUseCase.execute(
        req.body.users as unknown[],
        actorOf(req),
        {
          onUserCreated: (userId) => recordAuditCreated(res, userId),
          onUnconfirmed: (userId) => recordAuditUnconfirmed(res, userId),
        }
      );
      if (result.isFailure || !result.value) {
        return respondWithError(res, next, result.error);
      }

      return res.status(200).json({
        status: "success",
        data: result.value,
      });
    } catch (error) {
      next(error);
    }
  };

  getRequests = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.requestRepo.getPage(req.query as unknown as RequestListQuery);
      if (result.isFailure) return next(new Error(result.error));

      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  updateRequest = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // Тело проверено adminUpdateRequestSchema
      const { status, assigneeId, notes, priority } = req.body as AdminUpdateRequestInput;
      const useCase = new UpdateRequestStatusUseCase(this.requestRepo, this.auditRepo, this.userRepo);
      const result = await useCase.execute({
        id: req.params.id,
        status,
        assigneeId,
        notes,
        priority,
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        actorEmail: req.user!.email,
        ipAddress: req.ip,
      });

      if (result.isFailure) {
        const code = result.error === REQUEST_NOT_FOUND ? 404 : result.error === REQUEST_CONFLICT ? 409 : 400;
        return respondWithError(res, next, result.error, code);
      }

      return res.status(200).json({
        status: "success",
        data: result.value,
      });
    } catch (error) {
      next(error);
    }
  };

  getRatings = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.ratingRepo.getAll();
      if (result.isFailure) return next(new Error(result.error));

      return res.status(200).json({ status: "success", data: result.value.map((r) => toModeratedRating(r, req.user!.role)) });
    } catch (error) {
      next(error);
    }
  };

  moderateRating = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      const result = await this.moderateRatingUseCase.execute({
        ratingId: id,
        status,
      });
      if (result.isFailure) {
        return next(ratingError(result.error));
      }
      return res.status(200).json({
        status: "success",
        data: toModeratedRating(result.value, req.user!.role),
      });
    } catch (error) {
      next(error);
    }
  };

  deleteRating = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const result = await this.deleteRatingUseCase.execute(id);
      if (result.isFailure) {
        return next(ratingError(result.error));
      }
      return res.status(200).json({
        status: "success",
        message: "Rating deleted successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Subjects & Teacher Assignment (Feature 3) ---

  getSubjects = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.getSubjectsUseCase.execute();
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({
        status: "success",
        data: result.value.map((s) => s.toJSON()),
      });
    } catch (error) {
      next(error);
    }
  };

  createSubject = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { name, description } = req.body;
      const result = await this.createSubjectUseCase.execute({ name, description });
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === SUBJECT_EXISTS ? 409 : 400);
      }
      setAuditEntityId(res, result.value.id);
      return res.status(201).json({
        status: "success",
        data: result.value.toJSON(),
      });
    } catch (error) {
      next(error);
    }
  };

  deleteSubject = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const result = await this.deleteSubjectUseCase.execute(id);
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === SUBJECT_NOT_FOUND ? 404 : 400);
      }
      return res.status(200).json({
        status: "success",
        message: "Subject deleted successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  getTeacherSubjects = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { teacherId } = req.params;
      const result = await this.getTeacherSubjectsUseCase.execute(teacherId);
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({
        status: "success",
        data: result.value.map((s) => s.toJSON()),
      });
    } catch (error) {
      next(error);
    }
  };

  assignTeacherSubject = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { teacherId } = req.params;
      const { subjectId } = req.body;
      const result = await this.assignTeacherSubjectUseCase.execute({ teacherId, subjectId });
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === ASSIGNMENT_TARGET_NOT_FOUND ? 404 : 400);
      }
      return res.status(200).json({
        status: "success",
        message: "Teacher assigned to subject successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  removeTeacherSubject = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { teacherId, subjectId } = req.params;
      const result = await this.removeTeacherSubjectUseCase.execute({ teacherId, subjectId });
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === TEACHER_ASSIGNMENT_NOT_FOUND ? 404 : 400);
      }
      return res.status(200).json({
        status: "success",
        message: "Assignment removed successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  getAllTeacherAssignments = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.subjectRepo.getAllAssignments();
      if (result.isFailure) {
        return next(new Error(result.error));
      }
      return res.status(200).json({
        status: "success",
        data: result.value,
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Schedules & Substitutions (Feature 3) ---
  // Маршруты только для ADMIN и SUPERADMIN, поэтому substitutionComment отдаётся без проверки роли (BE-213)

  getSchedules = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.getAllSchedulesUseCase.execute();
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      const data = (result.value || []).map((s) => ({
        id: s.id,
        groupId: s.groupId,
        date: s.date.toISOString().split("T")[0],
        lessons: s.lessons.map((l) => ({
          id: l.id,
          subject: l.subject,
          teacherId: l.teacherId,
          teacherName: l.teacherName,
          startTime: l.timeSlot.startTime,
          endTime: l.timeSlot.endTime,
          room: l.room.number,
          floor: l.floor,
          hasHomework: l.hasHomework,
          homeworkDescription: l.homeworkDescription,
          substitutionComment: l.substitutionComment,
        })),
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      }));
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  };

  createSchedule = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { groupId, date } = req.body;
      const result = await this.createScheduleUseCase.execute({ groupId, date });
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      setAuditEntityId(res, result.value.id);
      return res.status(201).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  substituteTeacher = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id: lessonId } = req.params;
      const { newTeacherId, comment, scheduleId } = req.body;

      const result = await this.substituteTeacherUseCase.execute({
        scheduleId,
        lessonId,
        newTeacherId,
        comment,
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      const l = result.value;
      return res.status(200).json({
        status: "success",
        data: {
          id: l.id,
          subject: l.subject,
          teacherId: l.teacherId,
          teacherName: l.teacherName,
          startTime: l.timeSlot.startTime,
          endTime: l.timeSlot.endTime,
          room: l.room.number,
          homeworkDescription: l.homeworkDescription,
          substitutionComment: l.substitutionComment,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  addLesson = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.addLessonToScheduleUseCase.execute(req.body);
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      const l = result.value;
      setAuditEntityId(res, l.id);
      return res.status(201).json({
        status: "success",
        data: {
          id: l.id,
          subject: l.subject,
          teacherId: l.teacherId,
          teacherName: l.teacherName,
          startTime: l.timeSlot.startTime,
          endTime: l.timeSlot.endTime,
          room: l.room.number,
          floor: l.floor,
          hasHomework: l.hasHomework,
          homeworkDescription: l.homeworkDescription,
          substitutionComment: l.substitutionComment,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  updateLessonHomework = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.updateLessonHomeworkUseCase.execute({
        lessonId: req.params.id,
        homeworkDescription: req.body.homeworkDescription,
      });
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === LESSON_NOT_FOUND ? 404 : 400);
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  deleteLesson = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { scheduleId, lessonId } = req.params;
      const result = await this.deleteLessonUseCase.execute({
        scheduleId,
        lessonId,
      });
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({
        status: "success",
        message: "Lesson removed from schedule successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Canteen Management (Sprint 2 - ADM-01) ---

  getCanteenMenuByDate = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { date } = req.params;
      // Дата проверена схемой в adminRoutes
      const parsedDate = new Date(date);
      const result = await this.canteenMenuRepo.getByDate(parsedDate);
      if (result.isFailure) {
        return next(new Error(result.error));
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  createOrUpdateCanteenMenu = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id, date, mealType, isActive } = req.body;
      // Дата проверена схемой в adminRoutes
      const parsedDate = new Date(date);
      const result = await this.adminCreateOrUpdateMenuUseCase.execute({
        id,
        date: parsedDate,
        mealType,
        isActive,
      });
      if (result.isFailure) {
        const slotTaken = result.error === MENU_SLOT_TAKEN;
        // Занятое место мешает только переносу существующего меню: id из тела найден в БД (BE-181)
        if (slotTaken && id) setAuditEntityId(res, id);
        return respondWithError(res, next, result.error, slotTaken ? 409 : 400);
      }
      setAuditEntityId(res, result.value.id);
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  addCanteenMenuItem = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.adminAddMenuItemUseCase.execute(req.body);
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === MENU_NOT_FOUND ? 404 : 400);
      }
      setAuditEntityId(res, result.value.id);
      return res.status(201).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  updateCanteenMenuItem = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      // id берётся из URL: id в теле не должен переадресовать изменение на другое блюдо
      const result = await this.adminUpdateMenuItemUseCase.execute({
        ...req.body,
        id,
      });
      if (result.isFailure) {
        const notFound = result.error === MENU_ITEM_NOT_FOUND || result.error === MENU_NOT_FOUND;
        return respondWithError(res, next, result.error, notFound ? 404 : 400);
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  deleteCanteenMenuItem = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const result = await this.adminDeleteMenuItemUseCase.execute(id);
      if (result.isFailure) {
        return respondWithError(res, next, result.error, result.error === MENU_ITEM_NOT_FOUND ? 404 : 400);
      }
      return res.status(200).json({ status: "success", data: null });
    } catch (error) {
      next(error);
    }
  };

  copyWeekCanteenMenu = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { fromWeekStart, toWeekStart } = req.body;
      const result = await this.adminCopyWeekMenuUseCase.execute({
        fromWeekStart: new Date(fromWeekStart),
        toWeekStart: new Date(toWeekStart),
      });
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  getAnnouncements = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.getAdminAnnouncementsUseCase) {
        return res.status(500).json({ status: "error", error: { message: "Announcement repository not initialized" } });
      }
      const result = await this.getAdminAnnouncementsUseCase.execute();
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      const data = result.value.items.map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        content: a.content || a.description,
        titleEn: a.titleEn ?? null,
        contentEn: a.contentEn ?? null,
        imageUrl: a.imageUrl ?? null,
        publishedAt: a.createdAt.toISOString(),
        audienceRoles: a.audienceRoles ?? [],
        audienceClasses: a.audienceClasses ?? [],
        expiresOn: a.expiresOn ?? null,
        expired: a.expired,
      }));
      return res.status(200).json({ status: "success", data, classes: result.value.classes });
    } catch (error) {
      next(error);
    }
  };

  createAnnouncement = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.createAnnouncementUseCase) {
        return res.status(500).json({ status: "error", error: { message: "Announcement repository not initialized" } });
      }
      const { title, category, content, description, imageUrl, titleEn, contentEn, audienceRoles, audienceClasses, expiresOn } = req.body;
      // автор — только владелец токена (маршрут за authMiddleware)
      const authorId = req.user!.userId;
      const result = await this.createAnnouncementUseCase.execute({
        title,
        category,
        content,
        description,
        imageUrl,
        titleEn,
        contentEn,
        audienceRoles,
        audienceClasses,
        expiresOn,
        authorId,
      });
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      setAuditEntityId(res, result.value.id);
      return res.status(201).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  updateAnnouncement = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.updateAnnouncementUseCase) {
        return res.status(500).json({ status: "error", error: { message: "Announcement repository not initialized" } });
      }
      const { id } = req.params;
      const { title, category, content, description, imageUrl, titleEn, contentEn, audienceRoles, audienceClasses, expiresOn } = req.body;
      const result = await this.updateAnnouncementUseCase.execute({
        id,
        title,
        category,
        content,
        description,
        imageUrl,
        titleEn,
        contentEn,
        audienceRoles,
        audienceClasses,
        expiresOn,
      });
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  deleteAnnouncement = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.deleteAnnouncementUseCase) {
        return res.status(500).json({ status: "error", error: { message: "Announcement repository not initialized" } });
      }
      const { id } = req.params;
      const result = await this.deleteAnnouncementUseCase.execute(id);
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      return res.status(200).json({ status: "success", message: "Announcement deleted successfully" });
    } catch (error) {
      next(error);
    }
  };

  importMeshGrades = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { csvData, defaultPeriod, classFilter } = req.body;
      const useCase = new AdminImportMeshGradesUseCase(this.gradeRepo, this.userRepo);
      const result = await useCase.execute({
        csvData,
        defaultPeriod,
        classFilter,
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };

  getBoardingRoster = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const useCase = new GetBoardingRosterUseCase(this.boardingRepo, undefined, this.boardingHours);
      const result = await useCase.execute();

      if (result.isFailure) {
        return next(new Error(result.error));
      }

      return res.status(200).json({ status: "success", data: result.value });
    } catch (error) {
      next(error);
    }
  };
}

/** Роуты админки стоят за authMiddleware и проверкой роли, поэтому req.user определён. */
function actorOf(req: AuthenticatedRequest): Actor {
  return { userId: req.user!.userId, role: req.user!.role };
}

/** Прочие ошибки — сбой хранилища: 500 через errorHandlerMiddleware, текст только в лог. */
function ratingError(error: string | undefined): Error {
  if (error === RATING_NOT_FOUND) return new AppError(RATING_NOT_FOUND, 404, "NOT_FOUND");
  if (error === RATING_CONFLICT) return new AppError(RATING_CONFLICT, 409, "CONFLICT");
  return new Error(error);
}

function userErrorStatus(error: string | undefined): number {
  if (error === ACCOUNT_MANAGEMENT_FORBIDDEN || error === SELF_ACCOUNT_FORBIDDEN) return 403;
  if (error === LAST_SUPERADMIN || error === USER_ROLE_CHANGED || error === USER_EMAIL_TAKEN) return 409;
  if (error === USER_NOT_FOUND) return 404;
  return 400;
}
