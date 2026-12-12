import { randomUUID } from "node:crypto";
import { formatBRL, getMonthRef } from "@ai-comprovantes/shared";
import { sha256Hex } from "../../core/pipeline.js";
import type { FileStorage, ReceiptRepository } from "../../core/ports.js";
import type { Logger } from "../../logger.js";

function escapeXml(s: string): string {
  return s.replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] ?? c,
  );
}

export function makeSeedReceiptSvg(input: {
  payer: string;
  amountCents: number;
  bank: string;
  txid: string;
  dateLabel: string;
}): Buffer {
  const payer = escapeXml(input.payer);
  const amount = escapeXml(formatBRL(input.amountCents));
  const bank = escapeXml(input.bank);
  const txid = escapeXml(input.txid);
  const date = escapeXml(input.dateLabel);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
<rect width="640" height="420" rx="16" fill="#0b1220"/>
<rect x="24" y="24" width="592" height="372" rx="12" fill="#111c30" stroke="#1f3a5f"/>
<text x="48" y="84" font-family="Arial, sans-serif" font-size="15" letter-spacing="3" fill="#5eead4">COMPROVANTE PIX · DEMO</text>
<text x="48" y="150" font-family="Arial, sans-serif" font-size="42" font-weight="bold" fill="#f8fafc">${amount}</text>
<text x="48" y="200" font-family="Arial, sans-serif" font-size="17" fill="#cbd5e1">Pagador: ${payer}</text>
<text x="48" y="232" font-family="Arial, sans-serif" font-size="17" fill="#cbd5e1">Banco: ${bank}</text>
<text x="48" y="264" font-family="Arial, sans-serif" font-size="17" fill="#cbd5e1">Data: ${date}</text>
<text x="48" y="320" font-family="monospace" font-size="14" fill="#94a3b8">txid ${txid}</text>
<text x="48" y="356" font-family="Arial, sans-serif" font-size="12" fill="#64748b">Imagem sintética do Modo Demo — nenhum dado real.</text>
</svg>`;
  return Buffer.from(svg, "utf8");
}

interface SeedMember {
  name: string;
  expected: number;
}

const SEED_MEMBERS: SeedMember[] = [
  { name: "Ana Souza", expected: 15000 },
  { name: "Bruno Lima", expected: 15000 },
  { name: "Carla Mendes", expected: 18000 },
  { name: "Diego Ferreira", expected: 15000 },
  { name: "Elisa Rocha", expected: 20000 },
  { name: "Felipe Santos", expected: 15000 },
  { name: "Gabriela Alves", expected: 17000 },
  { name: "Henrique Melo", expected: 15000 },
  { name: "Juliana Castro", expected: 16000 },
];

function monthOffsetRef(now: Date, timeZone: string, offsetMonthsBack: number): string {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - offsetMonthsBack);
  // Meio do mês ao meio-dia UTC: longe das bordas de fuso.
  d.setUTCDate(10);
  d.setUTCHours(15, 0, 0, 0);
  return getMonthRef(d, timeZone);
}

export async function ensureSeed(
  repo: ReceiptRepository,
  storage: FileStorage,
  timeZone: string,
  logger?: Logger,
): Promise<boolean> {
  const existing = await repo.listMembers(true);
  if (existing.length > 0) return false;

  const now = new Date();
  const created: { id: string; name: string; expected: number }[] = [];
  for (const m of SEED_MEMBERS) {
    const member = await repo.createMember({
      fullName: m.name,
      expectedAmountCents: m.expected,
    });
    created.push({ id: member.id, name: m.name, expected: m.expected });
  }

  const ana = created.find((c) => c.name === "Ana Souza");
  if (ana) {
    await repo.createAlias({ memberId: ana.id, aliasName: "Maria Souza" });
  }

  await repo.setSetting("default_expected_amount_cents", "15000");

  let txidSeq = 0;
  const insertReceipt = async (opts: {
    memberId: string | null;
    payer: string;
    amountCents: number;
    monthRef: string;
    status: "confirmed" | "pending_review";
    confidence: number;
    bank: string;
  }) => {
    txidSeq += 1;
    const txid = `TXID-SEED-2026-${String(txidSeq).padStart(4, "0")}`;
    const paidAt = `${opts.monthRef}-10T15:00:00.000Z`;
    const buffer = makeSeedReceiptSvg({
      payer: opts.payer,
      amountCents: opts.amountCents,
      bank: opts.bank,
      txid,
      dateLabel: paidAt.slice(0, 10),
    });
    const { key } = await storage.save(buffer, "image/svg+xml");
    await repo.createReceipt({
      id: randomUUID(),
      memberId: opts.memberId,
      monthRef: opts.monthRef,
      payerNameRaw: opts.payer,
      amountCents: opts.amountCents,
      paidAt,
      txid,
      fileHashSha256: sha256Hex(buffer),
      status: opts.status,
      confidence: opts.confidence,
      bankName: opts.bank,
      storageKey: key,
      mimeType: "image/svg+xml",
      source: "demo_simulator",
      whatsappSender: null,
      notes: opts.status === "pending_review" ? "Seed demo — aguardando revisão" : null,
      createdAt: now.toISOString(),
      reviewedAt: opts.status === "confirmed" ? now.toISOString() : null,
    });
  };

  for (const [idx, member] of created.entries()) {
    for (let back = 0; back < 12; back++) {
      const monthRef = monthOffsetRef(now, timeZone, back);
      const paid = (idx + back) % 3 !== 0;
      if (!paid) continue;
      await insertReceipt({
        memberId: member.id,
        payer: member.name,
        amountCents: member.expected,
        monthRef,
        status: "confirmed",
        confidence: 0.97,
        bank: "Banco Demo",
      });
    }
  }

  const currentMonth = monthOffsetRef(now, timeZone, 0);
  await insertReceipt({
    memberId: null,
    payer: "Fernanda Lima",
    amountCents: 15000,
    monthRef: currentMonth,
    status: "pending_review",
    confidence: 0.96,
    bank: "Banco Demo",
  });
  await insertReceipt({
    memberId: null,
    payer: "Roberto Almeida",
    amountCents: 17000,
    monthRef: currentMonth,
    status: "pending_review",
    confidence: 0.93,
    bank: "Nubank Demo",
  });
  const carla = created.find((c) => c.name === "Carla Mendes");
  if (carla) {
    await insertReceipt({
      memberId: null,
      payer: carla.name,
      amountCents: carla.expected,
      monthRef: monthOffsetRef(now, timeZone, 1),
      status: "pending_review",
      confidence: 0.55,
      bank: "Banco Demo",
    });
  }

  logger?.info({ members: created.length }, "Seed demo aplicado");
  return true;
}
