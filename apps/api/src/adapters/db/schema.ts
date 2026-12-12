import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const members = sqliteTable("members", {
  id: text("id").primaryKey(),
  fullName: text("full_name").notNull(),
  normalizedName: text("normalized_name").notNull(),
  expectedAmountCents: integer("expected_amount_cents").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const payerAliases = sqliteTable("payer_aliases", {
  id: text("id").primaryKey(),
  memberId: text("member_id")
    .notNull()
    .references(() => members.id),
  aliasName: text("alias_name").notNull(),
  normalizedAlias: text("normalized_alias").notNull().unique(),
  createdAt: text("created_at").notNull(),
});

export const receipts = sqliteTable("receipts", {
  id: text("id").primaryKey(),
  memberId: text("member_id").references(() => members.id),
  monthRef: text("month_ref").notNull(),
  payerNameRaw: text("payer_name_raw"),
  amountCents: integer("amount_cents").notNull(),
  paidAt: text("paid_at"),
  txid: text("txid").unique(),
  fileHashSha256: text("file_hash_sha256").notNull().unique(),
  status: text("status", { enum: ["confirmed", "pending_review", "rejected"] }).notNull(),
  confidence: real("confidence").notNull(),
  bankName: text("bank_name"),
  storageKey: text("storage_key").notNull(),
  mimeType: text("mime_type").notNull(),
  source: text("source", { enum: ["whatsapp", "web_upload", "demo_simulator"] }).notNull(),
  whatsappSender: text("whatsapp_sender"),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
  reviewedAt: text("reviewed_at"),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  expected_amount_cents INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payer_aliases (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  alias_name TEXT NOT NULL,
  normalized_alias TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  member_id TEXT REFERENCES members(id),
  month_ref TEXT NOT NULL,
  payer_name_raw TEXT,
  amount_cents INTEGER NOT NULL,
  paid_at TEXT,
  txid TEXT UNIQUE,
  file_hash_sha256 TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('confirmed','pending_review','rejected')),
  confidence REAL NOT NULL,
  bank_name TEXT,
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('whatsapp','web_upload','demo_simulator')),
  whatsapp_sender TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_receipts_member_month ON receipts(member_id, month_ref, status);
CREATE INDEX IF NOT EXISTS idx_receipts_status ON receipts(status);
CREATE INDEX IF NOT EXISTS idx_receipts_month ON receipts(month_ref);
CREATE INDEX IF NOT EXISTS idx_alias_member ON payer_aliases(member_id);
`;
