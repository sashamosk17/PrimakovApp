import { createHash } from "crypto";
import { Quote } from "../../domain/entities/Quote";
import { IQuoteRepository } from "../../domain/repositories/IQuoteRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { moscowDateKey } from "../../shared/utils/moscowTime";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Постоянный сдвиг пользователя по списку: из-за него в один день цитаты у всех разные. */
const userOffset = (userId: string): number => createHash("sha256").update(userId).digest().readUInt32BE(0);

/** Номер календарного дня по московскому времени. */
const dayNumber = (now: Date): number => Date.parse(moscowDateKey(now)) / DAY_MS;

/**
 * Цитата дня: каждый день следующая по списку, без повторов до его конца.
 * Правка списка администрацией может сменить цитату в течение дня.
 */
export class GetDailyQuoteUseCase {
  constructor(
    private readonly quoteRepository: IQuoteRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  /** null — список пуст. */
  public async execute(userId: string): Promise<Result<Quote | null>> {
    const result = await this.quoteRepository.getAll();
    if (result.isFailure) return storageFailure("Failed to get daily quote", result.error);

    const quotes = result.value;
    if (quotes.length === 0) return Result.ok(null);
    return Result.ok(quotes[(userOffset(userId) + dayNumber(this.now())) % quotes.length]);
  }
}
