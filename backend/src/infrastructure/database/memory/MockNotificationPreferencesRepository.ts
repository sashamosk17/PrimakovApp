import { INotificationRepository } from "../../../domain/repositories/INotificationRepository";
import { NotificationPreferences, NotificationPreferencesChanges } from "../../../domain/entities/NotificationPreferences";
import { Result } from "../../../shared/Result";

export class MockNotificationPreferencesRepository implements INotificationRepository {
  private prefs: Map<string, NotificationPreferences> = new Map();

  async findByUserId(userId: string): Promise<Result<NotificationPreferences>> {
    let userPref = this.prefs.get(userId);
    if (!userPref) {
      userPref = new NotificationPreferences(userId);
      this.prefs.set(userId, userPref);
    }
    return Result.ok(userPref);
  }

  async findByUserIds(userIds: string[]): Promise<Result<NotificationPreferences[]>> {
    const ids = userIds.map((id) => id.toLowerCase());
    return Result.ok([...this.prefs.values()].filter((p) => ids.includes(p.userId.toLowerCase())));
  }

  async update(userId: string, changes: NotificationPreferencesChanges): Promise<Result<NotificationPreferences>> {
    const { value: current } = await this.findByUserId(userId);
    current.update(changes);
    return Result.ok(current);
  }
}
