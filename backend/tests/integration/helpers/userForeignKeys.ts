import { Pool } from "pg";

export interface UserForeignKey {
  /** `таблица.столбец` внешнего ключа, ссылающегося на `users`. */
  fk: string;
  indexed: boolean;
}

/** Индекс подходит, если он полный (не частичный) и начинается со столбцов ключа. */
const USER_FOREIGN_KEYS_SQL = `
  SELECT c.conrelid::regclass::text || '.' || (
           SELECT string_agg(a.attname, ',' ORDER BY k.ord)
           FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
         ) AS fk,
         EXISTS (
           SELECT 1 FROM pg_index i
           WHERE i.indrelid = c.conrelid
             AND i.indisvalid
             AND i.indpred IS NULL
             AND (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] = c.conkey
         ) AS indexed
  FROM pg_constraint c
  WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass
  ORDER BY 1`;

export async function listUserForeignKeys(pool: Pool): Promise<UserForeignKey[]> {
  const { rows } = await pool.query<UserForeignKey>(USER_FOREIGN_KEYS_SQL);
  return rows;
}
