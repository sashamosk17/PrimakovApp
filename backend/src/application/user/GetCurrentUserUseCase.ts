import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { User } from "../../domain/entities/User";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetCurrentUserUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  public async execute(userId: string): Promise<Result<User>> {
    const result = await this.userRepository.findById(userId);

    if (result.isFailure) {
      return storageFailure("Failed to get current user", result.error);
    }

    if (!result.value) {
      return Result.fail("User not found");
    }

    return Result.ok(result.value);
  }
}