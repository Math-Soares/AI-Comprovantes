import { randomUUID } from "node:crypto";
import {
  type AliasDTO,
  type MemberDTO,
  type UpdateMemberInput,
  normalizeName,
} from "@ai-comprovantes/shared";
import { and, count, desc, eq, isNotNull, like, or } from "drizzle-orm";
import type { ReceiptFilters, ReceiptRepository, ReceiptRow } from "../../core/ports.js";
import type { Db } from "./client.js";
import { members, payerAliases, receipts, settings } from "./schema.js";

type MemberRow = typeof members.$inferSelect;
type ReceiptDbRow = typeof receipts.$inferSelect;

export class AliasConflictError extends Error {
  constructor(aliasName: string) {
    super(`Alias "${aliasName}" já pertence a outro membro`);
    this.name = "AliasConflictError";
  }
}

function toMember(row: MemberRow): MemberDTO {
  return {
    id: row.id,
    fullName: row.fullName,
    expectedAmountCents: row.expectedAmountCents,
    active: row.active,
    createdAt: row.createdAt,
  };
}

function toRow(row: ReceiptDbRow): ReceiptRow {
  return {
    id: row.id,
    memberId: row.memberId,
    monthRef: row.monthRef,
    payerNameRaw: row.payerNameRaw,
    amountCents: row.amountCents,
    paidAt: row.paidAt,
    txid: row.txid,
    fileHashSha256: row.fileHashSha256,
    status: row.status,
    confidence: row.confidence,
    bankName: row.bankName,
    storageKey: row.storageKey,
    mimeType: row.mimeType,
    source: row.source,
    whatsappSender: row.whatsappSender,
    notes: row.notes,
    createdAt: row.createdAt,
    reviewedAt: row.reviewedAt,
  };
}

export class DrizzleReceiptRepository implements ReceiptRepository {
  constructor(private readonly db: Db) {}

  async ping(): Promise<boolean> {
    try {
      const client = (this.db as unknown as { $client: { execute(s: string): Promise<unknown> } })
        .$client;
      await client.execute("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async listMembers(includeInactive = false): Promise<MemberDTO[]> {
    const rows = includeInactive
      ? await this.db.select().from(members)
      : await this.db.select().from(members).where(eq(members.active, true));
    return rows.map(toMember).sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR"));
  }

  async getMember(id: string): Promise<MemberDTO | null> {
    const rows = await this.db.select().from(members).where(eq(members.id, id)).limit(1);
    return rows[0] ? toMember(rows[0]) : null;
  }

  async createMember(input: { fullName: string; expectedAmountCents: number }): Promise<MemberDTO> {
    const now = new Date().toISOString();
    const row = {
      id: randomUUID(),
      fullName: input.fullName.trim(),
      normalizedName: normalizeName(input.fullName),
      expectedAmountCents: input.expectedAmountCents,
      active: true,
      createdAt: now,
    };
    await this.db.insert(members).values(row);
    return toMember(row);
  }

  async updateMember(id: string, patch: UpdateMemberInput): Promise<MemberDTO | null> {
    const existing = await this.getMember(id);
    if (!existing) return null;
    const values: Partial<MemberRow> = {};
    if (patch.fullName !== undefined) {
      values.fullName = patch.fullName.trim();
      values.normalizedName = normalizeName(patch.fullName);
    }
    if (patch.expectedAmountCents !== undefined) {
      values.expectedAmountCents = patch.expectedAmountCents;
    }
    if (patch.active !== undefined) values.active = patch.active;
    await this.db.update(members).set(values).where(eq(members.id, id));
    return this.getMember(id);
  }

  async listAliases(memberId?: string): Promise<AliasDTO[]> {
    const rows = memberId
      ? await this.db.select().from(payerAliases).where(eq(payerAliases.memberId, memberId))
      : await this.db.select().from(payerAliases);
    return rows.map((r) => ({
      id: r.id,
      memberId: r.memberId,
      aliasName: r.aliasName,
      createdAt: r.createdAt,
    }));
  }

  async createAlias(input: { memberId: string; aliasName: string }): Promise<AliasDTO> {
    const normalizedAlias = normalizeName(input.aliasName);
    const existing = await this.db
      .select()
      .from(payerAliases)
      .where(eq(payerAliases.normalizedAlias, normalizedAlias))
      .limit(1);
    if (existing[0]) {
      if (existing[0].memberId !== input.memberId) {
        throw new AliasConflictError(input.aliasName);
      }
      return {
        id: existing[0].id,
        memberId: existing[0].memberId,
        aliasName: existing[0].aliasName,
        createdAt: existing[0].createdAt,
      };
    }
    const row = {
      id: randomUUID(),
      memberId: input.memberId,
      aliasName: input.aliasName.trim(),
      normalizedAlias,
      createdAt: new Date().toISOString(),
    };
    await this.db.insert(payerAliases).values(row);
    return {
      id: row.id,
      memberId: row.memberId,
      aliasName: row.aliasName,
      createdAt: row.createdAt,
    };
  }

  async deleteAlias(id: string): Promise<boolean> {
    const deleted = await this.db.delete(payerAliases).where(eq(payerAliases.id, id)).returning();
    return deleted.length > 0;
  }

  async findByTxid(txid: string): Promise<ReceiptRow | null> {
    const rows = await this.db.select().from(receipts).where(eq(receipts.txid, txid)).limit(1);
    return rows[0] ? toRow(rows[0]) : null;
  }

  async findByHash(hash: string): Promise<ReceiptRow | null> {
    const rows = await this.db
      .select()
      .from(receipts)
      .where(eq(receipts.fileHashSha256, hash))
      .limit(1);
    return rows[0] ? toRow(rows[0]) : null;
  }

  async findConfirmedByMemberMonth(memberId: string, monthRef: string): Promise<ReceiptRow | null> {
    const rows = await this.db
      .select()
      .from(receipts)
      .where(
        and(
          eq(receipts.memberId, memberId),
          eq(receipts.monthRef, monthRef),
          eq(receipts.status, "confirmed"),
        ),
      )
      .limit(1);
    return rows[0] ? toRow(rows[0]) : null;
  }

  async latestConfirmedWithTxid(): Promise<ReceiptRow | null> {
    const rows = await this.db
      .select()
      .from(receipts)
      .where(and(eq(receipts.status, "confirmed"), isNotNull(receipts.txid)))
      .orderBy(desc(receipts.createdAt))
      .limit(1);
    return rows[0] ? toRow(rows[0]) : null;
  }

  async createReceipt(row: ReceiptRow): Promise<ReceiptRow> {
    await this.db.insert(receipts).values(row);
    return row;
  }

  async getReceipt(id: string): Promise<ReceiptRow | null> {
    const rows = await this.db.select().from(receipts).where(eq(receipts.id, id)).limit(1);
    return rows[0] ? toRow(rows[0]) : null;
  }

  async listReceipts(filters: ReceiptFilters = {}): Promise<ReceiptRow[]> {
    const conditions = [];
    if (filters.status)
      conditions.push(eq(receipts.status, filters.status as ReceiptRow["status"]));
    if (filters.monthRef) conditions.push(eq(receipts.monthRef, filters.monthRef));
    if (filters.memberId) conditions.push(eq(receipts.memberId, filters.memberId));
    if (filters.year) conditions.push(like(receipts.monthRef, `${filters.year}-%`));
    if (filters.search) {
      const term = `%${filters.search}%`;
      conditions.push(
        or(
          like(receipts.payerNameRaw, term),
          like(receipts.txid, term),
          like(receipts.bankName, term),
        ),
      );
    }
    const rows =
      conditions.length > 0
        ? await this.db
            .select()
            .from(receipts)
            .where(and(...conditions))
            .orderBy(desc(receipts.createdAt))
        : await this.db.select().from(receipts).orderBy(desc(receipts.createdAt));
    return rows.map(toRow);
  }

  async updateReceipt(id: string, patch: Partial<ReceiptRow>): Promise<ReceiptRow | null> {
    const existing = await this.getReceipt(id);
    if (!existing) return null;
    const values: Partial<ReceiptDbRow> = { ...patch };
    await this.db.update(receipts).set(values).where(eq(receipts.id, id));
    return this.getReceipt(id);
  }

  async deleteReceipt(id: string): Promise<boolean> {
    const deleted = await this.db.delete(receipts).where(eq(receipts.id, id)).returning();
    return deleted.length > 0;
  }

  async countPending(): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(receipts)
      .where(eq(receipts.status, "pending_review"));
    return rows[0]?.value ?? 0;
  }

  async getSetting(key: string): Promise<string | null> {
    const rows = await this.db.select().from(settings).where(eq(settings.key, key)).limit(1);
    return rows[0]?.value ?? null;
  }

  async setSetting(key: string, value: string): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .insert(settings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: now } });
  }

  async clearAll(): Promise<void> {
    await this.db.delete(receipts);
    await this.db.delete(payerAliases);
    await this.db.delete(members);
    await this.db.delete(settings);
  }
}
