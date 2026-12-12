import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import dotenv from "dotenv";
import { createDatabase, runMigrations } from "./adapters/db/client.js";
import { DrizzleReceiptRepository } from "./adapters/db/repository.js";
import { ensureSeed } from "./adapters/db/seed.js";
import { createExtractor } from "./adapters/extraction/index.js";
import { createFileStorage } from "./adapters/storage/index.js";
import { BaileysWhatsAppIngress } from "./adapters/whatsapp/baileys.js";
import { REPO_ROOT, loadConfig } from "./config.js";
import { ReceiptPipeline } from "./core/pipeline.js";
import { createApp } from "./http/app.js";
import { createLogger } from "./logger.js";

// .env na raiz do repo (independente do cwd do workspace)
dotenv.config({ path: resolve(REPO_ROOT, ".env") });
dotenv.config();

const startedAt = Date.now();
const config = loadConfig();
const logger = createLogger(config.logLevel);

async function main() {
  const db = createDatabase(config);
  await runMigrations(db);
  const repo = new DrizzleReceiptRepository(db);

  mkdirSync(config.uploadsDir, { recursive: true });
  const storage = createFileStorage(config);
  const extractor = createExtractor(config, logger);
  const pipeline = new ReceiptPipeline({
    extractor,
    storage,
    repo,
    timeZone: config.appTimezone,
    logger,
  });

  if (config.demoMode) {
    await ensureSeed(repo, storage, config.appTimezone, logger);
  }

  const whatsapp = new BaileysWhatsAppIngress({
    enabled: config.whatsappEnabled,
    authFolder: config.authFolder,
    getGroupJid: async () => (await repo.getSetting("group_jid")) || config.groupJid || null,
    pipeline,
    logger,
  });
  if (config.whatsappEnabled) {
    mkdirSync(config.authFolder, { recursive: true });
    void whatsapp.start();
  }

  const app = createApp({ config, repo, storage, pipeline, whatsapp, logger, startedAt });

  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    logger.info(
      { port: info.port, mode: config.mode, demoMode: config.demoMode },
      `API no ar · Modo ${config.mode}${config.demoMode ? " (demo)" : ""} · http://localhost:${info.port}`,
    );
    logger.info(`Health: http://localhost:${info.port}/health`);
  });

  let shuttingDown = false;
  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Encerrando…");
    await whatsapp.stop().catch(() => undefined);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  }
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.fatal({ err }, "Falha fatal na inicialização");
  process.exit(1);
});
