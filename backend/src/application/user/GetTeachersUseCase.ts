import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { User } from "../../domain/entities/User";
import { storageFailure } from "../../shared/storageFailure";

export class GetTeachersUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  public async execute(): Promise<Result<User[]>> {
    const result = await this.userRepository.findByRole("TEACHER");
    return result.isFailure ? storageFailure("Failed to get teachers", result.error) : result;
  }
}
