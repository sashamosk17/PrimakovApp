import { Role } from "../../shared/types";
import { moscowDateKey } from "../../shared/utils/moscowTime";

export interface Announcement {
  id: string;
  title: string;
  description: string;
  content?: string;
  /** Перевод (BE-276); нет — показывать русский. */
  titleEn?: string;
  contentEn?: string;
  imageUrl?: string;
  date: Date;
  category: "EVENT" | "NEWS" | "MAINTENANCE" | "IMPORTANT" | string;
  createdAt: Date;
  /** null — учётка автора стёрта (BE-68). */
  authorId: string | null;
  /** Кому показывать: роли и классы складываются; оба списка пусты — всем (BE-275). */
  audienceRoles?: Role[];
  audienceClasses?: string[];
  /** Последний день показа `YYYY-MM-DD` по Москве; нет — без срока. */
  expiresOn?: string;
}

export function isExpired(announcement: Pick<Announcement, "expiresOn">, now: Date): boolean {
  return !!announcement.expiresOn && announcement.expiresOn < moscowDateKey(now);
}
