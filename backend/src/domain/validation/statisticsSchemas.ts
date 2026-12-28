import { z } from "zod";

const MAX_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

const filter = {
  from: z.iso.date(),
  to: z.iso.date(),
  groupId: z.string().trim().min(1).max(50).optional(),
  subject: z.string().trim().min(1).max(255).optional(),
};
type Period = { from: string; to: string };
const isOrdered = ({ from, to }: Period) => from <= to;
const isShort = ({ from, to }: Period) => Date.parse(to) - Date.parse(from) < MAX_DAYS * DAY_MS;

export const statisticsQuerySchema = z
  .strictObject(filter)
  .refine(isOrdered, "from must not be later than to")
  .refine(isShort, `The period must not exceed ${MAX_DAYS} days`);

export const statisticsExportQuerySchema = z
  .strictObject({ ...filter, lang: z.enum(["ru", "en"]).default("ru"), format: z.enum(["xlsx", "pdf"]).default("xlsx") })
  .refine(isOrdered, "from must not be later than to")
  .refine(isShort, `The period must not exceed ${MAX_DAYS} days`);
