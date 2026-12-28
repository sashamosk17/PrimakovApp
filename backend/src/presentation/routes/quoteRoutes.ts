import { Router } from "express";
import { QuoteController } from "../controllers/QuoteController";
import { GetDailyQuoteUseCase } from "../../application/quote/GetDailyQuoteUseCase";
import { ManageQuotesUseCase } from "../../application/quote/ManageQuotesUseCase";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { createAuditMiddleware } from "../middleware/auditMiddleware";
import { addImportRoutes } from "./excelImport";
import { SheetImport } from "../../application/import/SheetImport";
import { quoteImport } from "../../application/quote/quoteImport";
import { quoteImportTemplate } from "../../application/quote/quoteImportSheet";
import type { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";
import { validate, validateParams } from "../middleware/validationMiddleware";
import { quoteIdParamsSchema, quoteSchema } from "../../domain/validation/quoteSchemas";
import type { IQuoteRepository } from "../../domain/repositories/IQuoteRepository";
import type { IAuditRepository } from "../../domain/repositories/IAuditRepository";

/** «Мысль дня» (BE-270): цитату получает каждый, список видит и меняет только администрация. */
export const quoteRoutes = (
  quoteRepository: IQuoteRepository,
  auditRepository: IAuditRepository,
  spreadsheet?: ISpreadsheet
) => {
  const router = Router();
  const controller = new QuoteController(
    new GetDailyQuoteUseCase(quoteRepository),
    new ManageQuotesUseCase(quoteRepository)
  );
  const quoteId = validateParams(quoteIdParamsSchema);

  router.use(authMiddleware);
  router.get("/today", controller.today);

  const managers = requireRoles("ADMIN", "SUPERADMIN");
  const audit = createAuditMiddleware(auditRepository, "/quotes");
  // До общей проверки ниже: предпросмотр не должен попадать в журнал
  if (spreadsheet) {
    addImportRoutes(router, {
      importer: new SheetImport(spreadsheet, quoteImport(quoteRepository)),
      templateName: "quotes-template.xlsx",
      template: () => quoteImportTemplate(spreadsheet),
      managers,
      audit: [audit],
    });
  }

  router.use(managers, audit);
  router.get("/", controller.list);
  router.post("/", validate(quoteSchema), controller.create);
  router.put("/:id", quoteId, validate(quoteSchema), controller.update);
  router.delete("/:id", quoteId, controller.remove);

  return router;
};
