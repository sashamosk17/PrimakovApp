/* Приём файла музыки истории (BE-268): тело запроса — сам файл. */
import express, { RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import {
  STORAGE_FULL,
  StoryMusicUploadOptions,
  UNSUPPORTED_AUDIO,
  UPLOAD_NOT_CONFIGURED,
  UploadStoryMusicUseCase,
} from "../../application/story/UploadStoryMusicUseCase";
import { MAX_STORY_MUSIC_BYTES } from "../../application/story/storyMusicFiles";
import { AppError } from "../../shared/errors/AppError";
import { asyncHandler } from "../middleware/asyncHandler";
import type { AuthenticatedRequest } from "../types";

const UPLOADS_PER_TEN_MINUTES = 20;

const FAILURES: Record<string, { status: number; code: string }> = {
  [UNSUPPORTED_AUDIO]: { status: 400, code: "UNSUPPORTED_AUDIO" },
  [UPLOAD_NOT_CONFIGURED]: { status: 503, code: "UPLOAD_NOT_CONFIGURED" },
  [STORAGE_FULL]: { status: 507, code: "STORAGE_FULL" },
};

/** Ставить после проверки токена и роли: тело до 10 МБ читается только у тех, кому можно загружать. */
export function storyMusicUpload(options: StoryMusicUploadOptions): RequestHandler[] {
  const useCase = new UploadStoryMusicUseCase(options);
  return [
    rateLimit({
      windowMs: 10 * 60 * 1000,
      max: UPLOADS_PER_TEN_MINUTES,
      keyGenerator: (req) => (req as AuthenticatedRequest).user?.userId ?? "",
      message: {
        status: "error",
        error: { code: "RATE_LIMIT_EXCEEDED", message: "Too many uploads. Please try again later." },
      },
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => process.env.NODE_ENV === "test",
    }),
    express.raw({ type: ["audio/*", "application/octet-stream"], limit: MAX_STORY_MUSIC_BYTES, inflate: false }),
    asyncHandler(async (req, res) => {
      const result = await useCase.execute(Buffer.isBuffer(req.body) ? req.body : undefined);
      if (result.isFailure) {
        const failure = FAILURES[result.error!] ?? { status: 500, code: "INTERNAL_ERROR" };
        throw new AppError(result.error!, failure.status, failure.code);
      }
      res.status(201).json({ status: "success", data: result.value });
    }),
  ];
}
