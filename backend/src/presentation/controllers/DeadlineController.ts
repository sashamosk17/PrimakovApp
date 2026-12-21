import { randomUUID } from "crypto";
import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { CreateDeadlineUseCase } from "../../application/deadline/CreateDeadlineUseCase";
import { GetUserDeadlinesUseCase } from "../../application/deadline/GetUserDeadlinesUseCase";
import { CompleteDeadlineUseCase } from "../../application/deadline/CompleteDeadlineUseCase";
import { ProcessDeadlineNotificationsUseCase } from "../../application/deadline/ProcessDeadlineNotificationsUseCase";
import type { IDeadlineRepository } from "../../domain/repositories/IDeadlineRepository";
import { Deadline } from "../../domain/entities/Deadline";
import type { CompleteDeadlineInput, CreateDeadlineInput } from "../../domain/validation/deadlineSchemas";
import { DeadlineStatus } from "../../domain/value-objects/DeadlineStatus";
import {
  DEADLINE_CREATE_FAILED,
  DEADLINE_LIST_FAILED,
  DEADLINE_NOT_FOUND,
  DEADLINE_UPDATE_FAILED,
} from "../../domain/services/DeadlineService";

export class DeadlineController {
  constructor(
    private readonly createDeadlineUseCase: CreateDeadlineUseCase,
    private readonly getUserDeadlinesUseCase: GetUserDeadlinesUseCase,
    private readonly completeDeadlineUseCase: CompleteDeadlineUseCase,
    private readonly deadlineRepository: IDeadlineRepository,
    private readonly processDeadlineNotificationsUseCase?: ProcessDeadlineNotificationsUseCase
  ) {}

  public getDeadlines = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // Идентичность — только из JWT (роут защищён authMiddleware)
      const userId = req.user!.userId;
      const result = await this.getUserDeadlinesUseCase.execute(userId);
      if (result.isFailure) {
        return next(new Error(DEADLINE_LIST_FAILED));
      }
      return res.json({ status: "success", data: result.value });
    } catch (error) {
      return next(error);
    }
  };

  public createDeadline = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { title, description, dueDate, subject } = req.body as CreateDeadlineInput;
      const deadline = new Deadline(
        randomUUID(),
        title,
        description ?? "", // необязательно в Zod, колонка NOT NULL (BE-134)
        dueDate,
        userId,
        DeadlineStatus.PENDING,
        new Date(),
        undefined,
        undefined,
        subject
      );
      const result = await this.createDeadlineUseCase.execute(deadline);
      // Тело уже проверено Zod: отказать может только хранилище
      if (result.isFailure) {
        return next(new Error(DEADLINE_CREATE_FAILED));
      }
      return res.status(201).json({ status: "success", data: deadline });
    } catch (error) {
      return next(error);
    }
  };

  public completeDeadline = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { deadlineId } = req.params;
      const { status } = req.body as CompleteDeadlineInput;
      const result = await this.completeDeadlineUseCase.executeById(deadlineId, req.user!.userId, status);
      if (result.isFailure) {
        if (result.error === DEADLINE_NOT_FOUND) {
          return res.status(404).json({ status: "error", error: { message: DEADLINE_NOT_FOUND } });
        }
        // Сбой хранилища — 500 через errorHandlerMiddleware, а не ошибка клиента
        if (result.error === DEADLINE_UPDATE_FAILED) {
          return next(new Error(DEADLINE_UPDATE_FAILED));
        }
        return res.status(400).json({ status: "error", error: { message: result.error } });
      }
      return res.json({ status: "success", data: result.value });
    } catch (error) {
      return next(error);
    }
  };

  public checkAlerts = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!this.processDeadlineNotificationsUseCase) {
        return res.status(501).json({
          status: "error",
          error: { message: "Notification service not configured" },
        });
      }
      const refTime = req.body?.referenceTime ? new Date(req.body.referenceTime) : new Date();
      const result = await this.processDeadlineNotificationsUseCase.execute({ referenceTime: refTime });
      if (result.isFailure) {
        return res.status(400).json({ status: "error", error: { message: result.error } });
      }
      return res.json({ status: "success", data: result.value });
    } catch (error) {
      return next(error);
    }
  };
}
