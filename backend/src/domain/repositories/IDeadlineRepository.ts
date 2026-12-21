import { Deadline } from "../entities/Deadline";
import { Result } from "../../shared/Result";

export const DEADLINE_NOT_FOUND = "Deadline not found";

export interface IDeadlineRepository {
  getByUser(userId: string): Promise<Result<Deadline[]>>;
  findById(id: string): Promise<Deadline | undefined>;
  getPendingDeadlines(): Promise<Result<Deadline[]>>;
  save(deadline: Deadline): Promise<Result<void>>;
  /** Нет строки с таким id у владельца — `DEADLINE_NOT_FOUND`; другая ошибка — сбой хранилища. */
  update(deadline: Deadline): Promise<Result<void>>;
}
