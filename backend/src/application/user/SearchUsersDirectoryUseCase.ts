import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { Role } from "../../shared/types";
import { Viewer, applyContactVisibility } from "./contactVisibility";
import { storageFailure } from "../../shared/storageFailure";

export const DIRECTORY_DEFAULT_LIMIT = 50;
export const DIRECTORY_MAX_LIMIT = 100;

/** Целое в [min, max]; NaN, дроби и мусор заменяются значением по умолчанию. */
function clampInt(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export interface SearchDirectoryInput {
  query?: string;
  role?: Role;
  groupName?: string;
  page?: number;
  limit?: number;
  viewer: Viewer;
}

export interface DirectoryUserDTO {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: Role;
  groupName?: string;
  /** Само фото — GET /users/:id/avatar (BE-254). */
  hasAvatar: boolean;
  birthDate?: string;
  phone?: string;
  telegram?: string;
  isActive: boolean;
  isBirthdayToday?: boolean;
}

export interface SearchDirectoryResultDTO {
  users: DirectoryUserDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class SearchUsersDirectoryUseCase {
  constructor(private readonly userRepository: IUserRepository) {}

  public async execute(input: SearchDirectoryInput): Promise<Result<SearchDirectoryResultDTO>> {
    try {
      if (!this.userRepository.findAll) {
        return Result.fail("Directory search is not supported by repository");
      }

      const paginatedResult = await this.userRepository.findAll({
        search: input.query,
        role: input.role,
        groupName: input.groupName,
        page: clampInt(input.page, 1, Number.MAX_SAFE_INTEGER, 1),
        limit: clampInt(input.limit, 1, DIRECTORY_MAX_LIMIT, DIRECTORY_DEFAULT_LIMIT),
        isActive: true,
      });

      if (paginatedResult.isFailure || !paginatedResult.value) {
        return storageFailure("Failed to search directory", paginatedResult.error);
      }

      const { users, total, page, limit, totalPages } = paginatedResult.value;

      const today = new Date();
      const currentMonth = today.getMonth() + 1;
      const currentDay = today.getDate();

      const formattedUsers: DirectoryUserDTO[] = users.map((u) => {
        let isBirthdayToday = false;
        if (u.birthDate) {
          const parts = u.birthDate.split("-");
          if (parts.length >= 3) {
            const m = parseInt(parts[1], 10);
            const d = parseInt(parts[2], 10);
            if (m === currentMonth && d === currentDay) {
              isBirthdayToday = true;
            }
          }
        }

        const dto: DirectoryUserDTO = {
          id: u.id,
          email: u.email.value,
          firstName: u.firstName,
          lastName: u.lastName,
          fullName: `${u.lastName} ${u.firstName}`,
          role: u.role,
          groupName: u.groupName,
          hasAvatar: u.hasAvatar,
          birthDate: u.birthDate,
          phone: u.phone,
          telegram: u.telegram,
          isActive: u.isActive,
          isBirthdayToday,
        };
        return applyContactVisibility(dto, input.viewer, u.id) as DirectoryUserDTO;
      });

      return Result.ok({
        users: formattedUsers,
        total,
        page,
        limit,
        totalPages,
      });
    } catch (error) {
      return storageFailure("Error in SearchUsersDirectoryUseCase", error);
    }
  }
}

