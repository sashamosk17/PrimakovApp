import { ISubjectRepository } from "../../domain/repositories/ISubjectRepository";
import { Subject } from "../../domain/entities/Subject";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetTeacherSubjectsUseCase {
  constructor(private readonly subjectRepo: ISubjectRepository) {}

  async execute(teacherId: string): Promise<Result<Subject[]>> {
    if (!teacherId) {
      return Result.fail("Teacher ID is required");
    }
    const found = await this.subjectRepo.getTeacherSubjects(teacherId);
    return found.isFailure ? storageFailure("Failed to get teacher subjects", found.error) : found;
  }
}

