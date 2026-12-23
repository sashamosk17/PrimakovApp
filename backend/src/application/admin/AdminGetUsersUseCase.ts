import { IUserRepository, UserFilter, PaginatedUsers } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class AdminGetUsersUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(filter: UserFilter): Promise<Result<PaginatedUsers>> {
    if (this.userRepo.findAll) {
      const found = await this.userRepo.findAll(filter);
      return found.isFailure ? storageFailure("Failed to list users", found.error) : found;
    }

    // Fallback if findAll is not implemented
    const studentsRes = await this.userRepo.findByRole("STUDENT");
    const teachersRes = await this.userRepo.findByRole("TEACHER");
    if (studentsRes.isFailure || teachersRes.isFailure) {
      return storageFailure("Failed to list users", studentsRes.error ?? teachersRes.error);
    }
    const allUsers = [...studentsRes.value, ...teachersRes.value];

    const total = allUsers.length;
    const page = filter.page || 1;
    const limit = filter.limit || 20;

    return Result.ok({
      users: allUsers.slice((page - 1) * limit, page * limit),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    });
  }
}

