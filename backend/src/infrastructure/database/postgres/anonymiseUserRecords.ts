import { PoolClient } from "pg";

/** Вместо текста стёртого человека: заголовок и комментарий не бывают пустыми, список заявок остаётся читаемым. */
const ERASED_TEXT = "Текст удалён";

/**
 * Обезличивает записи, которые переживают стирание учёток (BE-68): факт остаётся, свободный текст
 * и сведения о человеке — нет. Вызывать в транзакции до DELETE FROM users: внешние ключи обнуляют
 * ссылки, и найти записи человека после удаления уже нельзя.
 */
export async function anonymiseUserRecords(client: PoolClient, userIds: string[]): Promise<void> {
  await client.query("UPDATE house_point_transactions SET reason = '' WHERE student_id = ANY($1::uuid[])", [userIds]);

  // id попадает в журнал из URL, регистр букв в нём любой
  await client.query(
    `UPDATE audit_logs SET details = NULL, ip_address = NULL
     WHERE user_id = ANY($1::uuid[]) OR lower(entity_id) = ANY($1::text[])`,
    [userIds],
  );

  // requests.notes — копия последнего комментария: стирается, если его написал стираемый.
  // Комментарий без автора (до BE-131) в его же заявке тоже мог написать он сам.
  await client.query(
    `UPDATE requests r SET notes = NULL
     WHERE (r.creator_id = ANY($1::uuid[])
            OR r.id IN (SELECT request_id FROM request_comments WHERE author_id = ANY($1::uuid[])))
       AND EXISTS (
         SELECT 1 FROM (
           SELECT author_id FROM request_comments
           WHERE request_id = r.id ORDER BY created_at DESC, id DESC LIMIT 1
         ) last
         WHERE last.author_id = ANY($1::uuid[])
            OR (last.author_id IS NULL AND r.creator_id = ANY($1::uuid[]))
       )`,
    [userIds],
  );
  await client.query(
    `UPDATE request_comments c SET text = $2
     FROM requests r
     WHERE r.id = c.request_id
       AND (c.author_id = ANY($1::uuid[]) OR (c.author_id IS NULL AND r.creator_id = ANY($1::uuid[])))`,
    [userIds, ERASED_TEXT],
  );
  await client.query(
    "UPDATE requests SET title = $2, description = '', room_id = NULL WHERE creator_id = ANY($1::uuid[])",
    [userIds, ERASED_TEXT],
  );
}
