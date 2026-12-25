import { z } from "zod";
import { addDaysToDateKey } from "../../shared/utils/moscowTime";
import { calendarDate } from "./calendarDate";
import { buildingCode } from "./indoorPackageSchema";
import { floorParamsSchema } from "./readParamsSchemas";

export const floorPlanParamsSchema = z.object({ code: buildingCode, level: floorParamsSchema.shape.floor });

export const mapVersionIdParamsSchema = z.object({ id: z.guid("Invalid map version id") });

export const importMapQuerySchema = z.object({ dryRun: z.enum(["true", "false"]).optional() });

export const rollbackMapQuerySchema = z.object({ allowReopen: z.enum(["true", "false"]).optional() });

/** Необязательный корпус в `GET /rooms/:number`: номер уникален только в пределах корпуса. */
export const roomQuerySchema = z.object({ building: z.string().max(20).optional() });

export const roomScheduleParamsSchema = z.object({ id: z.guid("Invalid room id") });

const ROOM_SCHEDULE_MAX_DAYS = 14;

/** Дни по календарю гимназии, оба включительно. */
export const roomScheduleQuerySchema = z
  .object({ from: calendarDate, to: calendarDate })
  .refine(({ from, to }) => from <= to && to < addDaysToDateKey(from, ROOM_SCHEDULE_MAX_DAYS), "Period must be 1 to 14 days");
