import type { AppConfig } from "../../config.js";
import type { FileStorage } from "../../core/ports.js";
import { LocalFileStorage } from "./local.js";
import { R2FileStorage } from "./r2.js";

export function createFileStorage(config: AppConfig): FileStorage {
  if (config.r2) return new R2FileStorage(config.r2);
  return new LocalFileStorage(config.uploadsDir);
}
