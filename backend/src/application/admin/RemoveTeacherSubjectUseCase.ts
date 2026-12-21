import { ISubjectRepository } from "../../domain/repositories/ISubjectRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface RemoveTeacherSubjectInput {
  teacherId: string;
  subjectId: string;
}

export class RemoveTeacherSubjectUseCase {
  constructor(private readonly subjectRepo: ISubjectRepository) {}

  async execute(input: RemoveTeacherSubjectInput): Promise<Result<void>> {
    if (!input.teacherId || !input.subjectId) {
      return Result.fail("Teacher ID and Subject ID are required");
    }
    const removed = await this.subjectRepo.removeTeacherSubject(input.teacherId, input.subjectId);
    return removed.isFailure ? storageFailure("Failed to remove teacher subject", removed.error) : removed;
  }
}

