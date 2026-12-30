import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "../types";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { CampusZone } from "../../domain/value-objects/CampusZone";
import { LeaveRequestsQuery, MyLeaveRequestsQuery } from "../../domain/validation/boardingSchemas";
import { BoardingCheckInUseCase } from "../../application/boarding/BoardingCheckInUseCase";
import { GetStudentBoardingStatusUseCase } from "../../application/boarding/GetStudentBoardingStatusUseCase";
import {
  CreateWeekendLeaveRequestUseCase,
  LEAVE_OVERLAPS,
  LEAVE_PENDING_LIMIT,
} from "../../application/boarding/CreateWeekendLeaveRequestUseCase";
import { BoardingHours } from "../../application/boarding/curfewClock";
import { GetBoardingRosterUseCase } from "../../application/boarding/GetBoardingRosterUseCase";
import { GetMyLeaveRequestsUseCase } from "../../application/boarding/GetMyLeaveRequestsUseCase";
import { GetLeaveRequestsUseCase } from "../../application/boarding/GetLeaveRequestsUseCase";
import {
  UpdateLeaveRequestStatusUseCase,
  LEAVE_REQUEST_NOT_FOUND,
  LEAVE_REQUEST_OWN,
} from "../../application/boarding/UpdateLeaveRequestStatusUseCase";
import { NotifyLeaveDecisionUseCase } from "../../application/notification/NotifyLeaveDecisionUseCase";
import { AppError } from "../../shared/errors/AppError";
import { respondWithError } from "./respondWithError";

const LEAVE_DECISION_ERROR_STATUS: Record<string, number> = {
  [LEAVE_REQUEST_NOT_FOUND]: 404,
  [LEAVE_REQUEST_OWN]: 403,
};

export interface BoardingSettings {
  hours?: BoardingHours;
  /** Не задана — отметки получают помету UNKNOWN. */
  campus?: CampusZone;
}

export class BoardingController {
  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly auditRepository?: IAuditRepository,
    private readonly settings: BoardingSettings = {},
    private readonly notifyLeaveDecision?: NotifyLeaveDecisionUseCase
  ) {}

  checkIn = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const studentId = req.user?.userId;
    if (!studentId) {
      return res.status(401).json({
        status: "error",
        error: { message: "Unauthorized" },
      });
    }

    const { notes, latitude, longitude } = req.body;
    const useCase = new BoardingCheckInUseCase(this.boardingRepository, this.settings.campus);
    const result = await useCase.execute({
      studentId,
      notes,
      latitude,
      longitude,
    });

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value.toJSON(),
    });
  };

  getMyStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const studentId = req.user?.userId;
    if (!studentId) {
      return res.status(401).json({
        status: "error",
        error: { message: "Unauthorized" },
      });
    }

    const useCase = new GetStudentBoardingStatusUseCase(this.boardingRepository);
    const result = await useCase.execute({ studentId });

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: {
        lastCheckIn: result.value.lastCheckIn?.toJSON() || null,
        activeLeave: result.value.activeLeave?.toJSON() || null,
        recentCheckIns: (result.value.recentCheckIns || []).map((c) => c.toJSON()),
      },
    });
  };

  createLeaveRequest = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const studentId = req.user?.userId;
    if (!studentId) {
      return res.status(401).json({
        status: "error",
        error: { message: "Unauthorized" },
      });
    }

    const { departureDate, returnDate, transportType, guardianConfirmed } = req.body;
    const useCase = new CreateWeekendLeaveRequestUseCase(this.boardingRepository);
    const result = await useCase.execute({
      studentId,
      departureDate,
      returnDate,
      transportType,
      guardianConfirmed,
    });

    if (result.isFailure) {
      if (result.error === LEAVE_PENDING_LIMIT) {
        return next(new AppError(LEAVE_PENDING_LIMIT, 409, "LEAVE_PENDING_LIMIT"));
      }
      return respondWithError(res, next, result.error, result.error === LEAVE_OVERLAPS ? 409 : 400);
    }

    return res.json({
      status: "success",
      data: result.value.toJSON(),
    });
  };

  getMyLeaveRequests = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Разобрано validateQuery(myLeaveRequestsQuerySchema) в роуте
    const { limit } = req.query as unknown as MyLeaveRequestsQuery;
    const useCase = new GetMyLeaveRequestsUseCase(this.boardingRepository);
    const result = await useCase.execute({ studentId: req.user!.userId, limit });

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getRoster = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const useCase = new GetBoardingRosterUseCase(this.boardingRepository, undefined, this.settings.hours);
    const result = await useCase.execute();

    // Входных данных нет, неудача — только сбой хранилища: 500 через errorHandlerMiddleware
    if (result.isFailure) {
      return next(new Error(result.error));
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getLeaveRequests = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Разобрано validateQuery(leaveRequestsQuerySchema) в роуте
    const query = req.query as unknown as LeaveRequestsQuery;
    const useCase = new GetLeaveRequestsUseCase(this.boardingRepository);
    const result = await useCase.execute(query);

    if (result.isFailure) {
      return next(new Error(result.error));
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  updateLeaveRequestStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { id } = req.params;
    const { status } = req.body;
    const useCase = new UpdateLeaveRequestStatusUseCase(
      this.boardingRepository,
      this.auditRepository,
      undefined,
      this.notifyLeaveDecision
    );
    const result = await useCase.execute({
      requestId: id,
      status,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      ipAddress: req.ip,
    });

    if (result.isFailure) {
      return respondWithError(res, next, result.error, LEAVE_DECISION_ERROR_STATUS[result.error ?? ""] ?? 400);
    }

    return res.json({
      status: "success",
      message: `Leave request ${status.toLowerCase()} successfully`,
    });
  };
}

