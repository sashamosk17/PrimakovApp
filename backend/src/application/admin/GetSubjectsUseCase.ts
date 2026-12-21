import { ISubjectRepository } from "../../domain/repositories/ISubjectRepository";
import { Subject } from "../../domain/entities/Subject";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetSubjectsUseCase {
  constructor(private readonly subjectRepo: ISubjectRepository) {}

  async execute(): Promise<Result<Subject[]>> {
    const found = await this.subjectRepo.findAll();
    return found.isFailure ? storageFailure("Failed to get subjects", found.error) : found;
  }
}

