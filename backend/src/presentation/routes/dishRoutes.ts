import { RequestHandler, Router } from "express";
import { ManageDishesUseCase } from "../../application/canteen/ManageDishesUseCase";
import { DishPhotoUploadOptions } from "../../application/canteen/UploadDishPhotoUseCase";
import { IDishRepository } from "../../domain/repositories/IDishRepository";
import { dishIdParamsSchema } from "../../domain/validation/adminParamsSchemas";
import { dishSchema } from "../../domain/validation/dishSchemas";
import { DishController } from "../controllers/DishController";
import { validate, validateParams } from "../middleware/validationMiddleware";
import { dishPhotoUpload } from "./dishPhotoUpload";

export interface DishRoutes {
  /** Проверка роли и журнал: на каждом маршруте, у роутера /admin общая проверка строже. */
  access: RequestHandler[];
  dishes: IDishRepository;
  photos?: DishPhotoUploadOptions;
}

/** Список блюд столовой (BE-290): `/canteen/dishes` роутера /admin. */
export function addDishRoutes(router: Router, { access, dishes, photos }: DishRoutes): void {
  const controller = new DishController(new ManageDishesUseCase(dishes));
  const dishId = validateParams(dishIdParamsSchema);

  router.get("/canteen/dishes", access, controller.list);
  router.post("/canteen/dishes", access, validate(dishSchema), controller.create);
  if (photos) router.post("/canteen/dishes/photo", access, dishPhotoUpload(photos));
  router.put("/canteen/dishes/:id", access, dishId, validate(dishSchema), controller.update);
  router.delete("/canteen/dishes/:id", access, dishId, controller.remove);
}
