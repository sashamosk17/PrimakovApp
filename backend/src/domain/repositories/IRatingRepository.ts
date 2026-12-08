import { Rating } from "../entities/Rating";
import { Result } from "../../shared/Result";

export interface IRatingRepository {
  getByTeacher(teacherId: string): Promise<Result<Rating[]>>;
  save(rating: Rating): Promise<Result<void>>;
  update(rating: Rating): Promise<Result<void>>;
  getAll?(): Promise<Result<Rating[]>>;
  getById?(id: string): Promise<Result<Rating | null>>;
  delete?(id: string): Promise<Result<void>>;
  /** Удаляет отзывы, созданные раньше `cutoff`; возвращает число удалённых. */
  deleteOlderThan(cutoff: Date): Promise<Result<number>>;
}
