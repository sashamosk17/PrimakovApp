/** Общее для загрузки и очистки файлов музыки (BE-268). */

/** Путь, по которому сервер отдаёт файл музыки. */
export const STORY_MUSIC_PATH = "/media/stories";
/** Имя, которое даёт сервер: UUID и расширение. Другие имена не отдаются. */
export const STORY_MUSIC_FILE_NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp3|m4a)$/;
export const MAX_STORY_MUSIC_BYTES = 10 * 1024 * 1024;
/** Потолок на все файлы вместе: загрузки не должны занять диск, на котором лежит база. */
export const DEFAULT_STORY_MUSIC_QUOTA_BYTES = 500 * 1024 * 1024;
