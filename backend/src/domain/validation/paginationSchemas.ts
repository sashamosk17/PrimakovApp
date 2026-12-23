import { z } from "zod";

/** Дальше листать незачем, а без предела OFFSET не помещается в BIGINT. */
export const OFFSET_MAX = 1_000_000;

/** Целое из строки query: `10abc` и пустое значение отклоняются. */
export const integerParam = (min: number, max: number) =>
  z.string().regex(/^\d+$/, "Must be an integer").transform(Number).pipe(z.number().min(min).max(max));
