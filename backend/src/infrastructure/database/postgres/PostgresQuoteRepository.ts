import { Pool, QueryResultRow } from "pg";
import { Quote, QuoteFields } from "../../../domain/entities/Quote";
import { IQuoteRepository } from "../../../domain/repositories/IQuoteRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";

const toQuote = (row: QueryResultRow): Quote => ({
  id: row.id,
  text: row.text,
  textEn: row.text_en,
  author: row.author,
  authorEn: row.author_en,
  createdAt: row.created_at,
});

const COLUMNS = "id, text, text_en, author, author_en, created_at";

export class PostgresQuoteRepository implements IQuoteRepository {
  constructor(private readonly pool: Pool) {}

  async getAll(): Promise<Result<Quote[]>> {
    try {
      const { rows } = await this.pool.query(`SELECT ${COLUMNS} FROM quotes ORDER BY created_at, id`);
      return Result.ok(rows.map(toQuote));
    } catch (error) {
      console.error("Error getting quotes:", describeError(error));
      return Result.fail("Failed to get quotes");
    }
  }

  async create(quote: Quote): Promise<Result<void>> {
    try {
      await this.pool.query(`INSERT INTO quotes (${COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6)`, [
        quote.id, quote.text, quote.textEn, quote.author, quote.authorEn, quote.createdAt,
      ]);
      return Result.ok();
    } catch (error) {
      console.error("Error creating quote:", describeError(error));
      return Result.fail("Failed to create quote");
    }
  }

  async update(id: string, fields: QuoteFields): Promise<Result<Quote | null>> {
    try {
      const { rows } = await this.pool.query(
        `UPDATE quotes SET text = $2, text_en = $3, author = $4, author_en = $5 WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, fields.text, fields.textEn, fields.author, fields.authorEn],
      );
      return Result.ok(rows.length > 0 ? toQuote(rows[0]) : null);
    } catch (error) {
      console.error("Error updating quote:", describeError(error));
      return Result.fail("Failed to update quote");
    }
  }

  async delete(id: string): Promise<Result<boolean>> {
    try {
      const result = await this.pool.query("DELETE FROM quotes WHERE id = $1", [id]);
      return Result.ok((result.rowCount ?? 0) > 0);
    } catch (error) {
      console.error("Error deleting quote:", describeError(error));
      return Result.fail("Failed to delete quote");
    }
  }
}
