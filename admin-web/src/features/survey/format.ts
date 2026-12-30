import type { Survey } from "../../types";

export const localText = (ru: string, en: string | null, language: string) => (language === "en" && en) || ru;

type Target = Pick<Survey, "teacherName" | "subject" | "groups">;
/** О ком опрос. */
export const targetName = ({ teacherName }: Target, t: (key: string) => string) => teacherName ?? t("surveys.allTeachers");
export const targetSubject = ({ subject }: Target, t: (key: string) => string) => subject ?? t("surveys.allSubjects");
export const audience = ({ groups }: Target, t: (key: string) => string) =>
  `${t("surveys.audience")}: ${groups.join(", ") || t("surveys.allGroups").toLowerCase()}`;

const day = (date: string) => date.split("-").reverse().join(".");
export const period = ({ startsOn, endsOn }: Pick<Survey, "startsOn" | "endsOn">) => `${day(startsOn)} – ${day(endsOn)}`;
