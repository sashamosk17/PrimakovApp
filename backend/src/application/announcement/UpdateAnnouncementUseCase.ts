import { IAnnouncementRepository } from "../../domain/repositories/IAnnouncementRepository";
import { Announcement } from "../../domain/entities/Announcement";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { Role } from "../../shared/types";

export interface UpdateAnnouncementInput {
  id: string;
  title?: string;
  category?: string;
  content?: string;
  description?: string;
  imageUrl?: string;
  titleEn?: string | null;
  contentEn?: string | null;
  audienceRoles?: Role[];
  audienceClasses?: string[];
  /** null — снять срок. */
  expiresOn?: string | null;
}

export class UpdateAnnouncementUseCase {
  constructor(private readonly announcementRepo: IAnnouncementRepository) {}

  async execute(input: UpdateAnnouncementInput): Promise<Result<Announcement>> {
    if (!input.id) {
      return Result.fail("Announcement ID is required");
    }

    const existingRes = await this.announcementRepo.getById(input.id);
    if (existingRes.isFailure) {
      return storageFailure("Failed to load announcement", existingRes.error);
    }
    if (!existingRes.value) {
      return Result.fail(`Announcement with ID ${input.id} not found`);
    }

    const announcement = existingRes.value;

    if (input.title !== undefined) {
      if (input.title.trim().length === 0) {
        return Result.fail("Title cannot be empty");
      }
      announcement.title = input.title.trim();
    }

    if (input.category !== undefined) {
      if (input.category.trim().length === 0) {
        return Result.fail("Category cannot be empty");
      }
      announcement.category = input.category.trim();
    }

    if (input.content !== undefined) {
      announcement.content = input.content;
      announcement.description = input.description || input.content.slice(0, 150);
    }

    if (input.titleEn !== undefined) announcement.titleEn = input.titleEn?.trim() || undefined;
    if (input.contentEn !== undefined) announcement.contentEn = input.contentEn?.trim() || undefined;

    if (input.imageUrl !== undefined) {
      announcement.imageUrl = input.imageUrl;
    }

    if (input.audienceRoles !== undefined) announcement.audienceRoles = input.audienceRoles;
    if (input.audienceClasses !== undefined) announcement.audienceClasses = input.audienceClasses;
    if (input.expiresOn !== undefined) announcement.expiresOn = input.expiresOn ?? undefined;

    const saveRes = await this.announcementRepo.save(announcement);
    if (saveRes.isFailure) {
      return storageFailure("Failed to update announcement", saveRes.error);
    }

    return Result.ok(announcement);
  }
}

