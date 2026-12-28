import { randomUUID } from "crypto";
import { Quote, QuoteFields } from "../../domain/entities/Quote";
import { IQuoteRepository } from "../../domain/repositories/IQuoteRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export const QUOTE_NOT_FOUND = "Quote not found";

/** Список цитат ведёт администрация; роль проверяет роут. */
export class ManageQuotesUseCase {
  private lastCreatedAt = 0;

  constructor(private readonly quoteRepository: IQuoteRepository) {}

  public async list(): Promise<Result<Quote[]>> {
    const result = await this.quoteRepository.getAll();
    return result.isFailure ? storageFailure("Failed to get quotes", result.error) : result;
  }

  public async create(fields: QuoteFields): Promise<Result<Quote>> {
    // Список упорядочен по времени добавления: строки импорта не должны получить одно и то же
    this.lastCreatedAt = Math.max(Date.now(), this.lastCreatedAt + 1);
    const quote: Quote = { id: randomUUID(), ...fields, createdAt: new Date(this.lastCreatedAt) };
    const saved = await this.quoteRepository.create(quote);
    return saved.isFailure ? storageFailure("Failed to create quote", saved.error) : Result.ok(quote);
  }

  public async update(id: string, fields: QuoteFields): Promise<Result<Quote>> {
    const updated = await this.quoteRepository.update(id, fields);
    if (updated.isFailure) return storageFailure("Failed to update quote", updated.error);
    return updated.value ? Result.ok(updated.value) : Result.fail(QUOTE_NOT_FOUND);
  }

  public async delete(id: string): Promise<Result<void>> {
    const deleted = await this.quoteRepository.delete(id);
    if (deleted.isFailure) return storageFailure("Failed to delete quote", deleted.error);
    return deleted.value ? Result.ok() : Result.fail(QUOTE_NOT_FOUND);
  }
}
