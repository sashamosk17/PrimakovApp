import { Announcement, isExpired } from "../../domain/entities/Announcement";
import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface AdminAnnouncements {
  items: (Announcement & { expired: boolean })[];
  /** Классы, в которых есть ученики, — варианты аудитории в панели. */
  classes: string[];
}

export class GetAdminAnnouncementsUseCase {
  constructor(
    private readonly announcements: IAnnouncementRepository,
    private readonly users: IUserRepository
  ) {}

  async execute(now: Date = new Date()): Promise<Result<AdminAnnouncements>> {
    const all = await this.announcements.getAll();
    if (all.isFailure) return storageFailure("Failed to get announcements", all.error);
    const students = await this.users.findByRole("STUDENT");
    if (students.isFailure) return storageFailure("Failed to get classes", students.error);

    const names = students.value.map((s) => s.groupName?.trim()).filter((name): name is string => !!name);
    return Result.ok({
      items: all.value.map((a) => ({ ...a, expired: isExpired(a, now) })),
      classes: [...new Set(names)].sort((a, b) => a.localeCompare(b, "ru", { numeric: true })),
    });
  }
}
