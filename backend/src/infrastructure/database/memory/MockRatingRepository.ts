import { IRatingRepository, RATING_CONFLICT, RATING_NOT_FOUND } from "../../../domain/repositories/IRatingRepository";
import { Rating } from "../../../domain/entities/Rating";
import { Result } from "../../../shared/Result";

/** Копия: как строка из БД, она не связана с хранилищем. */
function copyOf(rating: Rating, changes: Partial<Rating> = {}): Rating {
  const r = { ...rating, ...changes };
  return new Rating(r.id, r.teacherId, r.userId, r.value, r.createdAt, r.comment, r.updatedAt, r.version, r.ipHash, r.status);
}

/** Копии отзывов, свежие первыми (ORDER BY created_at DESC). */
function newestFirst(ratings: Rating[]): Rating[] {
  return ratings.map((r) => copyOf(r)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export class MockRatingRepository implements IRatingRepository {
  private ratings: Rating[] = [];

  constructor(initial?: Rating[]) {
    if (initial) {
      this.ratings = initial.map((r) => copyOf(r));
    } else {
      this.initializeTestData();
    }
  }

  private initializeTestData(): void {
    const now = new Date();
    this.ratings.push(
      new Rating("rating-1", "teacher-1", "user-1", 9, now, "Отличный преподаватель!"),
      new Rating("rating-2", "teacher-1", "user-2", 10, now, "Очень понятно объясняет материал"),
      new Rating("rating-3", "teacher-2", "user-1", 8, now, "Хорошие уроки"),
      new Rating("rating-4", "teacher-2", "user-3", 9, now, "Интересные задания")
    );
  }

  async getByTeacher(teacherId: string): Promise<Result<Rating[]>> {
    return Result.ok(newestFirst(this.ratings.filter((r) => r.teacherId === teacherId)));
  }

  async getAll(): Promise<Result<Rating[]>> {
    return Result.ok(newestFirst(this.ratings));
  }

  /** ON CONFLICT (user_id, teacher_id): повторная оценка меняет балл и текст, но не id, дату и статус. */
  async save(rating: Rating): Promise<Result<Rating>> {
    const index = this.ratings.findIndex((r) => r.userId === rating.userId && r.teacherId === rating.teacherId);
    if (index < 0) {
      this.ratings.push(copyOf(rating));
      return Result.ok(copyOf(rating));
    }
    const stored = this.ratings[index];
    this.ratings[index] = copyOf(stored, {
      value: rating.value,
      comment: rating.comment,
      version: stored.version + 1,
      updatedAt: rating.updatedAt,
    });
    return Result.ok(copyOf(this.ratings[index]));
  }

  async update(rating: Rating): Promise<Result<void>> {
    const index = this.ratings.findIndex((r) => r.id === rating.id && r.version === rating.version);
    if (index < 0) {
      return Result.fail(RATING_CONFLICT);
    }
    this.ratings[index] = copyOf(this.ratings[index], {
      value: rating.value,
      comment: rating.comment,
      ipHash: rating.ipHash,
      status: rating.status,
      version: rating.version + 1,
      updatedAt: new Date(),
    });
    return Result.ok();
  }

  async getById(id: string): Promise<Result<Rating | null>> {
    const r = this.ratings.find((item) => item.id === id);
    return Result.ok(r ? copyOf(r) : null);
  }

  async delete(id: string): Promise<Result<void>> {
    const index = this.ratings.findIndex((item) => item.id === id);
    if (index < 0) {
      return Result.fail(RATING_NOT_FOUND);
    }
    this.ratings.splice(index, 1);
    return Result.ok();
  }

  async deleteOlderThan(cutoff: Date): Promise<Result<number>> {
    const before = this.ratings.length;
    this.ratings = this.ratings.filter((r) => r.createdAt.getTime() >= cutoff.getTime());
    return Result.ok(before - this.ratings.length);
  }
}
