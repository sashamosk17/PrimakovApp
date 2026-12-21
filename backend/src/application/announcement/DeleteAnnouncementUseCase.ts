import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { Result } from "../../shared/Result";

export class DeleteAnnouncementUseCase {
  constructor(private readonly announcementRepo: IAnnouncementRepository) {}

  async execute(announcementId: string): Promise<Result<void>> {
    return this.announcementRepo.delete(announcementId);
  }
}
