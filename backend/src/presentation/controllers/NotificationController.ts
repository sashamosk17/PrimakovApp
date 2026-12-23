import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "../types";
import { GetNotificationsUseCase } from "../../application/notification/GetNotificationsUseCase";
import { MarkNotificationsReadUseCase } from "../../application/notification/MarkNotificationsReadUseCase";
import { UserNotification } from "../../domain/entities/UserNotification";
import { NotificationListQuery } from "../../domain/validation/notificationSchemas";
import { respondWithError } from "./respondWithError";

const URGENT_HOURS = 2;

/** Поля и типы — как у `FormattedNotification` во Flutter. */
function toView({ id, type, title, body, data, createdAt, readAt }: UserNotification) {
  const hoursRemaining = typeof data.hoursRemaining === "number" ? data.hoursRemaining : null;
  return {
    id,
    type,
    title,
    body,
    priority: hoursRemaining !== null && hoursRemaining <= URGENT_HOURS ? "urgent" : "normal",
    hoursRemaining,
    receivedAt: createdAt.toISOString(),
    payload: { ...data, type },
    isRead: readAt !== null,
  };
}

/** Владелец — всегда `req.user`: чужие уведомления не видны и не меняются ни одной ролью. */
export class NotificationController {
  constructor(
    private readonly getNotifications: GetNotificationsUseCase,
    private readonly markRead: MarkNotificationsReadUseCase
  ) {}

  public list = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Разобрано validateQuery(notificationListQuerySchema) в роуте
    const { limit, offset } = req.query as unknown as NotificationListQuery;
    const result = await this.getNotifications.execute(req.user!.userId, { limit, offset });
    if (result.isFailure) return respondWithError(res, next, result.error);
    const { notifications, unreadCount } = result.value;
    return res.json({ status: "success", data: { notifications: notifications.map(toView), unreadCount } });
  };

  public markOneRead = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const result = await this.markRead.one(req.params.notificationId, req.user!.userId);
    if (result.isFailure) return respondWithError(res, next, result.error, 404);
    return res.json({ status: "success", data: toView(result.value) });
  };

  public markAllRead = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const result = await this.markRead.all(req.user!.userId);
    if (result.isFailure) return respondWithError(res, next, result.error);
    return res.json({ status: "success", data: { updatedCount: result.value } });
  };
}
