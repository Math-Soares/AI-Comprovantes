import type { SimulateScenario } from "@ai-comprovantes/shared";
import { sha256Hex } from "./pipeline.js";
import type { ReceiptRepository } from "./ports.js";

export interface SimulatedReceipt {
  buffer: Buffer;
  mimeType: string;
  label: string;
}

export function buildMarkerBuffer(fields: Record<string, string>): Buffer {
  const lines = ["AI-COMPROVANTES-SIM", ...Object.entries(fields).map(([k, v]) => `${k}:${v}`)];
  return Buffer.from(lines.join("\n"), "utf8");
}

export async function buildScenarioBuffer(
  scenario: SimulateScenario,
  repo: ReceiptRepository,
): Promise<SimulatedReceipt> {
  const members = await repo.listMembers(false);
  const nowIso = new Date().toISOString();

  if (scenario === "not_pix") {
    return {
      buffer: buildMarkerBuffer({
        SCENARIO: "not_pix",
        IS_PIX: "false",
        REJECTION_REASON: "not_a_pix_receipt",
        SALT: sha256Hex(Buffer.from(`notpix-${Date.now()}`)).slice(0, 8),
      }),
      mimeType: "image/svg+xml",
      label: "Foto não-PIX",
    };
  }

  if (scenario === "third_party") {
    return {
      buffer: buildMarkerBuffer({
        SCENARIO: "third_party",
        IS_PIX: "true",
        PAYER: "Fernanda Lima",
        AMOUNT_CENTS: "15000",
        TXID: `SIM-THIRD-${Date.now()}`,
        BANK: "Banco Demo",
        PAID_AT: nowIso,
        CONFIDENCE: "0.96",
      }),
      mimeType: "image/svg+xml",
      label: "Pago por terceiro (Fernanda Lima)",
    };
  }

  if (scenario === "duplicate") {
    const existing = await repo.latestConfirmedWithTxid();
    if (existing) {
      return {
        buffer: buildMarkerBuffer({
          SCENARIO: "duplicate",
          IS_PIX: "true",
          PAYER: existing.payerNameRaw ?? "Pagador Demo",
          AMOUNT_CENTS: String(existing.amountCents),
          TXID: existing.txid ?? "SIM-DUP",
          BANK: existing.bankName ?? "Banco Demo",
          PAID_AT: existing.paidAt ?? nowIso,
          CONFIDENCE: "0.97",
          SALT: sha256Hex(Buffer.from(`dup-${Date.now()}`)).slice(0, 8),
        }),
        mimeType: "image/svg+xml",
        label: "Comprovante duplicado (mesmo txid)",
      };
    }
    return buildScenarioBuffer("pix_normal", repo);
  }

  const member = members[0];
  if (!member) {
    throw new Error("Nenhum membro ativo para simular PIX normal. Cadastre um membro primeiro.");
  }
  const counter = await nextSimCounter(repo);
  return {
    buffer: buildMarkerBuffer({
      SCENARIO: "pix_normal",
      IS_PIX: "true",
      PAYER: member.fullName,
      AMOUNT_CENTS: String(member.expectedAmountCents),
      TXID: `SIMPIX-2026-${String(counter).padStart(4, "0")}`,
      BANK: "Banco Demo",
      PAID_AT: nowIso,
      CONFIDENCE: "0.98",
    }),
    mimeType: "image/svg+xml",
    label: `PIX normal (${member.fullName})`,
  };
}

async function nextSimCounter(repo: ReceiptRepository): Promise<number> {
  const current = Number.parseInt((await repo.getSetting("sim_counter")) ?? "0", 10);
  const next = (Number.isFinite(current) ? current : 0) + 1;
  await repo.setSetting("sim_counter", String(next));
  return next;
}
