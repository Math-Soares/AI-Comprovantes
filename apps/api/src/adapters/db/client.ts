import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { type Client, createClient } from "@libsql/client";
import { type LibSQLDatabase, drizzle } from "drizzle-orm/libsql";
import type { AppConfig } from "../../config.js";
import { MIGRATION_SQL } from "./schema.js";
import * as schema from "./schema.js";

export type Db = LibSQLDatabase<typeof schema>;

// O libSQL não cria a pasta pai do arquivo local.
export function ensureLocalDbDir(databaseUrl: string): void {
  if (!databaseUrl.startsWith("file:")) return;
  const rel = databaseUrl.slice("file:".length).split("?")[0] ?? "";
  if (!rel || rel === ":memory:" || rel.startsWith(":memory:")) return;
  const dir = dirname(rel);
  if (dir && dir !== ".") mkdirSync(dir, { recursive: true });
}

export function createDatabase(config: Pick<AppConfig, "databaseUrl" | "tursoToken">): Db {
  ensureLocalDbDir(config.databaseUrl);
  const client = createClient({
    url: config.databaseUrl,
    ...(config.tursoToken ? { authToken: config.tursoToken } : {}),
  });
  return drizzle(client, { schema });
}

export function getRawClient(db: Db): Client {
  return (db as unknown as { $client: Client }).$client;
}

export async function runMigrations(db: Db): Promise<void> {
  const client = getRawClient(db);
  const statements = MIGRATION_SQL.split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const stmt of statements) {
    await client.execute(stmt);
  }
}
