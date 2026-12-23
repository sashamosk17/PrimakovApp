import { ASSIGNMENT_TARGET_NOT_FOUND, ISubjectRepository } from "../../domain/repositories/ISubjectRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure } from "../../shared/storageFailure";
import { ensureActiveTeacher, TEACHER_NOT_FOUND } from "./teacherExists";

export interface AssignTeacherSubjectInput {
  teacherId: string;
  subjectId: string;
}

export class AssignTeacherSubjectUseCase {
  constructor(
    private readonly subjectRepo: ISubjectRepository,
    private readonly userRepo: IUserRepository
  ) {}

  async execute(input: AssignTeacherSubjectInput): Promise<Result<void>> {
    if (!input.teacherId) {
      return Result.fail("Teacher ID is required");
    }
    if (!input.subjectId) {
      return Result.fail("Subject ID is required");
    }
    const teacher = await ensureActiveTeacher(this.userRepo, input.teacherId);
    if (teacher.isFailure) {
      return Result.fail(teacher.error === TEACHER_NOT_FOUND ? ASSIGNMENT_TARGET_NOT_FOUND : (teacher.error as string));
    }
    const assigned = await this.subjectRepo.assignTeacherSubject(input.teacherId, input.subjectId);
    return assigned.isFailure
      ? repositoryFailure("Failed to assign teacher to subject", assigned.error, [ASSIGNMENT_TARGET_NOT_FOUND])
      : assigned;
  }
}

