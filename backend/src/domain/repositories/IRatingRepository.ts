import { Rating } from "../entities/Rating";
import { Result } from "../../shared/Result";

/** Отзыва с таким id нет. */
export const RATING_NOT_FOUND = "Rating not found";
/** Отзыв изменён или удалён после чтения (не совпала версия). */
export const RATING_CONFLICT = "Rating was modified by another process. Please retry.";

export interface IRatingRepository {
  getByTeacher(teacherId: string): Promise<Result<Rating[]>>;
  save(rating: Rating): Promise<Result<void>>;
  update(rating: Rating): Promise<Result<void>>;
  getAll(): Promise<Result<Rating[]>>;
  getById(id: string): Promise<Result<Rating | null>>;
  delete(id: string): Promise<Result<void>>;
  /** Удаляет отзывы, созданные раньше `cutoff`; возвращает число удалённых. */
  deleteOlderThan(cutoff: Date): Promise<Result<number>>;
}
