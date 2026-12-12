import { timingSafeEqual } from "node:crypto";
import {
  type MatrixCell,
  type ReceiptDTO,
  createAliasSchema,
  createMemberSchema,
  getMonthRef,
  isValidMonthRef,
  loginSchema,
  monthRefsForYear,
  reviewReceiptSchema,
  simulateSchema,
  updateMemberSchema,
  updateSettingsSchema,
} from "@ai-comprovantes/shared";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { sign, verify } from "hono/jwt";
import { z } from "zod";
import { AliasConflictError } from "../adapters/db/repository.js";
import { ensureSeed } from "../adapters/db/seed.js";
import { ExtractionValidationError, GroqApiError } from "../adapters/extraction/groq.js";
import type { AppConfig } from "../config.js";
import { buildScenarioBuffer } from "../core/demo-scenarios.js";
import { UPLOAD_ALLOWED_MIME_TYPES, extensionForMime, sniffMimeType } from "../core/mime.js";
import type { ReceiptPipeline } from "../core/pipeline.js";
import {
  type FileStorage,
  type ReceiptRepository,
  type ReceiptRow,
  type WhatsAppPort,
  toReceiptDTO,
} from "../core/ports.js";
import type { Logger } from "../logger.js";

export interface AppDeps {
  config: AppConfig;
  repo: ReceiptRepository;
  storage: FileStorage;
  pipeline: ReceiptPipeline;
  whatsapp: WhatsAppPort;
  logger: Logger;
  startedAt: number;
}

declare module "hono" {
  interface ContextVariableMap {
    user: { sub: string; role: string; exp?: number };
  }
}

const COOKIE_NAME = "auth_token";
const PUBLIC_PATHS = new Set(["/api/auth/login", "/api/auth/demo-login", "/api/auth/logout"]);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function safeCompare(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function csvEscape(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function createApp(deps: AppDeps) {
  const { config, repo, storage, pipeline, whatsapp, logger, startedAt } = deps;
  const app = new Hono();

  async function memberNameById(id: string | null): Promise<string | null> {
    if (!id) return null;
    return (await repo.getMember(id))?.fullName ?? null;
  }

  async function dtoOf(row: ReceiptRow): Promise<ReceiptDTO> {
    return toReceiptDTO(row, await memberNameById(row.memberId));
  }

  async function issueCookie(c: Context, username: string) {
    const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7;
    const token = await sign({ sub: username, role: "admin", exp }, config.authSecret, "HS256");
    setCookie(c, COOKIE_NAME, token, {
      httpOnly: true,
      path: "/",
      sameSite: "Lax",
      maxAge: 60 * 60 * 24 * 7,
      secure: config.mode === "production",
    });
    return token;
  }

  app.use("/api/*", async (c, next) => {
    if (PUBLIC_PATHS.has(c.req.path)) return next();
    const header = c.req.header("Authorization");
    const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
    const token = bearer ?? getCookie(c, COOKIE_NAME);
    if (!token) return c.json({ error: "unauthorized" }, 401);
    try {
      const payload = await verify(token, config.authSecret, "HS256");
      c.set("user", {
        sub: typeof payload.sub === "string" ? payload.sub : "",
        role: typeof payload.role === "string" ? payload.role : "admin",
        ...(typeof payload.exp === "number" ? { exp: payload.exp } : {}),
      });
    } catch {
      return c.json({ error: "unauthorized" }, 401);
    }
    return next();
  });

  app.get("/health", async (c) => {
    const dbOk = await repo.ping().catch(() => false);
    const wa = whatsapp.getStatus();
    return c.json({
      status: "ok",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      mode: config.mode,
      demoMode: config.demoMode,
      database: { connected: dbOk },
      whatsapp: {
        enabled: wa.enabled,
        connected: wa.connected,
        messagesReceived: wa.messagesReceived,
        messagesProcessed: wa.messagesProcessed,
        errors: wa.errors,
      },
    });
  });

  app.post("/api/auth/login", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    const { username, password } = parsed.data;
    if (
      !safeCompare(username, config.adminUsername) ||
      !safeCompare(password, config.adminPassword)
    ) {
      return c.json({ error: "invalid_credentials" }, 401);
    }
    await issueCookie(c, username);
    return c.json({ user: { username }, demoMode: config.demoMode });
  });

  app.post("/api/auth/demo-login", async (c) => {
    if (!config.demoMode) return c.json({ error: "demo_disabled" }, 403);
    await issueCookie(c, config.adminUsername);
    return c.json({ user: { username: config.adminUsername }, demoMode: true });
  });

  app.post("/api/auth/logout", (c) => {
    deleteCookie(c, COOKIE_NAME, { path: "/" });
    return c.json({ ok: true });
  });

  app.get("/api/auth/me", async (c) => {
    const user = c.get("user");
    return c.json({
      user: { username: user.sub || config.adminUsername },
      demoMode: config.demoMode,
    });
  });

  app.get("/api/dashboard/matrix", async (c) => {
    const yearRaw = c.req.query("year");
    const year = yearRaw ? Number.parseInt(yearRaw, 10) : new Date().getUTCFullYear();
    if (!Number.isFinite(year)) return c.json({ error: "invalid_year" }, 400);
    const months = monthRefsForYear(year);
    const members = await repo.listMembers(false);
    const yearReceipts = await repo.listReceipts({ year });

    const bestByKey = new Map<string, ReceiptRow>();
    for (const r of yearReceipts) {
      if (r.status === "rejected") continue;
      const key = `${r.memberId ?? ""}|${r.monthRef}`;
      const current = bestByKey.get(key);
      if (!current || (current.status === "pending_review" && r.status === "confirmed")) {
        bestByKey.set(key, r);
      }
    }

    const rows = members.map((m) => {
      const cells: Record<string, MatrixCell> = {};
      for (const monthRef of months) {
        const r = bestByKey.get(`${m.id}|${monthRef}`);
        cells[monthRef] = r
          ? {
              status: r.status === "confirmed" ? "confirmed" : "pending_review",
              receiptId: r.id,
              amountCents: r.amountCents,
            }
          : { status: "missing", receiptId: null, amountCents: null };
      }
      return {
        memberId: m.id,
        fullName: m.fullName,
        expectedAmountCents: m.expectedAmountCents,
        cells,
      };
    });

    const confirmedYear = yearReceipts.filter((r) => r.status === "confirmed");
    const yearTotalCents = confirmedYear.reduce((s, r) => s + r.amountCents, 0);
    const currentMonthRef = getMonthRef(new Date(), config.appTimezone);
    const currentConfirmed = confirmedYear.filter((r) => r.monthRef === currentMonthRef);
    const currentMonthTotalCents = currentConfirmed.reduce((s, r) => s + r.amountCents, 0);
    const distinctPaidMembers = new Set(currentConfirmed.map((r) => r.memberId)).size;
    const currentMonthRate =
      members.length > 0 ? Math.round((distinctPaidMembers / members.length) * 1000) / 10 : 0;

    return c.json({
      year,
      months,
      members: rows,
      summary: {
        yearTotalCents,
        currentMonthRef,
        currentMonthTotalCents,
        currentMonthRate,
        pendingReviewCount: await repo.countPending(),
        confirmedCountYear: confirmedYear.length,
      },
    });
  });

  app.get("/api/receipts", async (c) => {
    const q = c.req.query();
    const status = q.status || undefined;
    const monthRef = q.monthRef || undefined;
    if (monthRef && !isValidMonthRef(monthRef)) return c.json({ error: "invalid_month" }, 400);
    const year = q.year ? Number.parseInt(q.year, 10) : undefined;
    const rows = await repo.listReceipts({
      ...(status ? { status } : {}),
      ...(monthRef ? { monthRef } : {}),
      ...(q.memberId ? { memberId: q.memberId } : {}),
      ...(q.search ? { search: q.search } : {}),
      ...(year && Number.isFinite(year) ? { year } : {}),
    });
    const names = new Map((await repo.listMembers(true)).map((m) => [m.id, m.fullName]));
    return c.json({
      receipts: rows.map((r) =>
        toReceiptDTO(r, r.memberId ? (names.get(r.memberId) ?? null) : null),
      ),
    });
  });

  app.get("/api/receipts/:id", async (c) => {
    const row = await repo.getReceipt(c.req.param("id"));
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json({ receipt: await dtoOf(row) });
  });

  app.post("/api/receipts/upload", async (c) => {
    const body = await c.req.parseBody().catch(() => ({}));
    const file = (body as Record<string, unknown>).file;
    if (!(file instanceof File)) return c.json({ error: "file_missing" }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return c.json({ error: "file_too_large" }, 413);
    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = sniffMimeType(buffer, file.type);
    if (!UPLOAD_ALLOWED_MIME_TYPES.has(mimeType)) {
      return c.json({ error: "unsupported_media_type", mimeType }, 415);
    }
    const outcome = await pipeline.ingest({
      buffer,
      mimeType,
      source: "web_upload",
      fileName: file.name,
    });
    if (outcome.outcome === "not_pix") {
      return c.json(
        {
          error: "not_pix",
          message: "Não identificamos um comprovante PIX neste arquivo.",
          extracted: outcome.extracted,
        },
        422,
      );
    }
    if (outcome.outcome === "duplicate") {
      return c.json(
        { error: "duplicate", reason: outcome.reason ?? "duplicate", extracted: outcome.extracted },
        409,
      );
    }
    return c.json({ receipt: outcome.receipt }, 201);
  });

  app.get("/api/receipts/:id/file", async (c) => {
    const row = await repo.getReceipt(c.req.param("id"));
    if (!row) return c.json({ error: "not_found" }, 404);
    let buffer: Buffer;
    try {
      buffer = await storage.read(row.storageKey);
    } catch {
      return c.json({ error: "file_not_found" }, 404);
    }
    const ext = extensionForMime(row.mimeType);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": row.mimeType,
        "Content-Disposition": `inline; filename="comprovante-${row.id}${ext}"`,
        "Cache-Control": "private, max-age=60",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      },
    });
  });

  app.patch("/api/receipts/:id/review", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = reviewReceiptSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    const row = await repo.getReceipt(c.req.param("id"));
    if (!row) return c.json({ error: "not_found" }, 404);
    const now = new Date().toISOString();
    const { action, memberId, saveAlias } = parsed.data;

    if (action === "reject") {
      const updated = await repo.updateReceipt(row.id, { status: "rejected", reviewedAt: now });
      return c.json({ receipt: updated ? await dtoOf(updated) : null });
    }

    if (!memberId) return c.json({ error: "member_required" }, 400);
    const member = await repo.getMember(memberId);
    if (!member) return c.json({ error: "member_not_found" }, 400);

    const alreadyConfirmed = await repo.findConfirmedByMemberMonth(memberId, row.monthRef);
    if (alreadyConfirmed && alreadyConfirmed.id !== row.id) {
      return c.json(
        {
          error: "duplicate_month",
          message: "Este membro já tem comprovante confirmado neste mês.",
        },
        409,
      );
    }

    const updated = await repo.updateReceipt(row.id, {
      memberId,
      status: "confirmed",
      reviewedAt: now,
      notes:
        saveAlias && row.payerNameRaw
          ? "Aprovado na revisão com alias salvo"
          : "Aprovado na revisão",
    });
    if (saveAlias && row.payerNameRaw) {
      try {
        await repo.createAlias({ memberId, aliasName: row.payerNameRaw });
      } catch (err) {
        if (err instanceof AliasConflictError) {
          logger.warn(
            { err: err.message },
            "Alias já pertence a outro membro — aprovação mantida sem novo alias",
          );
        } else {
          throw err;
        }
      }
    }
    return c.json({ receipt: updated ? await dtoOf(updated) : null });
  });

  app.delete("/api/receipts/:id", async (c) => {
    const row = await repo.getReceipt(c.req.param("id"));
    if (!row) return c.json({ error: "not_found" }, 404);
    await storage.delete(row.storageKey).catch(() => undefined);
    await repo.deleteReceipt(row.id);
    return c.json({ ok: true });
  });

  app.get("/api/export/csv", async (c) => {
    const yearRaw = c.req.query("year");
    const month = c.req.query("month");
    if (month && !isValidMonthRef(month)) return c.json({ error: "invalid_month" }, 400);
    const year = yearRaw ? Number.parseInt(yearRaw, 10) : new Date().getUTCFullYear();
    const rows = await repo.listReceipts({
      ...(month ? { monthRef: month } : {}),
      ...(month ? {} : { year }),
    });
    const members = new Map((await repo.listMembers(true)).map((m) => [m.id, m.fullName]));
    const header = [
      "Membro",
      "Mes",
      "MesRef",
      "Status",
      "Valor (R$)",
      "Pago em",
      "Pagador",
      "Txid",
      "Banco",
      "Origem",
    ];
    const lines = [header.map(csvEscape).join(",")];
    for (const r of rows) {
      const monthNum = Number.parseInt(r.monthRef.slice(5, 7), 10);
      lines.push(
        [
          r.memberId ? (members.get(r.memberId) ?? "") : "",
          MONTH_NAMES[monthNum - 1] ?? "",
          r.monthRef,
          r.status,
          (r.amountCents / 100).toFixed(2),
          r.paidAt ?? "",
          r.payerNameRaw ?? "",
          r.txid ?? "",
          r.bankName ?? "",
          r.source,
        ]
          .map(csvEscape)
          .join(","),
      );
    }
    const csv = `\uFEFF${lines.join("\r\n")}\r\n`;
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="comprovantes-${month ?? year}.csv"`,
      },
    });
  });

  app.get("/api/members", async (c) => {
    const includeInactive = c.req.query("includeInactive") === "true";
    return c.json({ members: await repo.listMembers(includeInactive) });
  });

  app.post("/api/members", async (c) => {
    const parsed = createMemberSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    const member = await repo.createMember(parsed.data);
    return c.json({ member }, 201);
  });

  app.patch("/api/members/:id", async (c) => {
    const parsed = updateMemberSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    const member = await repo.updateMember(c.req.param("id"), parsed.data);
    if (!member) return c.json({ error: "not_found" }, 404);
    return c.json({ member });
  });

  app.delete("/api/members/:id", async (c) => {
    const member = await repo.updateMember(c.req.param("id"), { active: false });
    if (!member) return c.json({ error: "not_found" }, 404);
    return c.json({ member });
  });

  app.get("/api/members/:id/aliases", async (c) => {
    return c.json({ aliases: await repo.listAliases(c.req.param("id")) });
  });

  app.get("/api/payer-aliases", async (c) => {
    const aliases = await repo.listAliases();
    const members = new Map((await repo.listMembers(true)).map((m) => [m.id, m.fullName]));
    return c.json({
      aliases: aliases.map((a) => ({ ...a, memberName: members.get(a.memberId) ?? null })),
    });
  });

  app.post("/api/payer-aliases", async (c) => {
    const parsed = createAliasSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    const member = await repo.getMember(parsed.data.memberId);
    if (!member) return c.json({ error: "member_not_found" }, 400);
    const alias = await repo.createAlias(parsed.data);
    return c.json({ alias }, 201);
  });

  app.delete("/api/payer-aliases/:id", async (c) => {
    const ok = await repo.deleteAlias(c.req.param("id"));
    if (!ok) return c.json({ error: "not_found" }, 404);
    return c.json({ ok: true });
  });

  async function currentSettings() {
    const groupJid = (await repo.getSetting("group_jid")) ?? config.groupJid ?? "";
    const def = await repo.getSetting("default_expected_amount_cents");
    return {
      groupJid,
      defaultExpectedAmountCents: def
        ? Number.parseInt(def, 10)
        : config.defaultExpectedAmountCents,
    };
  }

  app.get("/api/settings", async (c) => c.json(await currentSettings()));

  app.patch("/api/settings", async (c) => {
    const parsed = updateSettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    if (parsed.data.groupJid !== undefined)
      await repo.setSetting("group_jid", parsed.data.groupJid);
    if (parsed.data.defaultExpectedAmountCents !== undefined) {
      await repo.setSetting(
        "default_expected_amount_cents",
        String(parsed.data.defaultExpectedAmountCents),
      );
    }
    return c.json(await currentSettings());
  });

  app.get("/api/whatsapp/status", async (c) => {
    const wa = whatsapp.getStatus();
    const settingsNow = await currentSettings();
    return c.json({ ...wa, groupJid: settingsNow.groupJid, demoMode: config.demoMode });
  });

  app.get("/api/whatsapp/qr", async (c) => {
    const wa = whatsapp.getStatus();
    const qrDataUrl = await whatsapp.getQrDataUrl();
    return c.json({
      enabled: wa.enabled,
      connected: wa.connected,
      qrDataUrl,
      demoMode: config.demoMode,
    });
  });

  app.post("/api/demo/simulate", async (c) => {
    if (!config.demoMode) return c.json({ error: "demo_disabled" }, 403);
    const parsed = simulateSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
    const simulated = await buildScenarioBuffer(parsed.data.scenario, repo);
    const outcome = await pipeline.ingest({
      buffer: simulated.buffer,
      mimeType: simulated.mimeType,
      source: "demo_simulator",
    });
    return c.json({
      scenario: parsed.data.scenario,
      label: simulated.label,
      outcome: outcome.outcome,
      reason: outcome.reason ?? null,
      receipt: outcome.receipt ?? null,
      extracted: outcome.extracted ?? null,
    });
  });

  app.post("/api/demo/reset", async (c) => {
    if (!config.demoMode) return c.json({ error: "demo_disabled" }, 403);
    const rows = await repo.listReceipts();
    await Promise.all(rows.map((r) => storage.delete(r.storageKey).catch(() => undefined)));
    await repo.clearAll();
    await ensureSeed(repo, storage, config.appTimezone, logger);
    return c.json({ ok: true });
  });

  app.onError((err, c) => {
    if (err instanceof GroqApiError) {
      logger.error({ status: err.status, code: err.code, err: err.message }, "Erro da API Groq");
      return c.json(
        { error: "groq_api_error", message: err.message, status: err.status ?? null },
        502,
      );
    }
    if (err instanceof ExtractionValidationError) {
      logger.error({ err: err.message }, "Resposta da IA inválida");
      return c.json({ error: "extraction_invalid", message: err.message }, 502);
    }
    if (err instanceof AliasConflictError) {
      return c.json({ error: "alias_conflict", message: err.message }, 409);
    }
    if (err instanceof z.ZodError) {
      return c.json({ error: "invalid_body", issues: err.issues }, 400);
    }
    logger.error({ err }, "Erro não tratado");
    return c.json({ error: "internal_error", message: "Erro interno do servidor" }, 500);
  });

  app.notFound((c) => c.json({ error: "not_found", path: c.req.path }, 404));

  return app;
}
