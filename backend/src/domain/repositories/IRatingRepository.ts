import { Rating } from "../entities/Rating";
import { Result } from "../../shared/Result";

/** Отзыва с таким id нет. */
export const RATING_NOT_FOUND = "Rating not found";
/** Отзыв изменён или удалён после чтения (не совпала версия). */
export const RATING_CONFLICT = "Rating was modified by another process. Please retry.";

export interface IRatingRepository {
  getByTeacher(teacherId: string): Promise<Result<Rating[]>>;
  /**
   * Сохраняет отзыв и возвращает его таким, каким он лежит в хранилище: повторная оценка того же учителя
   * обновляет прежний отзыв, сохраняя его id, дату создания и статус (BE-163).
   */
  save(rating: Rating): Promise<Result<Rating>>;
  update(rating: Rating): Promise<Result<void>>;
  getAll(): Promise<Result<Rating[]>>;
  getById(id: string): Promise<Result<Rating | null>>;
  delete(id: string): Promise<Result<void>>;
  /** Удаляет отзывы, созданные раньше `cutoff`; возвращает число удалённых. */
  deleteOlderThan(cutoff: Date): Promise<Result<number>>;
}
