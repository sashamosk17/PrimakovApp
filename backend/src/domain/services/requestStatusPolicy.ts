import { RequestStatus } from "../repositories/IRequestRepository";

/** COMPLETED и CANCELLED окончательные: закрытая заявка не переоткрывается. */
const ALLOWED_TRANSITIONS: Readonly<Record<RequestStatus, readonly RequestStatus[]>> = {
  PENDING: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  IN_PROGRESS: ["PENDING", "COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

/** Тот же статус — не переход: у заявки можно изменить остальные поля. */
export function isStatusTransitionAllowed(from: RequestStatus, to: RequestStatus): boolean {
  return from === to || ALLOWED_TRANSITIONS[from].includes(to);
}
