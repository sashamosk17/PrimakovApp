import { Announcement, isExpired } from "../../domain/entities/Announcement";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { normalizeName } from "../../infrastructure/database/normalizedName";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { Role } from "../../shared/types";

export interface AnnouncementViewer {
  userId: string;
  role: Role;
}

/** Объявления, которые зрителю положено видеть сейчас. Класс берётся из учётки и только у ученика. */
export async function visibleAnnouncements(
  announcements: Announcement[],
  viewer: AnnouncementViewer,
  users: IUserRepository,
  now: Date = new Date()
): Promise<Result<Announcement[]>> {
  const current = announcements.filter((a) => !isExpired(a, now));
  let group = "";
  if (viewer.role === "STUDENT" && current.some((a) => a.audienceClasses?.length)) {
    const account = await users.findById(viewer.userId);
    if (account.isFailure) return storageFailure("Failed to load viewer", account.error);
    group = normalizeName(account.value?.groupName);
  }

  return Result.ok(
    current.filter(({ audienceRoles = [], audienceClasses = [] }) =>
      (!audienceRoles.length && !audienceClasses.length) ||
      audienceRoles.includes(viewer.role) ||
      (!!group && audienceClasses.some((name) => normalizeName(name) === group))
    )
  );
}
