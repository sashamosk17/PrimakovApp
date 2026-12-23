import { IRatingRepository, RATING_NOT_FOUND } from "../../domain/repositories/IRatingRepository";
import { Rating, RatingStatus } from "../../domain/entities/Rating";
import { Result } from "../../shared/Result";

export interface ModerateRatingInput {
  ratingId: string;
  status: RatingStatus;
}

export class ModerateRatingUseCase {
  constructor(private readonly ratingRepo: IRatingRepository) {}

  async execute(input: ModerateRatingInput): Promise<Result<Rating>> {
    const found = await this.ratingRepo.getById(input.ratingId);
    if (found.isFailure) {
      return Result.fail(found.error || "Failed to get rating");
    }

    const rating = found.value;
    if (!rating) {
      return Result.fail(RATING_NOT_FOUND);
    }

    rating.moderate(input.status);

    const updateRes = await this.ratingRepo.update(rating);
    if (updateRes.isFailure) {
      return Result.fail(updateRes.error || "Failed to update rating");
    }

    return Result.ok(rating);
  }
}
