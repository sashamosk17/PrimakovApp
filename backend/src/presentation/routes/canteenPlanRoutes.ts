import { RequestHandler, Router } from "express";
import { ManageCanteenWeeksUseCase } from "../../application/canteen/ManageCanteenWeeksUseCase";
import { ManageMenuPresetsUseCase } from "../../application/canteen/ManageMenuPresetsUseCase";
import { ICanteenPlanRepository } from "../../domain/repositories/ICanteenPlanRepository";
import {
  assignPresetsSchema, canteenWeekSchema, canteenWeeksQuerySchema, menuPresetSchema, presetIdParamsSchema, weekStartParamsSchema,
} from "../../domain/validation/canteenPlanSchemas";
import { CanteenPlanController } from "../controllers/CanteenPlanController";
import { validate, validateParams, validateQuery } from "../middleware/validationMiddleware";

/** `/canteen/presets` и `/canteen/weeks` роутера /admin; `access` — проверка роли и журнал. */
export function addCanteenPlanRoutes(router: Router, access: RequestHandler[], plan: ICanteenPlanRepository): void {
  const controller = new CanteenPlanController(new ManageMenuPresetsUseCase(plan), new ManageCanteenWeeksUseCase(plan));
  const presetId = validateParams(presetIdParamsSchema);

  router.get("/canteen/presets", access, controller.listPresets);
  router.post("/canteen/presets", access, validate(menuPresetSchema), controller.createPreset);
  router.put("/canteen/presets/:id", access, presetId, validate(menuPresetSchema), controller.updatePreset);
  router.delete("/canteen/presets/:id", access, presetId, controller.removePreset);

  router.get("/canteen/weeks", access, validateQuery(canteenWeeksQuerySchema), controller.listWeeks);
  router.post("/canteen/weeks/assign", access, validate(assignPresetsSchema), controller.assign);
  router.put(
    "/canteen/weeks/:weekStart", access, validateParams(weekStartParamsSchema), validate(canteenWeekSchema), controller.saveWeek
  );
}
