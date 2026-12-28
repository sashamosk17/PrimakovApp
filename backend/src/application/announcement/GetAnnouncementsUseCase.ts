import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { Announcement } from "../../domain/entities/Announcement";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { AnnouncementViewer, visibleAnnouncements } from "./visibleAnnouncements";

export class GetAnnouncementsUseCase {
  constructor(
    private readonly announcementRepository: IAnnouncementRepository,
    private readonly userRepository: IUserRepository
  ) {}

  public async execute(viewer: AnnouncementViewer): Promise<Result<Announcement[]>> {
    const result = await this.announcementRepository.getAll();
    if (result.isFailure) return storageFailure("Failed to get announcements", result.error);
    return visibleAnnouncements(result.value, viewer, this.userRepository);
  }
}
