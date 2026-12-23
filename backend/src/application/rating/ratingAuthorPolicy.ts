import { Rating } from "../../domain/entities/Rating";
import { Role } from "../../shared/types";

const HIDDEN_AUTHOR_LABEL = "Аноним";

/**
 * Отзыв для админки: автора видит только SUPERADMIN (BE-57).
 * Остальным вместо `userId` — подпись `userName`: без неё admin-web берёт имя из `userId` и падает.
 */
export function toModeratedRating(rating: Rating, viewerRole: Role) {
  const { userId, ...review } = rating.toJSON();
  return viewerRole === "SUPERADMIN" ? { ...review, userId } : { ...review, userName: HIDDEN_AUTHOR_LABEL };
}
