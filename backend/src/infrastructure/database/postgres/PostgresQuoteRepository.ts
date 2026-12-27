import { Pool, QueryResultRow } from "pg";
import { Quote } from "../../../domain/entities/Quote";
import { IQuoteRepository } from "../../../domain/repositories/IQuoteRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";

const toQuote = (row: QueryResultRow): Quote => ({
  id: row.id,
  text: row.text,
  author: row.author,
  createdAt: row.created_at,
});

export class PostgresQuoteRepository implements IQuoteRepository {
  constructor(private readonly pool: Pool) {}

  async getAll(): Promise<Result<Quote[]>> {
    try {
      const { rows } = await this.pool.query("SELECT id, text, author, created_at FROM quotes ORDER BY created_at, id");
      return Result.ok(rows.map(toQuote));
    } catch (error) {
      console.error("Error getting quotes:", describeError(error));
      return Result.fail("Failed to get quotes");
    }
  }

  async create(quote: Quote): Promise<Result<void>> {
    try {
      await this.pool.query("INSERT INTO quotes (id, text, author, created_at) VALUES ($1, $2, $3, $4)", [
        quote.id, quote.text, quote.author, quote.createdAt,
      ]);
      return Result.ok();
    } catch (error) {
      console.error("Error creating quote:", describeError(error));
      return Result.fail("Failed to create quote");
    }
  }

  async update(id: string, fields: Pick<Quote, "text" | "author">): Promise<Result<Quote | null>> {
    try {
      const { rows } = await this.pool.query(
        "UPDATE quotes SET text = $2, author = $3 WHERE id = $1 RETURNING id, text, author, created_at",
        [id, fields.text, fields.author],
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
