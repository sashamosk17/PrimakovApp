import { z } from "zod";
import { pathId } from "./adminParamsSchemas";

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);

const questionSchema = z.strictObject({
  kind: z.enum(["RATING", "TEXT"]),
  text: z.string().trim().min(1).max(500),
  textEn: optionalText(500),
});

/** Вопрос пула. */
export const surveyQuestionSchema = questionSchema.extend({ isDefault: z.boolean() });
export type SurveyQuestionInput = z.infer<typeof surveyQuestionSchema>;

export const surveySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(200),
    titleEn: optionalText(200),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    teacherId: z.guid().nullable().default(null),
    subject: z.string().trim().min(1).max(255).nullable().default(null),
    groups: z.array(z.string().trim().min(1).max(50)).max(200).default([]).transform((groups) => [...new Set(groups)]),
    questions: z
      .array(questionSchema)
      .min(1)
      .max(30)
      .refine((questions) => questions.some(({ kind }) => kind === "RATING"), "At least one question with a rating is required"),
  })
  .refine(({ startsOn, endsOn }) => startsOn <= endsOn, { message: "The survey ends before it starts", path: ["endsOn"] })
  .refine(({ teacherId, subject }) => (teacherId === null) === (subject === null), { message: "Choose both the teacher and the subject", path: ["subject"] })
  .refine(({ teacherId, groups }) => teacherId === null || groups.length > 0, { message: "Choose at least one class", path: ["groups"] });

export type SurveyInput = z.infer<typeof surveySchema>;

export const surveyIdParamsSchema = z.object({ id: pathId("survey") });
export const surveyCommentParamsSchema = z.object({ id: pathId("survey"), commentId: pathId("comment") });
export const surveyQuestionIdParamsSchema = z.object({ id: pathId("question") });
export const hideCommentSchema = z.strictObject({ isHidden: z.boolean() });
export const surveyExportQuerySchema = z.strictObject({ lang: z.enum(["ru", "en"]).default("ru") });

/** Ответ — либо оценка (null — «затрудняюсь ответить»), либо текст. */
export const surveyFormSchema = z.strictObject({
  teacherId: z.guid(),
  answers: z
    .array(
      z.union([
        z.strictObject({ questionId: z.guid(), rating: z.number().int().min(1).max(5).nullable() }),
        z.strictObject({ questionId: z.guid(), comment: z.string().trim().max(2000) }),
      ])
    )
    .max(30),
});
