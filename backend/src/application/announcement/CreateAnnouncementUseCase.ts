import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { Announcement } from "../../domain/entities/Announcement";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { randomUUID } from "crypto";
import { Role } from "../../shared/types";

export interface CreateAnnouncementInput {
  title: string;
  category: string;
  content: string;
  description?: string;
  authorId: string;
  imageUrl?: string;
  titleEn?: string | null;
  contentEn?: string | null;
  audienceRoles?: Role[];
  audienceClasses?: string[];
  expiresOn?: string | null;
}

export class CreateAnnouncementUseCase {
  constructor(private readonly announcementRepo: IAnnouncementRepository) {}

  async execute(input: CreateAnnouncementInput): Promise<Result<Announcement>> {
    if (!input.title || input.title.trim() === "") {
      return Result.fail("Announcement title is required");
    }
    if (!input.category || input.category.trim() === "") {
      return Result.fail("Announcement category is required");
    }

    const announcement: Announcement = {
      id: randomUUID(),
      title: input.title.trim(),
      category: input.category.trim(),
      content: input.content,
      description: input.description || input.content.slice(0, 150),
      date: new Date(),
      createdAt: new Date(),
      authorId: input.authorId,
      imageUrl: input.imageUrl,
      audienceRoles: input.audienceRoles,
      audienceClasses: input.audienceClasses,
      expiresOn: input.expiresOn ?? undefined,
      titleEn: input.titleEn?.trim() || undefined,
      contentEn: input.contentEn?.trim() || undefined,
    };

    const saveRes = await this.announcementRepo.save(announcement);
    if (saveRes.isFailure) {
      return storageFailure("Failed to save announcement", saveRes.error);
    }

    return Result.ok(announcement);
  }
}
