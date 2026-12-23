import { Client } from "pg";
import { createTestDatabase, describeWithDb, pgTestUrl } from "./pg";

describeWithDb("Очистка временной БД", () => {
  it("дожидается закрытия последнего соединения без принудительного разрыва", async () => {
    const db = await createTestDatabase("cleanup");
    const url = new URL(pgTestUrl!);
    url.pathname = `/${db.name}`;
    const client = new Client({ connectionString: url.toString() });
    const onError = jest.fn();
    client.on("error", onError);
    try {
      await client.connect();
      // Имитируем соединение, которое ещё видно серверу после pool.end().
      const closing = new Promise<void>((resolve, reject) => {
        setTimeout(() => client.end().then(resolve, reject), 500);
      });
      await Promise.all([db.drop(), closing]);
      expect(onError).not.toHaveBeenCalled();

      const admin = new Client({ connectionString: pgTestUrl });
      await admin.connect();
      try {
        const result = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [db.name]);
        expect(result.rows).toHaveLength(0);
      } finally {
        await admin.end();
      }
    } finally {
      await db.drop();
    }
  }, 180_000);
});
