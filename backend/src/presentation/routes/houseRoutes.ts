import { Router } from "express";
import { HouseController } from "../controllers/HouseController";
import { IHouseRepository } from "../../domain/repositories/IHouseRepository";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireRoles } from "../middleware/rbacMiddleware";
import { validate } from "../middleware/validationMiddleware";
import { awardHousePointsSchema } from "../../domain/validation/houseSchemas";
import { asyncHandler } from "../middleware/asyncHandler";
import { createAuditMiddleware } from "../middleware/auditMiddleware";
import { addImportRoutes } from "./excelImport";
import { SheetImport } from "../../application/import/SheetImport";
import { houseImport } from "../../application/house/houseImport";
import { houseImportTemplate } from "../../application/house/houseImportSheet";
import type { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import type { ISpreadsheet } from "../../domain/spreadsheet/ISpreadsheet";

export interface HouseImportDeps {
  audit: IAuditRepository;
  spreadsheet: ISpreadsheet;
}

export function houseRoutes(houseRepository: IHouseRepository, importDeps?: HouseImportDeps): Router {
  const router = Router();
  const controller = new HouseController(houseRepository);

  router.use(authMiddleware);

  // /api/houses/import* (BE-284): пачкой и задним числом — только администрация
  if (importDeps) {
    const { audit, spreadsheet } = importDeps;
    addImportRoutes(router, {
      importer: new SheetImport(spreadsheet, houseImport(houseRepository)),
      templateName: "league-template.xlsx",
      template: () => houseImportTemplate(spreadsheet),
      managers: requireRoles("ADMIN", "SUPERADMIN"),
      audit: [createAuditMiddleware(audit, "/houses")],
    });
  }

  // GET /api/houses/standings
  router.get("/standings", asyncHandler(controller.getStandings));

  // POST /api/houses/award (STAFF — хаус-мастеры, BE-24d; учителя и администраторы)
  router.post(
    "/award",
    requireRoles("STAFF", "TEACHER", "ADMIN", "SUPERADMIN"),
    // RBAC до валидации: ученик не узнаёт формат тела по ответу 400.
    validate(awardHousePointsSchema),
    asyncHandler(controller.awardPoints)
  );

  return router;
}
