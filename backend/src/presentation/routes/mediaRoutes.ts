/*
 * Раздача загруженных файлов (BE-268). Без токена: плеер приложения и тег <audio> его не присылают,
 * доступ по ссылке со случайным именем, как к внешним картинкам историй.
 */
import { RequestHandler, Router } from "express";
import rateLimit from "express-rate-limit";
import { DISH_PHOTO_FILE_NAME } from "../../application/canteen/UploadDishPhotoUseCase";
import { STORY_MUSIC_FILE_NAME } from "../../application/story/storyMusicFiles";

/** Свой потолок: за одним адресом вся школа, а плеер берёт файл несколькими Range-запросами. */
const MEDIA_MAX_PER_MINUTE = 1500;

/** Каталоги файлов на диске. */
export interface MediaDirs {
  stories: string;
  dishes: string;
}

export const mediaRoutes = (dirs: MediaDirs) => {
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

  const serve = (root: string, allowedName: RegExp): RequestHandler => (req, res, next) => {
    const { file } = req.params;
    if (!allowedName.test(file)) return next();
    // Панель в разработке открыта с другого origin и показывает файл
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.sendFile(file, { root, maxAge: "1d" }, (error) => {
      if (error && !res.headersSent) next();
    });
  };

  router.get("/stories/:file", serve(dirs.stories, STORY_MUSIC_FILE_NAME));
  router.get("/dishes/:file", serve(dirs.dishes, DISH_PHOTO_FILE_NAME));

  // Иначе несуществующий файл достанется SPA-заглушке панели с кодом 200
  router.use((_req, res) => {
    res.status(404).json({ status: "error", error: { code: "NOT_FOUND", message: "File not found" } });
  });

  return router;
};
