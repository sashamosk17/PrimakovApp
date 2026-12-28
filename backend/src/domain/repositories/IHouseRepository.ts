import { HousePointTransaction } from "../entities/HousePointTransaction";

export interface HouseStanding {
  house: string;
  totalPoints: number;
  rank: number;
}

/** Такое же начисление того же человека внутри этого окна — повторная отправка, а не новое (BE-156). */
export const HOUSE_AWARD_REPEAT_WINDOW_MS = 60_000;

/**
 * CREATED — записано; DUPLICATE — такое же начисление уже есть внутри HOUSE_AWARD_REPEAT_WINDOW_MS;
 * INVALID_STUDENT — ученик не активный STUDENT этого Дома. В двух последних случаях ничего не записано.
 */
export type HouseAwardOutcome = "CREATED" | "DUPLICATE" | "INVALID_STUDENT";

export interface HouseStudent {
  id: string;
  email: string;
  house: string;
}

export interface IHouseRepository {
  /** Активные ученики с Домом: пользовательский репозиторий колонку house не читает (BE-101). */
  getStudents(): Promise<HouseStudent[]>;
  getHouseStandings(): Promise<HouseStanding[]>;
  /** Проверяет ученика и повтор и записывает начисление атомарно. */
  addPoints(transaction: HousePointTransaction): Promise<HouseAwardOutcome>;
  getRecentTransactions(limit: number): Promise<HousePointTransaction[]>;
}

