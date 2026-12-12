import { type ExtractedReceipt, extractedReceiptSchema } from "@ai-comprovantes/shared";
import type { ReceiptExtractor } from "../../core/ports.js";

function parseMarkerBuffer(text: string): ExtractedReceipt | null {
  if (!text.includes("AI-COMPROVANTES-SIM")) return null;
  const fields = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx > 0) fields.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
  }
  const isPix = fields.get("IS_PIX") === "true";
  const amount = fields.get("AMOUNT_CENTS");
  const confidence = Number.parseFloat(fields.get("CONFIDENCE") ?? "0.9");
  return extractedReceiptSchema.parse({
    isPix,
    payerName: fields.get("PAYER") ?? null,
    amountCents: amount ? Number.parseInt(amount, 10) : null,
    paidAt: fields.get("PAID_AT") ?? null,
    txid: fields.get("TXID") ?? null,
    bankName: fields.get("BANK") ?? null,
    confidence: Number.isFinite(confidence) ? confidence : 0.9,
    rejectionReason: fields.get("REJECTION_REASON") ?? (!isPix ? "not_a_pix_receipt" : null),
  });
}

function parseBrlAmount(raw: string): number | null {
  const cleaned = raw
    .replace(/[^\d,.-]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export class MockReceiptExtractor implements ReceiptExtractor {
  async extract(input: {
    buffer: Buffer;
    mimeType: string;
    fileName?: string;
  }): Promise<ExtractedReceipt> {
    const text = input.buffer.toString("utf8", 0, Math.min(input.buffer.length, 65536));

    const marker = parseMarkerBuffer(text);
    if (marker) return marker;

    const head = text.slice(0, 4096).toLowerCase();
    if (head.includes("not_pix") || head.includes("não é pix") || head.includes("nao e pix")) {
      return extractedReceiptSchema.parse({
        isPix: false,
        payerName: null,
        amountCents: null,
        paidAt: null,
        txid: null,
        bankName: null,
        confidence: 0.95,
        rejectionReason: "not_a_pix_receipt",
      });
    }

    const payerMatch =
      text.match(/pagador(?:\s+pix)?\s*[:\-]\s*([A-Za-zÀ-ÿ' ]{2,60})/i) ??
      text.match(/remetente\s*[:\-]\s*([A-Za-zÀ-ÿ' ]{2,60})/i);
    const amountMatch = text.match(/R\$\s*([\d.,]+)/);
    const txidMatch = text.match(/\b([0-9a-fA-F]{16,}(?:-[0-9a-fA-F]+)*)\b/);
    const bankMatch = text.match(/banco\s*[:\-]\s*([A-Za-zÀ-ÿ ]{2,40})/i);

    if (payerMatch?.[1]) {
      return extractedReceiptSchema.parse({
        isPix: true,
        payerName: payerMatch[1].trim(),
        amountCents: amountMatch?.[1] ? parseBrlAmount(amountMatch[1]) : null,
        paidAt: null,
        txid: txidMatch?.[1] ?? null,
        bankName: bankMatch?.[1]?.trim() ?? null,
        confidence: 0.85,
        rejectionReason: null,
      });
    }

    return extractedReceiptSchema.parse({
      isPix: true,
      payerName: null,
      amountCents: null,
      paidAt: null,
      txid: null,
      bankName: null,
      confidence: 0.4,
      rejectionReason: null,
    });
  }
}
