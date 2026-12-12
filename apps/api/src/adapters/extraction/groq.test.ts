import { describe, expect, it } from "vitest";
import { createLogger } from "../../logger.js";
import { ExtractionValidationError, GroqApiError, GroqReceiptExtractor } from "./groq.js";

const logger = createLogger("silent");
const img = { buffer: Buffer.from("fake-image"), mimeType: "image/jpeg" };

function extractorWith(content: string) {
  return new GroqReceiptExtractor({
    apiKey: "test-key",
    visionModel: "vision-model",
    textModel: "text-model",
    logger,
    client: {
      chat: {
        completions: {
          async create() {
            return { choices: [{ message: { content } }] };
          },
        },
      },
    },
  });
}

describe("GroqReceiptExtractor", () => {
  it("parseia JSON válido dentro do schema Zod", async () => {
    const ex = extractorWith(
      JSON.stringify({
        isPix: true,
        payerName: "Ana Souza",
        amountCents: 15000,
        paidAt: "2026-06-10T15:00:00.000Z",
        txid: "TX1",
        bankName: "Banco X",
        confidence: 0.98,
        rejectionReason: null,
      }),
    );
    const out = await ex.extract(img);
    expect(out.isPix).toBe(true);
    expect(out.amountCents).toBe(15000);
  });

  it("JSON fora do schema lança erro de validação (não vira 'não é PIX')", async () => {
    const ex = extractorWith(JSON.stringify({ foo: "bar" }));
    await expect(ex.extract(img)).rejects.toBeInstanceOf(ExtractionValidationError);
  });

  it("erro real da API (429) propaga com status preservado", async () => {
    const ex = new GroqReceiptExtractor({
      apiKey: "test-key",
      visionModel: "vision-model",
      textModel: "text-model",
      logger,
      client: {
        chat: {
          completions: {
            async create() {
              const err = new Error("Rate limited") as Error & { status: number };
              err.status = 429;
              throw err;
            },
          },
        },
      },
    });
    await expect(ex.extract(img)).rejects.toMatchObject({
      name: "GroqApiError",
      status: 429,
    });
    await expect(ex.extract(img)).rejects.toBeInstanceOf(GroqApiError);
  });

  it("erro de modelo inválido (400) não é convertido em isPix=false", async () => {
    const ex = new GroqReceiptExtractor({
      apiKey: "test-key",
      visionModel: "modelo-inexistente",
      textModel: "text-model",
      logger,
      client: {
        chat: {
          completions: {
            async create() {
              const err = new Error("model not found") as Error & { status: number };
              err.status = 400;
              throw err;
            },
          },
        },
      },
    });
    const result = await ex.extract(img).catch((e: unknown) => e);
    expect(result).toBeInstanceOf(GroqApiError);
    expect((result as GroqApiError).status).toBe(400);
  });
});
