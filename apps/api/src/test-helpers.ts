import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase, runMigrations } from "./adapters/db/client.js";
import { DrizzleReceiptRepository } from "./adapters/db/repository.js";
import { ensureSeed } from "./adapters/db/seed.js";
import { MockReceiptExtractor } from "./adapters/extraction/mock.js";
import { LocalFileStorage } from "./adapters/storage/local.js";
import type { AppConfig } from "./config.js";
import { loadConfig } from "./config.js";
import { ReceiptPipeline } from "./core/pipeline.js";
import { DISABLED_WHATSAPP, type ReceiptRepository } from "./core/ports.js";
import { createApp } from "./http/app.js";
import { type Logger, createLogger } from "./logger.js";

export interface TestContext {
  config: AppConfig;
  repo: ReceiptRepository;
  storage: LocalFileStorage;
  pipeline: ReceiptPipeline;
  app: ReturnType<typeof createApp>;
  logger: Logger;
  dir: string;
}

export async function makeTestContext(opts?: { seed?: boolean }): Promise<TestContext> {
  const dir = mkdtempSync(join(tmpdir(), "ai-comprovantes-test-"));
  const config: AppConfig = {
    ...loadConfig({
      APP_MODE: "demo",
      DATABASE_URL: `file:${join(dir, "test.db")}`,
      AUTH_SECRET: "test-secret",
      ADMIN_USERNAME: "admin",
      ADMIN_PASSWORD: "demo1234",
    }),
    uploadsDir: join(dir, "uploads"),
  };
  const logger = createLogger("silent");
  const db = createDatabase(config);
  await runMigrations(db);
  const repo = new DrizzleReceiptRepository(db);
  const storage = new LocalFileStorage(config.uploadsDir);
  const pipeline = new ReceiptPipeline({
    extractor: new MockReceiptExtractor(),
    storage,
    repo,
    timeZone: config.appTimezone,
    logger,
  });
  if (opts?.seed) {
    await ensureSeed(repo, storage, config.appTimezone, logger);
  }
  const app = createApp({
    config,
    repo,
    storage,
    pipeline,
    whatsapp: DISABLED_WHATSAPP,
    logger,
    startedAt: Date.now(),
  });
  return { config, repo, storage, pipeline, app, logger, dir };
}

export async function loginAsDemo(app: TestContext["app"]): Promise<string> {
  const res = await app.request("/api/auth/demo-login", { method: "POST" });
  if (res.status !== 200) throw new Error(`demo-login falhou: ${res.status}`);
  const cookie = res.headers.get("set-cookie") ?? "";
  const match = cookie.match(/auth_token=([^;]+)/);
  if (!match?.[1]) throw new Error("cookie auth_token ausente no login demo");
  return match[1];
}

export function authHeaders(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
