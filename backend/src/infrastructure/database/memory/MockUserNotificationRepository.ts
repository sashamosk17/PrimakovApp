import { randomUUID } from "crypto";
import { NewUserNotification, UserNotification } from "../../../domain/entities/UserNotification";
import {
  IUserNotificationRepository,
  NotificationPage,
  NotificationPageQuery,
} from "../../../domain/repositories/IUserNotificationRepository";
import { Result } from "../../../shared/Result";

type Stored = UserNotification & { dedupeKey?: string };

const withoutKey = ({ dedupeKey: _dedupeKey, ...notification }: Stored): UserNotification => notification;

export class MockUserNotificationRepository implements IUserNotificationRepository {
  /** Новые — в начале. */
  private items: Stored[] = [];

  async saveMany(notifications: NewUserNotification[], createdAt: Date): Promise<Result<number>> {
    let created = 0;
    for (const notification of notifications) {
      const { userId, dedupeKey } = notification;
      if (dedupeKey && this.items.some((i) => i.userId === userId && i.dedupeKey === dedupeKey)) continue;
      this.items = [{ ...notification, id: randomUUID(), createdAt, readAt: null }, ...this.items];
      created++;
    }
    return Result.ok(created);
  }

  async getPage(userId: string, { limit, offset }: NotificationPageQuery): Promise<Result<NotificationPage>> {
    const own = this.items
      .filter((i) => i.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return Result.ok({
      notifications: own.slice(offset, offset + limit).map(withoutKey),
      unreadCount: own.filter((i) => i.readAt === null).length,
    });
  }

  async markRead(id: string, userId: string, readAt: Date): Promise<Result<UserNotification | null>> {
    const item = this.items.find((i) => i.id === id && i.userId === userId);
    if (!item) return Result.ok(null);
    item.readAt ??= readAt;
    return Result.ok(withoutKey(item));
  }

  async markAllRead(userId: string, readAt: Date): Promise<Result<number>> {
    const unread = this.items.filter((i) => i.userId === userId && i.readAt === null);
    for (const item of unread) item.readAt = readAt;
    return Result.ok(unread.length);
  }

  async deleteOlderThan(cutoff: Date): Promise<Result<number>> {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.createdAt >= cutoff);
    return Result.ok(before - this.items.length);
  }
}
