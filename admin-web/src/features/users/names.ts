import type { User } from "../../types";

/** «Фамилия Имя Отчество»; отчества может не быть. */
export const formalName = (user: Pick<User, "lastName" | "firstName" | "middleName">): string =>
  [user.lastName, user.firstName, user.middleName].filter(Boolean).join(" ");
