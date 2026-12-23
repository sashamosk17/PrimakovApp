import { NotificationType } from "./UserNotification";

export interface NotificationPreferencesChanges {
  pushEnabled?: boolean;
  deadlineNotifications?: boolean;
  scheduleNotifications?: boolean;
  announcementNotifications?: boolean;
}

export class NotificationPreferences {
  constructor(
    public readonly userId: string,
    public pushEnabled: boolean = true,
    public deadlineNotifications: boolean = true,
    public scheduleNotifications: boolean = true,
    public announcementNotifications: boolean = true,
    public updatedAt: Date = new Date()
  ) {}

  public update(props: NotificationPreferencesChanges): void {
    if (props.pushEnabled !== undefined) this.pushEnabled = props.pushEnabled;
    if (props.deadlineNotifications !== undefined) this.deadlineNotifications = props.deadlineNotifications;
    if (props.scheduleNotifications !== undefined) this.scheduleNotifications = props.scheduleNotifications;
    if (props.announcementNotifications !== undefined) this.announcementNotifications = props.announcementNotifications;
    this.updatedAt = new Date();
  }

  /**
   * Попадает ли тип в список уведомлений (BE-176). `pushEnabled` — только об отправке на устройство,
   * для решений по выезду отдельной настройки нет.
   */
  public allows(type: NotificationType): boolean {
    if (type === "DEADLINE_ALERT") return this.deadlineNotifications;
    if (type === "SCHEDULE_CHANGE") return this.scheduleNotifications;
    return true;
  }

  public toJSON() {
    return {
      userId: this.userId,
      pushEnabled: this.pushEnabled,
      deadlineNotifications: this.deadlineNotifications,
      scheduleNotifications: this.scheduleNotifications,
      announcementNotifications: this.announcementNotifications,
      updatedAt: this.updatedAt.toISOString(),
    };
  }
}

