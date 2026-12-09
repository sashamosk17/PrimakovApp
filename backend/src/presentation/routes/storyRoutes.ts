/*
 * Routes for story management endpoints
 */

import { Router } from "express";
import { StoryController } from "../controllers/StoryController";
import { GetStoriesUseCase } from "../../application/story/GetStoriesUseCase";
import { MarkStoryAsViewedUseCase } from "../../application/story/MarkStoryAsViewedUseCase";
import { CreateStoryUseCase } from "../../application/story/CreateStoryUseCase";
import { UpdateStoryUseCase } from "../../application/story/UpdateStoryUseCase";
import { DeleteStoryUseCase } from "../../application/story/DeleteStoryUseCase";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import type { IStoryRepository } from "../../domain/repositories/IStoryRepository";

export const storyRoutes = (storyRepository: IStoryRepository) => {
  const router = Router();
  const getStoriesUseCase = new GetStoriesUseCase(storyRepository);
  const markStoryAsViewedUseCase = new MarkStoryAsViewedUseCase(storyRepository);
  const createStoryUseCase = new CreateStoryUseCase(storyRepository);
  const updateStoryUseCase = new UpdateStoryUseCase(storyRepository);
  const deleteStoryUseCase = new DeleteStoryUseCase(storyRepository);

  const controller = new StoryController(
    getStoriesUseCase,
    markStoryAsViewedUseCase,
    createStoryUseCase,
    updateStoryUseCase,
    deleteStoryUseCase
  );

  const storyManagers = requireRoles("ADMIN", "SUPERADMIN", "TEACHER");

  // Public/Student routes
  router.get("/", controller.getStories);
  router.post("/:storyId/view", authMiddleware, controller.markAsViewed);

  // Admin/Teacher management routes
  router.post("/", authMiddleware, storyManagers, controller.createStory);
  router.put("/:storyId", authMiddleware, storyManagers, controller.updateStory);
  router.delete("/:storyId", authMiddleware, storyManagers, controller.deleteStory);

  return router;
};
