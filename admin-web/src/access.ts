// Что доступно роли в панели (BE-76). Права проверяет backend — здесь только выбор экранов и маршрутов.
// Без runtime-импортов: модуль тестируется node --test напрямую.
const PANEL_ROLES: readonly string[] = ["ADMIN", "SUPERADMIN", "STAFF"];

export function canSignIn(role: string | undefined): boolean {
  return role !== undefined && PANEL_ROLES.includes(role);
}

/** STAFF видит в панели только очередь заявок: остальной /admin/* отвечает ему 403. */
export function isRequestsOnly(role: string | undefined): boolean {
  return role === "STAFF";
}

export function requestsListPath(role: string | undefined): string {
  return isRequestsOnly(role) ? "/requests/active" : "/admin/requests";
}

export interface RequestChange {
  status: string;
  notes?: string;
  /** null — снять исполнителя */
  assigneeId?: string | null;
}

export function requestUpdateCall(
  role: string | undefined,
  id: string,
  change: RequestChange
): { url: string; body: RequestChange } {
  if (isRequestsOnly(role)) {
    const { status, notes } = change;
    return { url: `/requests/${id}/status`, body: { status, notes } };
  }
  return { url: `/admin/requests/${id}`, body: change };
}
