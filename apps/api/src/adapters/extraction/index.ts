import type { AppConfig } from "../../config.js";
import type { ReceiptExtractor } from "../../core/ports.js";
import type { Logger } from "../../logger.js";
import { GroqReceiptExtractor } from "./groq.js";
import { MockReceiptExtractor } from "./mock.js";

export function createExtractor(config: AppConfig, logger: Logger): ReceiptExtractor {
  if (!config.demoMode && config.groqApiKey) {
    return new GroqReceiptExtractor({
      apiKey: config.groqApiKey,
      visionModel: config.groqVisionModel,
      textModel: config.groqTextModel,
      logger,
    });
  }
  return new MockReceiptExtractor();
}
