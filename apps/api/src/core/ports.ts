import type {
  AliasDTO,
  ExtractedReceipt,
  MemberDTO,
  ReceiptDTO,
  ReceiptSource,
  UpdateMemberInput,
} from "@ai-comprovantes/shared";

export interface ReceiptExtractor {
  extract(input: {
    buffer: Buffer;
    mimeType: string;
    fileName?: string;
  }): Promise<ExtractedReceipt>;
}

export interface FileStorage {
  save(buffer: Buffer, mimeType: string): Promise<{ key: string }>;
  read(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

export interface WhatsAppPort {
  start(): Promise<void>;
  stop(): Promise<void>;
  getStatus(): WhatsAppStatus;
  getQrDataUrl(): Promise<string | null>;
}

export interface WhatsAppStatus {
  enabled: boolean;
  connected: boolean;
  messagesReceived: number;
  messagesProcessed: number;
  errors: number;
  reconnections: number;
  hasQr: boolean;
}

export const DISABLED_WHATSAPP: WhatsAppPort = {
  async start() {},
  async stop() {},
  getStatus: () => ({
    enabled: false,
    connected: false,
    messagesReceived: 0,
    messagesProcessed: 0,
    errors: 0,
    reconnections: 0,
    hasQr: false,
  }),
  async getQrDataUrl() {
    return null;
  },
};

export interface ReceiptRow {
  id: string;
  memberId: string | null;
  monthRef: string;
  payerNameRaw: string | null;
  amountCents: number;
  paidAt: string | null;
  txid: string | null;
  fileHashSha256: string;
  status: "confirmed" | "pending_review" | "rejected";
  confidence: number;
  bankName: string | null;
  storageKey: string;
  mimeType: string;
  source: ReceiptSource;
  whatsappSender: string | null;
  notes: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface ReceiptFilters {
  status?: string;
  monthRef?: string;
  memberId?: string;
  search?: string;
  year?: number;
}

export interface ReceiptRepository {
  ping(): Promise<boolean>;
  listMembers(includeInactive?: boolean): Promise<MemberDTO[]>;
  getMember(id: string): Promise<MemberDTO | null>;
  createMember(input: { fullName: string; expectedAmountCents: number }): Promise<MemberDTO>;
  updateMember(id: string, patch: UpdateMemberInput): Promise<MemberDTO | null>;
  listAliases(memberId?: string): Promise<AliasDTO[]>;
  createAlias(input: { memberId: string; aliasName: string }): Promise<AliasDTO>;
  deleteAlias(id: string): Promise<boolean>;
  findByTxid(txid: string): Promise<ReceiptRow | null>;
  findByHash(hash: string): Promise<ReceiptRow | null>;
  findConfirmedByMemberMonth(memberId: string, monthRef: string): Promise<ReceiptRow | null>;
  latestConfirmedWithTxid(): Promise<ReceiptRow | null>;
  createReceipt(row: ReceiptRow): Promise<ReceiptRow>;
  getReceipt(id: string): Promise<ReceiptRow | null>;
  listReceipts(filters?: ReceiptFilters): Promise<ReceiptRow[]>;
  updateReceipt(id: string, patch: Partial<ReceiptRow>): Promise<ReceiptRow | null>;
  deleteReceipt(id: string): Promise<boolean>;
  countPending(): Promise<number>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
  clearAll(): Promise<void>;
}

export function toReceiptDTO(row: ReceiptRow, memberName: string | null): ReceiptDTO {
  return {
    id: row.id,
    memberId: row.memberId,
    memberName,
    monthRef: row.monthRef,
    payerNameRaw: row.payerNameRaw,
    amountCents: row.amountCents,
    paidAt: row.paidAt,
    txid: row.txid,
    status: row.status,
    confidence: row.confidence,
    bankName: row.bankName,
    mimeType: row.mimeType,
    source: row.source,
    whatsappSender: row.whatsappSender,
    notes: row.notes,
    createdAt: row.createdAt,
    reviewedAt: row.reviewedAt,
  };
}
