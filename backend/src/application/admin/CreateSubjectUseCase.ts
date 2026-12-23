import { randomUUID } from "crypto";
import { ISubjectRepository, SUBJECT_EXISTS } from "../../domain/repositories/ISubjectRepository";
import { Subject } from "../../domain/entities/Subject";
import { Result } from "../../shared/Result";
import { repositoryFailure } from "../../shared/storageFailure";

export interface CreateSubjectInput {
  name: string;
  description?: string;
}

export class CreateSubjectUseCase {
  constructor(private readonly subjectRepo: ISubjectRepository) {}

  async execute(input: CreateSubjectInput): Promise<Result<Subject>> {
    const trimmed = input.name?.trim();
    if (!trimmed) {
      return Result.fail("Subject name cannot be empty");
    }

    const subject = new Subject(
      randomUUID(),
      trimmed,
      input.description?.trim(),
      new Date(),
      new Date()
    );

    const created = await this.subjectRepo.create(subject);
    return created.isFailure ? repositoryFailure("Failed to create subject", created.error, [SUBJECT_EXISTS]) : created;
  }
}

