import { type ExtractedReceipt, extractedReceiptSchema } from "@ai-comprovantes/shared";
import { Groq } from "groq-sdk";
import type { ReceiptExtractor } from "../../core/ports.js";
import type { Logger } from "../../logger.js";

// Erros reais da Groq propagam com status — nunca viram "não é PIX".
export class GroqApiError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;
  constructor(message: string, opts?: { status?: number; code?: string; cause?: unknown }) {
    super(message, opts?.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = "GroqApiError";
    this.status = opts?.status;
    this.code = opts?.code;
  }
}

export class ExtractionValidationError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "ExtractionValidationError";
  }
}

interface GroqLikeClient {
  chat: {
    completions: {
      create(params: Record<string, unknown>): Promise<{
        choices: Array<{ message?: { content?: string | null } | null }>;
      }>;
    };
  };
}

const JSON_INSTRUCTION = [
  "Responda SOMENTE com JSON válido (sem markdown) no formato:",
  '{"isPix": boolean, "payerName": string|null, "amountCents": number|null, "paidAt": string|null, "txid": string|null, "bankName": string|null, "confidence": number, "rejectionReason": string|null}',
  "Regras:",
  "- amountCents é inteiro em centavos (R$ 150,00 -> 15000).",
  "- paidAt em ISO 8601 quando visível; senão null.",
  "- Se NÃO for comprovante PIX, isPix=false, demais campos null, confidence alta e rejectionReason explicando.",
  "- Nunca invente nome, valor ou txid que não estejam no documento.",
].join("\n");

export interface GroqExtractorOptions {
  apiKey: string;
  visionModel: string;
  textModel: string;
  logger: Logger;
  client?: GroqLikeClient;
}

export class GroqReceiptExtractor implements ReceiptExtractor {
  private readonly client: GroqLikeClient;
  constructor(private readonly opts: GroqExtractorOptions) {
    this.client =
      opts.client ??
      (new Groq({
        apiKey: opts.apiKey,
        timeout: 30_000,
        maxRetries: 1,
      }) as unknown as GroqLikeClient);
  }

  async extract(input: {
    buffer: Buffer;
    mimeType: string;
    fileName?: string;
  }): Promise<ExtractedReceipt> {
    const { logger } = this.opts;
    try {
      if (input.mimeType === "application/pdf") {
        const { extractText } = await import("unpdf");
        const pdf = await extractText(new Uint8Array(input.buffer));
        const text = (Array.isArray(pdf.text) ? pdf.text.join("\n") : pdf.text).slice(0, 60_000);
        const content = await this.complete(this.opts.textModel, [
          {
            role: "system",
            content: "Você extrai dados de comprovantes PIX brasileiros em JSON estrito.",
          },
          {
            role: "user",
            content: `${JSON_INSTRUCTION}\n\nTexto do comprovante:\n${text}`,
          },
        ]);
        return this.parse(content);
      }

      const dataUrl = `data:${input.mimeType};base64,${input.buffer.toString("base64")}`;
      const content = await this.complete(this.opts.visionModel, [
        {
          role: "system",
          content: "Você extrai dados de comprovantes PIX brasileiros em JSON estrito.",
        },
        {
          role: "user",
          content: [
            { type: "text", text: JSON_INSTRUCTION },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ]);
      return this.parse(content);
    } catch (err) {
      if (err instanceof GroqApiError || err instanceof ExtractionValidationError) throw err;
      const status = (err as { status?: number })?.status;
      const code = (err as { code?: string })?.code;
      const message = err instanceof Error ? err.message : String(err);
      logger.error({ status, code, err: message }, "Falha na extração via Groq");
      throw new GroqApiError(`Groq API error: ${message}`, {
        ...(typeof status === "number" ? { status } : {}),
        ...(code ? { code } : {}),
        cause: err,
      });
    }
  }

  private async complete(model: string, messages: Array<Record<string, unknown>>): Promise<string> {
    const res = await this.client.chat.completions.create({
      model,
      messages,
      temperature: 0,
      response_format: { type: "json_object" },
    });
    const content = res.choices?.[0]?.message?.content;
    if (!content) {
      throw new ExtractionValidationError("Groq retornou resposta vazia");
    }
    return content;
  }

  private parse(content: string): ExtractedReceipt {
    let json: unknown;
    try {
      const cleaned = content
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      json = JSON.parse(cleaned);
    } catch (err) {
      throw new ExtractionValidationError(
        `Resposta da Groq não é JSON válido: ${content.slice(0, 200)}`,
        err,
      );
    }
    const parsed = extractedReceiptSchema.safeParse(json);
    if (!parsed.success) {
      throw new ExtractionValidationError(
        `JSON da Groq fora do schema esperado: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      );
    }
    return parsed.data;
  }
}
