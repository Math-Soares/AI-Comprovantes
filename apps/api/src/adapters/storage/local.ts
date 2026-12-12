import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { extensionForMime } from "../../core/mime.js";
import type { FileStorage } from "../../core/ports.js";

export class LocalFileStorage implements FileStorage {
  constructor(private readonly baseDir: string) {}

  private async ensureDir(): Promise<string> {
    await mkdir(this.baseDir, { recursive: true });
    return this.baseDir;
  }

  private safePath(key: string): string {
    return resolve(this.baseDir, basename(key));
  }

  async save(buffer: Buffer, mimeType: string): Promise<{ key: string }> {
    await this.ensureDir();
    const key = `${randomUUID()}${extensionForMime(mimeType)}`;
    await writeFile(this.safePath(key), buffer);
    return { key };
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.safePath(key));
  }

  async delete(key: string): Promise<void> {
    await unlink(this.safePath(key)).catch(() => undefined);
  }
}
