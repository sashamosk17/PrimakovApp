import { randomUUID } from "crypto";
import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { RateTeacherUseCase, TEACHER_NOT_FOUND } from "../../application/rating/RateTeacherUseCase";
import { AppError } from "../../shared/errors/AppError";
import { GetTeacherRatingsUseCase } from "../../application/rating/GetTeacherRatingsUseCase";
import { Rating } from "../../domain/entities/Rating";
import type { RateTeacherInput } from "../../domain/validation/ratingSchemas";
import { respondWithError } from "./respondWithError";

export class RatingController {
  constructor(
    private readonly rateTeacherUseCase: RateTeacherUseCase,
    private readonly getTeacherRatingsUseCase: GetTeacherRatingsUseCase
  ) {}

  public rateTeacher = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId || "";
      // Тело уже проверено validate(rateTeacherSchema) в ratingRoutes
      const { teacherId, rate, comment } = req.body as RateTeacherInput;

      const rating = new Rating(
        randomUUID(),
        teacherId,
        userId,
        rate,
        new Date(),
        comment || ''
      );

      const result = await this.rateTeacherUseCase.execute(rating);

      if (result.error === TEACHER_NOT_FOUND) {
        return next(new AppError(TEACHER_NOT_FOUND, 404, "NOT_FOUND"));
      }
      // Остальное — сбой хранилища: 500 через errorHandlerMiddleware
      if (result.isFailure) {
        return next(new Error(result.error));
      }

      const saved = result.value;
      return res.status(201).json({
        status: "success",
        data: {
          id: saved.id,
          teacherId: saved.teacherId,
          rate: saved.value,
          comment: saved.comment,
          createdAt: saved.createdAt.toISOString()
        }
      });
    } catch (error) {
      return next(error);
    }
  };

  public getRatings = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { teacherId } = req.query;
      if (!teacherId || typeof teacherId !== 'string') {
        return res.status(400).json({ status: "error", error: { message: "teacherId is required" } });
      }

      const result = await this.getTeacherRatingsUseCase.execute(teacherId);

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      // Автора отзыва здесь нет ни для какой роли; SUPERADMIN видит его в GET /api/admin/ratings (BE-57)
      const ratings = result.value?.map(r => ({
        id: r.id,
        teacherId: r.teacherId,
        rate: r.value,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      })) || [];

      return res.json({ status: "success", data: ratings });
    } catch (error) {
      return next(error);
    }
  };
}
