import type {
  HealthResponse,
  MatrixResponse,
  MemberDTO,
  ReceiptDTO,
  SimulateScenario,
} from "@ai-comprovantes/shared";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    const message =
      (typeof body.message === "string" && body.message) ||
      (status === 401 ? "Sessão expirada — faça login novamente" : `Erro ${status}`);
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = typeof body.error === "string" ? body.error : "unknown";
    this.body = body;
  }
}

async function parseBody(res: Response): Promise<Record<string, unknown>> {
  try {
    const data = (await res.json()) as unknown;
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const body = await parseBody(res);
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export interface ReceiptListParams {
  status?: string;
  monthRef?: string;
  memberId?: string;
  search?: string;
  year?: number;
}

export const api = {
  health: () => request<HealthResponse>("/health"),
  me: () => request<{ user: { username: string }; demoMode: boolean }>("/api/auth/me"),
  login: (username: string, password: string) =>
    request<{ user: { username: string }; demoMode: boolean }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  demoLogin: () =>
    request<{ user: { username: string }; demoMode: boolean }>("/api/auth/demo-login", {
      method: "POST",
    }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  matrix: (year: number) => request<MatrixResponse>(`/api/dashboard/matrix?year=${year}`),
  receipts: (params: ReceiptListParams = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<{ receipts: ReceiptDTO[] }>(`/api/receipts${suffix}`);
  },
  receipt: (id: string) => request<{ receipt: ReceiptDTO }>(`/api/receipts/${id}`),
  fileUrl: (id: string) => `/api/receipts/${id}/file`,
  upload: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/receipts/upload", {
      method: "POST",
      credentials: "include",
      body: form,
    });
    const body = await parseBody(res);
    if (!res.ok) throw new ApiError(res.status, body);
    return body as { receipt: ReceiptDTO };
  },
  review: (
    id: string,
    payload: { action: "approve" | "reject"; memberId?: string; saveAlias?: boolean },
  ) =>
    request<{ receipt: ReceiptDTO }>(`/api/receipts/${id}/review`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteReceipt: (id: string) =>
    request<{ ok: boolean }>(`/api/receipts/${id}`, { method: "DELETE" }),
  exportCsvUrl: (year: number, month?: string) =>
    `/api/export/csv?year=${year}${month ? `&month=${month}` : ""}`,

  members: (includeInactive = false) =>
    request<{ members: MemberDTO[] }>(`/api/members?includeInactive=${includeInactive}`),
  createMember: (input: { fullName: string; expectedAmountCents: number }) =>
    request<{ member: MemberDTO }>("/api/members", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateMember: (
    id: string,
    patch: { fullName?: string; expectedAmountCents?: number; active?: boolean },
  ) =>
    request<{ member: MemberDTO }>(`/api/members/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteMember: (id: string) =>
    request<{ member: MemberDTO }>(`/api/members/${id}`, { method: "DELETE" }),

  aliases: () =>
    request<{
      aliases: Array<{
        id: string;
        memberId: string;
        aliasName: string;
        memberName: string | null;
        createdAt: string;
      }>;
    }>("/api/payer-aliases"),
  createAlias: (input: { memberId: string; aliasName: string }) =>
    request<{ alias: unknown }>("/api/payer-aliases", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  deleteAlias: (id: string) =>
    request<{ ok: boolean }>(`/api/payer-aliases/${id}`, { method: "DELETE" }),

  settings: () =>
    request<{ groupJid: string; defaultExpectedAmountCents: number }>("/api/settings"),
  updateSettings: (patch: { groupJid?: string; defaultExpectedAmountCents?: number }) =>
    request<{ groupJid: string; defaultExpectedAmountCents: number }>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  whatsappStatus: () =>
    request<{
      enabled: boolean;
      connected: boolean;
      messagesReceived: number;
      messagesProcessed: number;
      errors: number;
      reconnections: number;
      hasQr: boolean;
      groupJid: string;
      demoMode: boolean;
    }>("/api/whatsapp/status"),
  whatsappQr: () =>
    request<{ enabled: boolean; connected: boolean; qrDataUrl: string | null; demoMode: boolean }>(
      "/api/whatsapp/qr",
    ),

  simulate: (scenario: SimulateScenario) =>
    request<{
      scenario: SimulateScenario;
      label: string;
      outcome: "created" | "duplicate" | "not_pix";
      reason: string | null;
      receipt: ReceiptDTO | null;
    }>("/api/demo/simulate", {
      method: "POST",
      body: JSON.stringify({ scenario }),
    }),
  resetDemo: () => request<{ ok: boolean }>("/api/demo/reset", { method: "POST" }),
};
