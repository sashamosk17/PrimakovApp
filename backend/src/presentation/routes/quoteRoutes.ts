import { Router } from "express";
import { QuoteController } from "../controllers/QuoteController";
import { GetDailyQuoteUseCase } from "../../application/quote/GetDailyQuoteUseCase";
import { ManageQuotesUseCase } from "../../application/quote/ManageQuotesUseCase";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { createAuditMiddleware } from "../middleware/auditMiddleware";
import { validate, validateParams } from "../middleware/validationMiddleware";
import { quoteIdParamsSchema, quoteSchema } from "../../domain/validation/quoteSchemas";
import type { IQuoteRepository } from "../../domain/repositories/IQuoteRepository";
import type { IAuditRepository } from "../../domain/repositories/IAuditRepository";

/** «Мысль дня» (BE-270): цитату получает каждый, список видит и меняет только администрация. */
export const quoteRoutes = (quoteRepository: IQuoteRepository, auditRepository: IAuditRepository) => {
  const router = Router();
  const controller = new QuoteController(
    new GetDailyQuoteUseCase(quoteRepository),
    new ManageQuotesUseCase(quoteRepository)
  );
  const quoteId = validateParams(quoteIdParamsSchema);

  router.use(authMiddleware);
  router.get("/today", controller.today);

  router.use(requireRoles("ADMIN", "SUPERADMIN"), createAuditMiddleware(auditRepository, "/quotes"));
  router.get("/", controller.list);
  router.post("/", validate(quoteSchema), controller.create);
  router.put("/:id", quoteId, validate(quoteSchema), controller.update);
  router.delete("/:id", quoteId, controller.remove);

  return router;
};
