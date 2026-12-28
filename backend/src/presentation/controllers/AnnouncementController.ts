/*
 * Handles HTTP requests for announcement management
 */

import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { GetAnnouncementsUseCase } from "../../application/announcement/GetAnnouncementsUseCase";
import { GetAnnouncementByCategoryUseCase } from "../../application/announcement/GetAnnouncementByCategoryUseCase";
import { respondWithError } from "./respondWithError";

export class AnnouncementController {
  constructor(
    private readonly getAnnouncementsUseCase: GetAnnouncementsUseCase,
    private readonly getAnnouncementByCategoryUseCase: GetAnnouncementByCategoryUseCase
  ) {}

  public getAnnouncements = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await this.getAnnouncementsUseCase.execute(req.user!);
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      // Map to Flutter-compatible format (keep full content so client can display and expand without truncation)
      const announcements = result.value?.map(a => {
        const fullContent = a.content || a.description || '';
        return {
          id: a.id,
          title: a.title,
          content: fullContent,
          description: a.description || fullContent,
          titleEn: a.titleEn,
          contentEn: a.contentEn,
          createdAt: a.createdAt.toISOString(),
        };
      }) || [];

      return res.json({ status: "success", data: announcements });
    } catch (error) {
      return next(error);
    }
  };

  public getByCategory = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const category = (req.params.category || req.query.category) as string;
      if (!category || typeof category !== "string") {
        return res.status(400).json({
          status: "error",
          error: { message: "Category parameter is required" },
        });
      }

      const result = await this.getAnnouncementByCategoryUseCase.execute(category, req.user!);
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }

      // Map to Flutter-compatible format (keep full content so client can display and expand without truncation)
      const announcements = result.value?.map(a => {
        const fullContent = a.content || a.description || '';
        return {
          id: a.id,
          title: a.title,
          content: fullContent,
          description: a.description || fullContent,
          titleEn: a.titleEn,
          contentEn: a.contentEn,
          createdAt: a.createdAt.toISOString(),
        };
      }) || [];

      return res.json({ status: "success", data: announcements });
    } catch (error) {
      return next(error);
    }
  };
}
