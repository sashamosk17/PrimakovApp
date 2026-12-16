import { randomUUID } from "crypto";
import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import {
  RateTeacherUseCase,
  TEACHER_LOOKUP_FAILED,
  TEACHER_NOT_FOUND,
} from "../../application/rating/RateTeacherUseCase";
import { AppError } from "../../shared/errors/AppError";
import { GetTeacherRatingsUseCase } from "../../application/rating/GetTeacherRatingsUseCase";
import { Rating } from "../../domain/entities/Rating";
import type { RateTeacherInput } from "../../domain/validation/ratingSchemas";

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
      if (result.error === TEACHER_LOOKUP_FAILED) {
        return next(new Error(TEACHER_LOOKUP_FAILED));
      }
      if (result.isFailure) {
        return res.status(400).json({ status: "error", error: { message: result.error } });
      }

      return res.status(201).json({
        status: "success",
        data: {
          id: rating.id,
          teacherId: rating.teacherId,
          rate: rating.value,
          comment: rating.comment,
          createdAt: rating.createdAt.toISOString()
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
        return res.status(400).json({ status: "error", error: { message: result.error } });
      }

      // Автор оценки не раскрывается никому (анонимность отзывов, до FB-01 — docs/features.md §3.5)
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
