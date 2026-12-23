import { RatingService } from "../../domain/services/RatingService";
import { Rating } from "../../domain/entities/Rating";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";

export const TEACHER_NOT_FOUND = "Teacher not found";
export const TEACHER_LOOKUP_FAILED = "Failed to check teacher";
export const RATING_SAVE_FAILED = "Failed to save rating";

export class RateTeacherUseCase {
  constructor(
    private readonly ratingService: RatingService,
    private readonly userRepository: Pick<IUserRepository, "findById">,
  ) {}

  public async execute(rating: Rating): Promise<Result<Rating>> {
    const teacher = await this.userRepository.findById(rating.teacherId);
    if (teacher.isFailure) {
      return Result.fail(TEACHER_LOOKUP_FAILED);
    }
    // Заблокированный учитель для ученика неотличим от несуществующего
    if (teacher.value?.role !== "TEACHER" || !teacher.value.isActive) {
      return Result.fail(TEACHER_NOT_FOUND);
    }
    const saved = await this.ratingService.rate(rating);
    return saved.isFailure ? Result.fail(RATING_SAVE_FAILED) : saved;
  }
}
