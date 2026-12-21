import { ASSIGNMENT_TARGET_NOT_FOUND, ISubjectRepository } from "../../domain/repositories/ISubjectRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure } from "../../shared/storageFailure";

export interface AssignTeacherSubjectInput {
  teacherId: string;
  subjectId: string;
}

export class AssignTeacherSubjectUseCase {
  constructor(private readonly subjectRepo: ISubjectRepository) {}

  async execute(input: AssignTeacherSubjectInput): Promise<Result<void>> {
    if (!input.teacherId) {
      return Result.fail("Teacher ID is required");
    }
    if (!input.subjectId) {
      return Result.fail("Subject ID is required");
    }
    const assigned = await this.subjectRepo.assignTeacherSubject(input.teacherId, input.subjectId);
    return assigned.isFailure
      ? repositoryFailure("Failed to assign teacher to subject", assigned.error, [ASSIGNMENT_TARGET_NOT_FOUND])
      : assigned;
  }
}

