import { createHash, randomUUID } from "node:crypto";
import {
  type ExtractedReceipt,
  type PipelineOutcome,
  type ReceiptSource,
  getMonthRef,
} from "@ai-comprovantes/shared";
import type { Logger } from "../logger.js";
import { MIN_CONFIDENCE_AUTO_MATCH, resolvePayer } from "./matching.js";
import {
  type FileStorage,
  type ReceiptExtractor,
  type ReceiptRepository,
  toReceiptDTO,
} from "./ports.js";

export interface IngestInput {
  buffer: Buffer;
  mimeType: string;
  source: ReceiptSource;
  whatsappSender?: string;
  fileName?: string;
}

export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

interface PipelineDeps {
  extractor: ReceiptExtractor;
  storage: FileStorage;
  repo: ReceiptRepository;
  timeZone: string;
  logger: Logger;
}

export class ReceiptPipeline {
  constructor(private readonly deps: PipelineDeps) {}

  async ingest(input: IngestInput): Promise<PipelineOutcome> {
    const { extractor, storage, repo, timeZone, logger } = this.deps;

    const extracted: ExtractedReceipt = await extractor.extract({
      buffer: input.buffer,
      mimeType: input.mimeType,
      ...(input.fileName ? { fileName: input.fileName } : {}),
    });

    if (!extracted.isPix) {
      logger.info(
        { source: input.source, reason: extracted.rejectionReason },
        "Arquivo ignorado: não é comprovante PIX",
      );
      return { outcome: "not_pix", reason: extracted.rejectionReason ?? "not_pix", extracted };
    }

    const fileHash = sha256Hex(input.buffer);

    if (extracted.txid) {
      const byTxid = await repo.findByTxid(extracted.txid);
      if (byTxid) {
        logger.info({ txid: extracted.txid }, "Duplicata bloqueada por txid");
        return { outcome: "duplicate", reason: "duplicate_txid", extracted };
      }
    }
    const byHash = await repo.findByHash(fileHash);
    if (byHash) {
      logger.info({ hash: fileHash.slice(0, 12) }, "Duplicata bloqueada por hash do arquivo");
      return { outcome: "duplicate", reason: "duplicate_hash", extracted };
    }

    const paidDate = parsePaidAt(extracted.paidAt) ?? new Date();
    const monthRef = getMonthRef(paidDate, timeZone);

    const members = await repo.listMembers(false);
    const aliases = await repo.listAliases();
    const resolution = resolvePayer(extracted.payerName, members, aliases);

    let status: "confirmed" | "pending_review" = "pending_review";
    let memberId: string | null = null;
    let notes: string | null = null;

    if (resolution.kind === "member" && extracted.confidence >= MIN_CONFIDENCE_AUTO_MATCH) {
      const alreadyPaid = await repo.findConfirmedByMemberMonth(resolution.memberId, monthRef);
      if (alreadyPaid) {
        logger.info(
          { memberId: resolution.memberId, monthRef },
          "Duplicata bloqueada: mês já confirmado para o membro",
        );
        return { outcome: "duplicate", reason: "duplicate_month", extracted };
      }
      status = "confirmed";
      memberId = resolution.memberId;
      if (resolution.via === "alias") notes = "Match automático via alias de pagador";
      if (resolution.via === "fuzzy") notes = "Match automático por similaridade de nome";
    } else if (resolution.kind === "member") {
      notes = `Confiança da IA baixa (${extracted.confidence.toFixed(2)}) — revisão necessária`;
    } else if (resolution.reason === "ambiguous_fuzzy_match") {
      notes = "Pagador ambíguo — revisão necessária";
    } else if (!extracted.payerName) {
      notes = "Pagador não identificado na extração — revisão necessária";
    }

    const { key } = await storage.save(input.buffer, input.mimeType);
    const now = new Date().toISOString();
    let row: Awaited<ReturnType<typeof repo.createReceipt>>;
    try {
      row = await repo.createReceipt({
        id: randomUUID(),
        memberId,
        monthRef,
        payerNameRaw: extracted.payerName,
        amountCents: extracted.amountCents ?? 0,
        paidAt: extracted.paidAt,
        txid: extracted.txid,
        fileHashSha256: fileHash,
        status,
        confidence: extracted.confidence,
        bankName: extracted.bankName,
        storageKey: key,
        mimeType: input.mimeType,
        source: input.source,
        whatsappSender: input.whatsappSender ?? null,
        notes,
        createdAt: now,
        reviewedAt: null,
      });
    } catch (err) {
      // Corrida de unicidade (txid/hash): remove o arquivo órfão e reporta duplicata.
      await storage.delete(key).catch(() => undefined);
      const msg = err instanceof Error ? err.message : String(err);
      if (/unique|constraint/i.test(msg)) {
        return { outcome: "duplicate", reason: "duplicate_unique_constraint", extracted };
      }
      throw err;
    }

    const memberName = memberId ? (members.find((m) => m.id === memberId)?.fullName ?? null) : null;
    logger.info(
      { receiptId: row.id, status, monthRef, payer: extracted.payerName },
      "Comprovante processado",
    );
    return {
      outcome: "created",
      extracted,
      receipt: toReceiptDTO(row, memberName),
    };
  }
}

function parsePaidAt(value: string | null): Date | null {
  if (!value) return null;
  const br = value.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2}))?/);
  if (br) {
    const [, d, m, y] = br;
    return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 12, 0));
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
