import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class DeleteAnnouncementUseCase {
  constructor(private readonly announcementRepo: IAnnouncementRepository) {}

  async execute(announcementId: string): Promise<Result<void>> {
    const deleted = await this.announcementRepo.delete(announcementId);
    return deleted.isFailure ? storageFailure("Failed to delete announcement", deleted.error) : deleted;
  }
}
