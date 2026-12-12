import { z } from "zod";

export const extractedReceiptSchema = z.object({
  isPix: z.boolean(),
  payerName: z.string().min(1).nullable(),
  amountCents: z.number().int().nonnegative().nullable(),
  paidAt: z.string().min(1).nullable(),
  txid: z.string().min(1).nullable(),
  bankName: z.string().min(1).nullable(),
  confidence: z.number().min(0).max(1),
  rejectionReason: z.string().min(1).nullable(),
});
export type ExtractedReceipt = z.infer<typeof extractedReceiptSchema>;

export const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const createMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  expectedAmountCents: z.number().int().nonnegative(),
});
export type CreateMemberInput = z.infer<typeof createMemberSchema>;

export const updateMemberSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    expectedAmountCents: z.number().int().nonnegative().optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nada para atualizar" });
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

export const createAliasSchema = z.object({
  memberId: z.string().min(1),
  aliasName: z.string().trim().min(2).max(120),
});
export type CreateAliasInput = z.infer<typeof createAliasSchema>;

export const reviewReceiptSchema = z.object({
  action: z.enum(["approve", "reject"]),
  memberId: z.string().min(1).optional(),
  saveAlias: z.boolean().optional().default(false),
});
export type ReviewReceiptInput = z.infer<typeof reviewReceiptSchema>;

export const updateSettingsSchema = z
  .object({
    groupJid: z.string().trim().max(120).optional(),
    defaultExpectedAmountCents: z.number().int().nonnegative().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Nada para atualizar" });
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

export const simulateScenarioSchema = z.enum(["pix_normal", "third_party", "duplicate", "not_pix"]);
export type SimulateScenario = z.infer<typeof simulateScenarioSchema>;

export const simulateSchema = z.object({
  scenario: simulateScenarioSchema,
});
export type SimulateInput = z.infer<typeof simulateSchema>;

export const receiptStatusSchema = z.enum(["confirmed", "pending_review", "rejected"]);
export type ReceiptStatus = z.infer<typeof receiptStatusSchema>;

export type ReceiptSource = "whatsapp" | "web_upload" | "demo_simulator";

export interface MemberDTO {
  id: string;
  fullName: string;
  expectedAmountCents: number;
  active: boolean;
  createdAt: string;
}

export interface AliasDTO {
  id: string;
  memberId: string;
  aliasName: string;
  createdAt: string;
}

export interface ReceiptDTO {
  id: string;
  memberId: string | null;
  memberName: string | null;
  monthRef: string;
  payerNameRaw: string | null;
  amountCents: number;
  paidAt: string | null;
  txid: string | null;
  status: ReceiptStatus;
  confidence: number;
  bankName: string | null;
  mimeType: string;
  source: ReceiptSource;
  whatsappSender: string | null;
  notes: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export type MatrixCellStatus = "confirmed" | "pending_review" | "missing";

export interface MatrixCell {
  status: MatrixCellStatus;
  receiptId: string | null;
  amountCents: number | null;
}

export interface MatrixRow {
  memberId: string;
  fullName: string;
  expectedAmountCents: number;
  cells: Record<string, MatrixCell>;
}

export interface MatrixResponse {
  year: number;
  months: string[];
  members: MatrixRow[];
  summary: {
    yearTotalCents: number;
    currentMonthRef: string;
    currentMonthTotalCents: number;
    currentMonthRate: number;
    pendingReviewCount: number;
    confirmedCountYear: number;
  };
}

export interface HealthResponse {
  status: string;
  uptimeSeconds: number;
  mode: "demo" | "production";
  demoMode: boolean;
  database: { connected: boolean };
  whatsapp: {
    enabled: boolean;
    connected: boolean;
    messagesReceived: number;
    messagesProcessed: number;
    errors: number;
  };
}

export interface PipelineOutcome {
  outcome: "created" | "duplicate" | "not_pix";
  reason?: string;
  receipt?: ReceiptDTO;
  extracted?: ExtractedReceipt;
}
