/*
 * Use case for retrieving announcements by category
 */

import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { Announcement } from "../../domain/entities/Announcement";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { AnnouncementViewer, visibleAnnouncements } from "./visibleAnnouncements";

export class GetAnnouncementByCategoryUseCase {
  constructor(
    private readonly announcementRepository: IAnnouncementRepository,
    private readonly userRepository: IUserRepository
  ) {}

  public async execute(category: string, viewer: AnnouncementViewer): Promise<Result<Announcement[]>> {
    const result = await this.announcementRepository.getByCategory(category);
    if (result.isFailure) return storageFailure("Failed to get announcements by category", result.error);
    return visibleAnnouncements(result.value, viewer, this.userRepository);
  }
}
