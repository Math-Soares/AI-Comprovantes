import { beforeAll, describe, expect, it } from "vitest";
import { type TestContext, makeTestContext } from "../test-helpers.js";
import { buildMarkerBuffer } from "./demo-scenarios.js";

let ctx: TestContext;
let memberId: string;

function markerBuffer(fields: Record<string, string>): Buffer {
  return buildMarkerBuffer({
    IS_PIX: "true",
    BANK: "Banco Teste",
    PAID_AT: "2026-06-10T15:00:00.000Z",
    CONFIDENCE: "0.97",
    ...fields,
  });
}

beforeAll(async () => {
  ctx = await makeTestContext();
  const member = await ctx.repo.createMember({ fullName: "Ana Souza", expectedAmountCents: 15000 });
  memberId = member.id;
  await ctx.repo.createAlias({ memberId, aliasName: "Maria Souza" });
});

describe("ReceiptPipeline deduplicação e matching", () => {
  it("confirma match exato com acentos normalizados", async () => {
    const out = await ctx.pipeline.ingest({
      buffer: markerBuffer({ PAYER: "ANA SOUZA", AMOUNT_CENTS: "15000", TXID: "TX-EXACT-1" }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.outcome).toBe("created");
    expect(out.receipt?.status).toBe("confirmed");
    expect(out.receipt?.memberId).toBe(memberId);
    expect(out.receipt?.monthRef).toBe("2026-06");
  });

  it("bloqueia duplicata por txid", async () => {
    const out = await ctx.pipeline.ingest({
      buffer: markerBuffer({
        PAYER: "Ana Souza",
        AMOUNT_CENTS: "15000",
        TXID: "TX-EXACT-1",
        SALT: "different-content",
      }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.outcome).toBe("duplicate");
    expect(out.reason).toBe("duplicate_txid");
  });

  it("bloqueia duplicata por hash do arquivo (sem txid)", async () => {
    const buf = markerBuffer({ PAYER: "Bruno Lima", AMOUNT_CENTS: "15000", CONFIDENCE: "0.9" });
    const first = await ctx.pipeline.ingest({
      buffer: buf,
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(first.outcome).toBe("created");
    const second = await ctx.pipeline.ingest({
      buffer: buf,
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(second.outcome).toBe("duplicate");
    expect(second.reason).toBe("duplicate_hash");
  });

  it("bloqueia segundo comprovante confirmado no mesmo mês/membro", async () => {
    const out = await ctx.pipeline.ingest({
      buffer: markerBuffer({ PAYER: "Ana Souza", AMOUNT_CENTS: "15000", TXID: "TX-EXACT-2" }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.outcome).toBe("duplicate");
    expect(out.reason).toBe("duplicate_month");
  });

  it("match via alias confirma automaticamente", async () => {
    const out = await ctx.pipeline.ingest({
      buffer: markerBuffer({
        PAYER: "Maria Souza",
        AMOUNT_CENTS: "15000",
        TXID: "TX-ALIAS-1",
        PAID_AT: "2026-07-10T15:00:00.000Z",
      }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.outcome).toBe("created");
    expect(out.receipt?.status).toBe("confirmed");
    expect(out.receipt?.memberId).toBe(memberId);
  });

  it("confiança baixa manda para revisão mesmo com match exato", async () => {
    const out = await ctx.pipeline.ingest({
      buffer: markerBuffer({
        PAYER: "Ana Souza",
        AMOUNT_CENTS: "15000",
        TXID: "TX-LOWCONF-1",
        PAID_AT: "2026-08-10T15:00:00.000Z",
        CONFIDENCE: "0.5",
      }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.outcome).toBe("created");
    expect(out.receipt?.status).toBe("pending_review");
  });

  it("pagador desconhecido vai para revisão", async () => {
    const out = await ctx.pipeline.ingest({
      buffer: markerBuffer({
        PAYER: "Fernanda Lima",
        AMOUNT_CENTS: "15000",
        TXID: "TX-THIRD-1",
        PAID_AT: "2026-09-10T15:00:00.000Z",
      }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.receipt?.status).toBe("pending_review");
    expect(out.receipt?.memberId).toBeNull();
  });

  it("data pt-BR '01/12/2026 00:30' mantém a competência 2026-12 em qualquer fuso do servidor", async () => {
    const out = await ctx.pipeline.ingest({
      buffer: markerBuffer({
        PAYER: "Zelia Prado",
        AMOUNT_CENTS: "15000",
        TXID: "TX-BRDATE-1",
        PAID_AT: "01/12/2026 00:30",
      }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.outcome).toBe("created");
    expect(out.receipt?.monthRef).toBe("2026-12");
  });

  it("não-PIX é ignorado sem persistir", async () => {
    const before = (await ctx.repo.listReceipts()).length;
    const out = await ctx.pipeline.ingest({
      buffer: buildMarkerBuffer({ IS_PIX: "false", REJECTION_REASON: "not_a_pix_receipt" }),
      mimeType: "image/svg+xml",
      source: "web_upload",
    });
    expect(out.outcome).toBe("not_pix");
    expect((await ctx.repo.listReceipts()).length).toBe(before);
  });
});
