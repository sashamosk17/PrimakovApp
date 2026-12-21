import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export const TEACHER_NOT_FOUND = "Teacher not found";

/** Учитель урока должен существовать: иначе БД отклонит запись общим «Failed to save schedule» (BE-127). */
export async function ensureTeacherExists(userRepo: IUserRepository, teacherId: string): Promise<Result<void>> {
  const found = await userRepo.findById(teacherId);
  if (found.isFailure) {
    return storageFailure("Failed to check lesson teacher", found.error);
  }
  return found.value ? Result.ok() : Result.fail(TEACHER_NOT_FOUND);
}
