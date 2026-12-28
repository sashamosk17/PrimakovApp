import type { Survey } from "../../types";

export const localText = (ru: string, en: string | null, language: string) => (language === "en" && en) || ru;

const day = (date: string) => date.split("-").reverse().join(".");
export const period = ({ startsOn, endsOn }: Pick<Survey, "startsOn" | "endsOn">) => `${day(startsOn)} – ${day(endsOn)}`;
