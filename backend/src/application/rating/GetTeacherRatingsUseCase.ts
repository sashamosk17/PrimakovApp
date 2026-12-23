import { RatingService } from "../../domain/services/RatingService";
import { Rating } from "../../domain/entities/Rating";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetTeacherRatingsUseCase {
  constructor(private readonly ratingService: RatingService) {}

  /** Только опубликованные отзывы: скрытые и ожидающие модерации видны лишь в админке. */
  public async execute(teacherId: string): Promise<Result<Rating[]>> {
    const result = await this.ratingService.getTeacherRatings(teacherId);
    if (result.isFailure) {
      return storageFailure("Failed to get teacher ratings", result.error);
    }
    return Result.ok(result.value.filter((rating) => rating.status === "APPROVED"));
  }
}
