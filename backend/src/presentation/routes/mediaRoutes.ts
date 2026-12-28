/*
 * Раздача загруженных файлов (BE-268). Без токена: плеер приложения и тег <audio> его не присылают,
 * доступ по ссылке со случайным именем, как к внешним картинкам историй.
 */
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { STORY_MUSIC_FILE_NAME } from "../../application/story/storyMusicFiles";

/** Свой потолок: за одним адресом вся школа, а плеер берёт файл несколькими Range-запросами. */
const MEDIA_MAX_PER_MINUTE = 1500;

export const mediaRoutes = (storyMusicDir: string) => {
  const router = Router();
  router.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: MEDIA_MAX_PER_MINUTE,
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => process.env.NODE_ENV === "test",
    })
  );

  router.get("/stories/:file", (req, res, next) => {
    const { file } = req.params;
    if (!STORY_MUSIC_FILE_NAME.test(file)) return next();
    // Панель в разработке открыта с другого origin и проигрывает файл для проверки
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.sendFile(file, { root: storyMusicDir, maxAge: "1d" }, (error) => {
      if (error && !res.headersSent) next();
    });
  });

  // Иначе несуществующий файл достанется SPA-заглушке панели с кодом 200
  router.use((_req, res) => {
    res.status(404).json({ status: "error", error: { code: "NOT_FOUND", message: "File not found" } });
  });

  return router;
};
