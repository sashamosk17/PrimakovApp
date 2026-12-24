import { z } from "zod";
import { buildingCode } from "./indoorPackageSchema";
import { floorParamsSchema } from "./readParamsSchemas";

export const floorPlanParamsSchema = z.object({ code: buildingCode, level: floorParamsSchema.shape.floor });

export const mapVersionIdParamsSchema = z.object({ id: z.guid("Invalid map version id") });

export const importMapQuerySchema = z.object({ dryRun: z.enum(["true", "false"]).optional() });

/** Необязательный корпус в `GET /rooms/:number`: номер уникален только в пределах корпуса. */
export const roomQuerySchema = z.object({ building: z.string().max(20).optional() });
