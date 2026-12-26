/**
 * StoryController
 * Handles HTTP requests for story management
 */

import { Request, Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { GetStoriesUseCase } from "../../application/story/GetStoriesUseCase";
import { MarkStoryAsViewedUseCase } from "../../application/story/MarkStoryAsViewedUseCase";
import { CreateStoryUseCase } from "../../application/story/CreateStoryUseCase";
import { UpdateStoryUseCase } from "../../application/story/UpdateStoryUseCase";
import { DeleteStoryUseCase } from "../../application/story/DeleteStoryUseCase";
import { SetStoryLikeUseCase } from "../../application/story/SetStoryLikeUseCase";
import { GetStoryLikesUseCase } from "../../application/story/GetStoryLikesUseCase";
import { StoryActor, STORY_FORBIDDEN, STORY_NOT_FOUND } from "../../application/story/storyPolicy";
import { toStoryView } from "../../application/story/storyView";
import { setAuditEntityId } from "../middleware/auditMiddleware";
import { respondWithError } from "./respondWithError";

/** Все роуты — за authMiddleware: действующее лицо только из токена. */
const actorOf = (req: Request): StoryActor => {
  const { userId, role } = (req as AuthenticatedRequest).user!;
  return { userId, role };
};

const storyErrorStatus = (error: string | undefined): number => {
  if (error === STORY_FORBIDDEN) return 403;
  if (error === STORY_NOT_FOUND) return 404;
  return 400;
};

export class StoryController {
  constructor(
    private readonly getStoriesUseCase: GetStoriesUseCase,
    private readonly markStoryAsViewedUseCase: MarkStoryAsViewedUseCase,
    private readonly createStoryUseCase: CreateStoryUseCase,
    private readonly updateStoryUseCase: UpdateStoryUseCase,
    private readonly deleteStoryUseCase: DeleteStoryUseCase,
    private readonly setStoryLikeUseCase: SetStoryLikeUseCase,
    private readonly getStoryLikesUseCase: GetStoryLikesUseCase
  ) {}

  public getStories = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.getStoriesUseCase.execute();
      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      const viewer = actorOf(req);
      return res.json({ status: "success", data: result.value.map((story) => toStoryView(story, viewer)) });
    } catch (error) {
      return next(error);
    }
  };

  public markAsViewed = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { storyId } = req.params;
      // Роут за authMiddleware: просмотр записывается только на владельца токена
      const userId = (req as AuthenticatedRequest).user!.userId;
      const result = await this.markStoryAsViewedUseCase.execute(storyId, userId);
      if (result.isFailure) {
        return respondWithError(res, next, result.error, storyErrorStatus(result.error));
      }
      return res.json({ status: "success", data: {} });
    } catch (error) {
      return next(error);
    }
  };

  public like = (req: Request, res: Response, next: NextFunction) => this.setLike(req, res, next, true);

  public unlike = (req: Request, res: Response, next: NextFunction) => this.setLike(req, res, next, false);

  private async setLike(req: Request, res: Response, next: NextFunction, liked: boolean) {
    try {
      const result = await this.setStoryLikeUseCase.execute(req.params.storyId, actorOf(req).userId, liked);
      if (result.isFailure) {
        return respondWithError(res, next, result.error, storyErrorStatus(result.error));
      }
      return res.json({ status: "success", data: { liked } });
    } catch (error) {
      return next(error);
    }
  }

  public getLikes = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.getStoryLikesUseCase.execute(req.params.storyId);
      if (result.isFailure) {
        return respondWithError(res, next, result.error, storyErrorStatus(result.error));
      }
      return res.json({ status: "success", data: result.value });
    } catch (error) {
      return next(error);
    }
  };

  public createStory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { title, description, imageUrl, videoUrl, musicUrl, linkUrl, linkText, expiresInDays } = req.body;
      const result = await this.createStoryUseCase.execute({
        title,
        description,
        imageUrl,
        videoUrl,
        musicUrl,
        linkUrl,
        linkText,
        expiresInDays,
        author: actorOf(req).userId,
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error);
      }
      setAuditEntityId(res, result.value.id);
      return res.status(201).json({ status: "success", data: toStoryView(result.value, actorOf(req)) });
    } catch (error) {
      return next(error);
    }
  };

  public updateStory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { storyId } = req.params;
      const { title, description, imageUrl, videoUrl, musicUrl, linkUrl, linkText, expiresInDays } = req.body;
      const result = await this.updateStoryUseCase.execute({
        id: storyId,
        actor: actorOf(req),
        title,
        description,
        imageUrl,
        videoUrl,
        musicUrl,
        linkUrl,
        linkText,
        expiresInDays,
      });

      if (result.isFailure) {
        return respondWithError(res, next, result.error, storyErrorStatus(result.error));
      }
      return res.json({ status: "success", data: toStoryView(result.value, actorOf(req)) });
    } catch (error) {
      return next(error);
    }
  };

  public deleteStory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { storyId } = req.params;
      const result = await this.deleteStoryUseCase.execute(storyId, actorOf(req));
      if (result.isFailure) {
        return respondWithError(res, next, result.error, storyErrorStatus(result.error));
      }
      return res.json({ status: "success", data: {} });
    } catch (error) {
      return next(error);
    }
  };
}
