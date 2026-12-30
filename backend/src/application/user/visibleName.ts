import { User } from "../../domain/entities/User";
import { Viewer, canSeePrivateContacts } from "./contactVisibility";

export interface VisibleName {
  firstName: string;
  lastName: string;
  middleName?: string;
  /** «Фамилия Имя Отчество». */
  fullName: string;
}

/** Отчество сотрудника видят все, ученика — только он сам и администрация (BE-304). */
export function visibleName(user: User, viewer: Viewer): VisibleName {
  const { firstName, lastName } = user;
  if (user.isStudent() && !canSeePrivateContacts(viewer, user.id)) {
    return { firstName, lastName, fullName: `${lastName} ${firstName}` };
  }
  return { firstName, lastName, middleName: user.middleName, fullName: user.fullName };
}
