import { Quote } from "../../../domain/entities/Quote";
import { IQuoteRepository } from "../../../domain/repositories/IQuoteRepository";
import { Result } from "../../../shared/Result";

export class MockQuoteRepository implements IQuoteRepository {
  constructor(private quotes: readonly Quote[] = []) {}

  async getAll(): Promise<Result<Quote[]>> {
    return Result.ok([...this.quotes]);
  }

  async create(quote: Quote): Promise<Result<void>> {
    this.quotes = [...this.quotes, quote];
    return Result.ok();
  }

  async update(id: string, fields: Pick<Quote, "text" | "author">): Promise<Result<Quote | null>> {
    this.quotes = this.quotes.map((quote) => (quote.id === id ? { ...quote, ...fields } : quote));
    return Result.ok(this.quotes.find((quote) => quote.id === id) ?? null);
  }

  async delete(id: string): Promise<Result<boolean>> {
    const before = this.quotes.length;
    this.quotes = this.quotes.filter((quote) => quote.id !== id);
    return Result.ok(this.quotes.length < before);
  }
}
