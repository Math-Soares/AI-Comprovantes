import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint?: string;
}

export interface AppConfig {
  mode: "demo" | "production";
  demoMode: boolean;
  port: number;
  databaseUrl: string;
  tursoToken?: string;
  appTimezone: string;
  adminUsername: string;
  adminPassword: string;
  authSecret: string;
  groqApiKey?: string;
  groqVisionModel: string;
  groqTextModel: string;
  whatsappEnabled: boolean;
  authFolder: string;
  groupJid: string;
  uploadsDir: string;
  logLevel: string;
  defaultExpectedAmountCents: number;
  r2?: R2Config;
}

function resolveDbUrl(raw: string): string {
  if (raw.startsWith("file:./") || (raw.startsWith("file:") && !raw.startsWith("file:/"))) {
    const rel = raw.slice("file:".length).replace(/^\.\//, "");
    if (rel === ":memory:" || rel.startsWith(":memory:")) return raw;
    return `file:${resolve(REPO_ROOT, rel)}`;
  }
  return raw;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const appModeRaw = (env.APP_MODE ?? "").trim().toLowerCase();
  const groqApiKey = env.GROQ_API_KEY?.trim() || undefined;

  let mode: "demo" | "production";
  if (appModeRaw === "demo") mode = "demo";
  else if (appModeRaw === "production") mode = "production";
  else mode = groqApiKey ? "production" : "demo";

  const demoMode = mode === "demo";

  if (!demoMode && !groqApiKey) {
    throw new Error("GROQ_API_KEY é obrigatória em produção (ou use APP_MODE=demo).");
  }
  const adminPassword = env.ADMIN_PASSWORD?.trim() || (demoMode ? "demo1234" : "");
  if (!demoMode && !adminPassword) {
    throw new Error("ADMIN_PASSWORD é obrigatória em produção (ou use APP_MODE=demo).");
  }
  const authSecret = env.AUTH_SECRET?.trim() || (demoMode ? "dev-secret-change-in-production" : "");
  if (!demoMode && !authSecret) {
    throw new Error("AUTH_SECRET é obrigatório em produção.");
  }

  const tursoUrl = env.TURSO_DATABASE_URL?.trim() || undefined;
  const databaseUrl = tursoUrl ?? resolveDbUrl(env.DATABASE_URL?.trim() || "file:./data/local.db");

  const r2Missing = [
    env.R2_ACCOUNT_ID,
    env.R2_ACCESS_KEY_ID,
    env.R2_SECRET_ACCESS_KEY,
    env.R2_BUCKET_NAME,
  ].some((v) => !v?.trim());
  const r2: R2Config | undefined = r2Missing
    ? undefined
    : {
        accountId: env.R2_ACCOUNT_ID?.trim() ?? "",
        accessKeyId: env.R2_ACCESS_KEY_ID?.trim() ?? "",
        secretAccessKey: env.R2_SECRET_ACCESS_KEY?.trim() ?? "",
        bucket: env.R2_BUCKET_NAME?.trim() ?? "",
        ...(env.R2_ENDPOINT?.trim() ? { endpoint: env.R2_ENDPOINT.trim() } : {}),
      };

  const parseIntDefault = (v: string | undefined, d: number) => {
    const n = Number.parseInt(v ?? "", 10);
    return Number.isFinite(n) ? n : d;
  };

  return {
    mode,
    demoMode,
    port: parseIntDefault(env.PORT, 3001),
    databaseUrl,
    ...(tursoUrl && env.TURSO_AUTH_TOKEN?.trim()
      ? { tursoToken: env.TURSO_AUTH_TOKEN.trim() }
      : {}),
    appTimezone: env.APP_TIMEZONE?.trim() || "America/Sao_Paulo",
    adminUsername: env.ADMIN_USERNAME?.trim() || "admin",
    adminPassword,
    authSecret,
    ...(groqApiKey ? { groqApiKey } : {}),
    groqVisionModel: env.GROQ_VISION_MODEL?.trim() || "meta-llama/llama-4-scout-17b-16e-instruct",
    groqTextModel: env.GROQ_TEXT_MODEL?.trim() || "llama-3.3-70b-versatile",
    whatsappEnabled: env.WHATSAPP_ENABLED?.trim().toLowerCase() === "true",
    authFolder: resolve(REPO_ROOT, env.AUTH_FOLDER?.trim() || "auth_info"),
    groupJid: env.GROUP_JID?.trim() || "",
    uploadsDir: resolve(REPO_ROOT, "data/uploads"),
    logLevel: env.LOG_LEVEL?.trim() || "info",
    defaultExpectedAmountCents: parseIntDefault(env.DEFAULT_EXPECTED_AMOUNT_CENTS, 15000),
    ...(r2 ? { r2 } : {}),
  };
}
