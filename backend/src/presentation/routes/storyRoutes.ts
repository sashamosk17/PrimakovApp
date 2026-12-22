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
import { validate, validateParams } from "../middleware/validationMiddleware";
import { createStorySchema, storyIdParamsSchema, updateStorySchema } from "../../domain/validation/storySchemas";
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

  const storyId = validateParams(storyIdParamsSchema);
  const storyManagers = requireRoles("ADMIN", "SUPERADMIN", "TEACHER");

  // Сторис не публичны (BE-34): все маршруты — только с токеном
  router.use(authMiddleware);
  router.get("/", controller.getStories);
  router.post("/:storyId/view", storyId, controller.markAsViewed);

  // Управление — администрация и учителя
  router.post("/", storyManagers, validate(createStorySchema), controller.createStory);
  router.put("/:storyId", storyManagers, storyId, validate(updateStorySchema), controller.updateStory);
  router.delete("/:storyId", storyManagers, storyId, controller.deleteStory);

  return router;
};
