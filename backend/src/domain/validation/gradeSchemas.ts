import { z } from "zod";

/**
 * Непустых строк в одном импорте МЭШ плюс одна на заголовок (есть он или нет —
 * use case распознаёт его по словам, здесь лимит приблизительный).
 * 1000 строк кириллицы укладываются в лимит тела JSON (1 МБ, `JSON_BODY_LIMIT`).
 */
export const IMPORT_MAX_ROWS = 1000;

/** Символов в CSV; кириллица — до 200 КБ, в лимит тела 1 МБ укладывается (BE-35). */
export const MAX_IMPORT_CSV_LENGTH = 100_000;

/** Как колонки `grades.period VARCHAR(100)` и `subject_name VARCHAR(255)`. */
export const MAX_GRADE_PERIOD_LENGTH = 100;
export const MAX_GRADE_SUBJECT_LENGTH = 255;

/** `grades.weight NUMERIC(3,1) CHECK (weight > 0)`; веса МЭШ — 1, 1.5, 2. */
export const MAX_GRADE_WEIGHT = 10;
/** Меньший вес колонка округлит до 0 и нарушит CHECK — откатится весь импорт (BE-203). */
export const MIN_GRADE_WEIGHT = 0.05;

/** Оценок в одной строке CSV и во всём импорте: одна строка «5 5 5…» не должна давать десятки тысяч записей. */
export const MAX_GRADES_PER_ROW = 50;
export const MAX_GRADES_PER_IMPORT = 10_000;

/** Короче — ФИО в строке CSV не указано. */
export const MIN_STUDENT_NAME_LENGTH = 2;

const countNonEmptyLines = (text: string): number =>
  text.split(/\r?\n/).filter((line) => line.trim().length > 0).length;

/**
 * Тело `POST /admin/grades/import` — как шлёт
 * admin-web (`ImportMeshGradesModal.tsx`). Поля строк CSV проверяет use case:
 * строка с неверными полями попадает в `errors`, а не валит весь импорт.
 */
export const importMeshGradesSchema = z
  .object({
    csvData: z
      .string()
      .max(MAX_IMPORT_CSV_LENGTH, "csvData too large")
      .refine((value) => value.trim().length > 0, "csvData cannot be empty")
      .refine(
        (value) => countNonEmptyLines(value) <= IMPORT_MAX_ROWS + 1,
        `csvData must contain at most ${IMPORT_MAX_ROWS} rows`
      ),
    defaultPeriod: z
      .string()
      .max(MAX_GRADE_PERIOD_LENGTH, "defaultPeriod too long")
      .refine((value) => value.trim().length > 0, "defaultPeriod cannot be empty")
      .optional(),
    classFilter: z.string().max(50, "classFilter too long").optional(),
  })
  .strict();
