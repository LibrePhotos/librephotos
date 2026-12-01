import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createNodeDb } from "./nodeDb";

describe("the node:sqlite test database", () => {
  it("runs the shared migrations and rolls a failed batch back as a whole", async () => {
    const { db, rows } = createNodeDb();
    await db.run(sql`INSERT INTO app_meta (key, value) VALUES ('a', '1')`);
    await expect(
      db.batch([db.run(sql`UPDATE app_meta SET value = '2' WHERE key = 'a'`), db.run(sql`INSERT INTO no_such_table VALUES (1)`)]),
    ).rejects.toThrow();
    expect(rows("SELECT value FROM app_meta WHERE key = 'a'")).toEqual([{ value: "1" }]);
    expect(await db.get<{ value: string }>(sql`SELECT value FROM app_meta WHERE key = 'a'`)).toEqual({ value: "1" });
  });
});
