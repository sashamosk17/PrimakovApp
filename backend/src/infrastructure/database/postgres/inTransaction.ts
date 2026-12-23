import { Pool, PoolClient } from "pg";
import { Result } from "../../../shared/Result";
import { storageFailure } from "../../../shared/storageFailure";

/** Успех `work` — COMMIT, отказ — ROLLBACK, исключение — ROLLBACK и сбой хранилища. */
export async function inTransaction<T>(
  pool: Pool,
  operation: string,
  work: (client: PoolClient) => Promise<Result<T>>
): Promise<Result<T>> {
  let client: PoolClient | undefined;
  let releaseError: Error | undefined;
  // Не удался ROLLBACK — соединение не возвращаем в пул: release(err) его закроет.
  const rollback = async () => {
    await client?.query("ROLLBACK").catch((error: Error) => { releaseError = error; });
  };
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await work(client);
    if (result.isFailure) {
      await rollback();
    } else {
      await client.query("COMMIT");
    }
    return result;
  } catch (error) {
    await rollback();
    return storageFailure(operation, error);
  } finally {
    client?.release(releaseError);
  }
}
