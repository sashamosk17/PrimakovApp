import { ISubjectRepository, SUBJECT_NOT_FOUND } from "../../domain/repositories/ISubjectRepository";
import { Result } from "../../shared/Result";
import { repositoryFailure } from "../../shared/storageFailure";

export class DeleteSubjectUseCase {
  constructor(private readonly subjectRepo: ISubjectRepository) {}

  async execute(id: string): Promise<Result<void>> {
    if (!id) {
      return Result.fail("Subject ID is required");
    }
    const deleted = await this.subjectRepo.delete(id);
    return deleted.isFailure ? repositoryFailure("Failed to delete subject", deleted.error, [SUBJECT_NOT_FOUND]) : deleted;
  }
}

