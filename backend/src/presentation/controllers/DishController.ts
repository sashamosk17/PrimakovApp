import { NextFunction, Request, Response } from "express";
import { DISH_NOT_FOUND, ManageDishesUseCase } from "../../application/canteen/ManageDishesUseCase";
import { DISH_NAME_TAKEN } from "../../domain/repositories/IDishRepository";
import { Result } from "../../shared/Result";
import { setAuditEntityId } from "../middleware/auditMiddleware";
import { respondWithError } from "./respondWithError";

const STATUSES: Record<string, number> = { [DISH_NOT_FOUND]: 404, [DISH_NAME_TAKEN]: 409 };

export class DishController {
  constructor(private readonly dishes: ManageDishesUseCase) {}

  list = (_req: Request, res: Response, next: NextFunction) => this.respond(res, next, () => this.dishes.list());

  create = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, async () => {
      const result = await this.dishes.create(req.body);
      if (result.isSuccess) {
        setAuditEntityId(res, result.value.id);
        res.status(201);
      }
      return result;
    });

  update = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.dishes.update(req.params.id, req.body));

  remove = (req: Request, res: Response, next: NextFunction) =>
    this.respond(res, next, () => this.dishes.remove(req.params.id));

  private async respond<T>(res: Response, next: NextFunction, action: () => Promise<Result<T>>) {
    try {
      const result = await action();
      if (result.isFailure) return respondWithError(res, next, result.error, STATUSES[result.error!] ?? 400);
      return res.json({ status: "success", data: result.value ?? {} });
    } catch (error) {
      return next(error);
    }
  }
}
