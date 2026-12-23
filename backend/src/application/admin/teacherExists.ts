import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export const TEACHER_NOT_FOUND = "Teacher not found";
export const NOT_A_TEACHER = "User is not a teacher";
export const TEACHER_INACTIVE = "Teacher account is inactive";

/**
 * Предмет, урок и замену можно назначить только активному учителю (BE-170).
 * Проверка до записи: иначе неизвестного учителя БД отклонит общей ошибкой (BE-127).
 */
export async function ensureActiveTeacher(userRepo: IUserRepository, teacherId: string): Promise<Result<void>> {
  const found = await userRepo.findById(teacherId);
  if (found.isFailure) {
    return storageFailure("Failed to check teacher", found.error);
  }
  const user = found.value;
  if (!user) return Result.fail(TEACHER_NOT_FOUND);
  if (!user.isTeacher()) return Result.fail(NOT_A_TEACHER);
  return user.isActive ? Result.ok() : Result.fail(TEACHER_INACTIVE);
}
