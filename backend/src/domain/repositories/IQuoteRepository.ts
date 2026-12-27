import { Quote } from "../entities/Quote";
import { Result } from "../../shared/Result";

export interface IQuoteRepository {
  /** В порядке добавления: от порядка зависит, какая цитата выпадет на день. */
  getAll(): Promise<Result<Quote[]>>;
  create(quote: Quote): Promise<Result<void>>;
  /** Возвращает изменённую цитату; null — такой нет. */
  update(id: string, fields: Pick<Quote, "text" | "author">): Promise<Result<Quote | null>>;
  /** false — такой цитаты нет. */
  delete(id: string): Promise<Result<boolean>>;
}
