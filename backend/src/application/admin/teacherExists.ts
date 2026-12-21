import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";

export const TEACHER_NOT_FOUND = "Teacher not found";
export const TEACHER_CHECK_FAILED = "Failed to check teacher";

/** Учитель урока должен существовать: иначе БД отклонит запись общим «Failed to save schedule» (BE-127). */
export async function ensureTeacherExists(userRepo: IUserRepository, teacherId: string): Promise<Result<void>> {
  const found = await userRepo.findById(teacherId);
  if (found.isFailure) {
    console.error("Failed to check lesson teacher:", teacherId, found.error);
    return Result.fail(TEACHER_CHECK_FAILED);
  }
  return found.value ? Result.ok() : Result.fail(TEACHER_NOT_FOUND);
}
