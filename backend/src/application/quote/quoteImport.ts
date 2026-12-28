import { QuoteFields } from "../../domain/entities/Quote";
import { IQuoteRepository } from "../../domain/repositories/IQuoteRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import type { ImportSpec } from "../import/SheetImport";
import { ManageQuotesUseCase } from "./ManageQuotesUseCase";
import { parseQuoteRow, QUOTE_IMPORT_COLUMNS, QuoteImportColumn } from "./quoteImportSheet";

/** Повтор — тот же русский текст: перевод и автор цитату не различают. */
const keyOf = (quote: { text: string }): string => quote.text.trim();

export function quoteImport(repository: IQuoteRepository): ImportSpec<QuoteImportColumn, QuoteFields> {
  const quotes = new ManageQuotesUseCase(repository);
  return {
    columns: QUOTE_IMPORT_COLUMNS,
    parse: parseQuoteRow,
    keyOf,
    takenKeys: async () => {
      const stored = await repository.getAll();
      if (stored.isFailure) return storageFailure("Failed to get quotes", stored.error);
      return Result.ok(stored.value!.map(keyOf));
    },
    create: (data) => quotes.create(data),
  };
}
