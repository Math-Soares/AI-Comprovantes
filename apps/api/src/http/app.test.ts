import { beforeAll, describe, expect, it } from "vitest";
import { buildMarkerBuffer } from "../core/demo-scenarios.js";
import { type TestContext, authHeaders, loginAsDemo, makeTestContext } from "../test-helpers.js";

let ctx: TestContext;
let token: string;

beforeAll(async () => {
  ctx = await makeTestContext({ seed: true });
  token = await loginAsDemo(ctx.app);
});

describe("isolamento de rotas privadas (401 sem token)", () => {
  it("exige auth em receipts, matriz, arquivo, whatsapp e membros", async () => {
    for (const path of [
      "/api/receipts",
      "/api/dashboard/matrix?year=2026",
      "/api/members",
      "/api/whatsapp/status",
      "/api/whatsapp/qr",
      "/api/settings",
      "/api/export/csv?year=2026",
    ]) {
      const res = await ctx.app.request(path);
      expect(res.status, path).toBe(401);
    }
    const fileRes = await ctx.app.request("/api/receipts/qualquer-id/file");
    expect(fileRes.status).toBe(401);
  });

  it("health é público e expõe demoMode", async () => {
    const res = await ctx.app.request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { demoMode: boolean; mode: string };
    expect(body.demoMode).toBe(true);
    expect(body.mode).toBe("demo");
  });

  it("login com credenciais erradas retorna 401", async () => {
    const res = await ctx.app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "errada" }),
    });
    expect(res.status).toBe(401);
  });
});

describe("matriz 12 meses", () => {
  it("retorna 12 competências, membros e resumo financeiro", async () => {
    const res = await ctx.app.request("/api/dashboard/matrix?year=2026", {
      headers: authHeaders(token),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      months: string[];
      members: Array<{ cells: Record<string, { status: string }> }>;
      summary: { pendingReviewCount: number; yearTotalCents: number };
    };
    expect(body.months).toHaveLength(12);
    expect(body.months[0]).toBe("2026-01");
    expect(body.months[11]).toBe("2026-12");
    expect(body.members.length).toBeGreaterThanOrEqual(8);
    expect(body.members[0]?.cells["2026-01"]).toBeDefined();
    expect(body.summary.pendingReviewCount).toBeGreaterThanOrEqual(2);
    expect(body.summary.yearTotalCents).toBeGreaterThan(0);
  });
});

describe("conflito de alias entre membros", () => {
  it("alias já vinculado a outro membro retorna 409; mesmo membro é idempotente", async () => {
    const membersRes = await ctx.app.request("/api/members", { headers: authHeaders(token) });
    const members = (
      (await membersRes.json()) as { members: Array<{ id: string; fullName: string }> }
    ).members;
    const ana = members.find((m) => m.fullName === "Ana Souza");
    const bruno = members.find((m) => m.fullName === "Bruno Lima");
    expect(ana && bruno).toBeTruthy();

    const conflict = await ctx.app.request("/api/payer-aliases", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: bruno?.id, aliasName: "Maria Souza" }),
    });
    expect(conflict.status).toBe(409);

    const idempotent = await ctx.app.request("/api/payer-aliases", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: ana?.id, aliasName: "Maria Souza" }),
    });
    expect(idempotent.status).toBe(201);
  });
});

describe("simulador demo + revisão com alias", () => {
  it("third_party cai na revisão; aprovar com alias faz o próximo confirmar sozinho", async () => {
    const sim1 = await ctx.app.request("/api/demo/simulate", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ scenario: "third_party" }),
    });
    expect(sim1.status).toBe(200);
    const body1 = (await sim1.json()) as {
      outcome: string;
      receipt: { id: string; status: string } | null;
    };
    expect(body1.outcome).toBe("created");
    expect(body1.receipt?.status).toBe("pending_review");
    const receiptId = body1.receipt?.id as string;

    const membersRes = await ctx.app.request("/api/members", { headers: authHeaders(token) });
    const members = (
      (await membersRes.json()) as { members: Array<{ id: string; fullName: string }> }
    ).members;
    const ana = members.find((m) => m.fullName === "Ana Souza");
    expect(ana).toBeDefined();

    const review = await ctx.app.request(`/api/receipts/${receiptId}/review`, {
      method: "PATCH",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve", memberId: ana?.id, saveAlias: true }),
    });
    expect(review.status).toBe(200);
    const reviewed = ((await review.json()) as { receipt: { status: string; memberId: string } })
      .receipt;
    expect(reviewed.status).toBe("confirmed");
    expect(reviewed.memberId).toBe(ana?.id);

    const aliasesRes = await ctx.app.request("/api/payer-aliases", { headers: authHeaders(token) });
    const aliases = (
      (await aliasesRes.json()) as {
        aliases: Array<{ aliasName: string; memberId: string }>;
      }
    ).aliases;
    expect(aliases.some((a) => a.aliasName === "Fernanda Lima" && a.memberId === ana?.id)).toBe(
      true,
    );

    const sim2 = await ctx.app.request("/api/demo/simulate", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ scenario: "third_party" }),
    });
    const body2 = (await sim2.json()) as {
      outcome: string;
      reason: string | null;
      receipt: { status: string; memberId: string | null } | null;
    };
    if (body2.outcome === "created") {
      expect(body2.receipt?.status).toBe("confirmed");
      expect(body2.receipt?.memberId).toBe(ana?.id);
    } else {
      expect(body2.outcome).toBe("duplicate");
      expect(body2.reason).toBe("duplicate_month");
    }
  });

  it("cenário duplicado é bloqueado", async () => {
    const res = await ctx.app.request("/api/demo/simulate", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ scenario: "duplicate" }),
    });
    const body = (await res.json()) as { outcome: string };
    expect(body.outcome).toBe("duplicate");
  });

  it("cenário não-pix é ignorado", async () => {
    const res = await ctx.app.request("/api/demo/simulate", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ scenario: "not_pix" }),
    });
    const body = (await res.json()) as { outcome: string; receipt: unknown };
    expect(body.outcome).toBe("not_pix");
    expect(body.receipt).toBeNull();
  });
});

describe("upload, arquivo autenticado e CSV", () => {
  const pdfBuffer = (marker: Buffer) => Buffer.concat([Buffer.from("%PDF-1.4\n"), marker]);

  it("upload multipart cria recibo; arquivo exige auth e serve com Content-Type", async () => {
    const buffer = pdfBuffer(
      buildMarkerBuffer({
        IS_PIX: "true",
        PAYER: "Bruno Lima",
        AMOUNT_CENTS: "15000",
        TXID: "TX-UPLOAD-HTTP-1",
        BANK: "Banco Teste",
        PAID_AT: "2026-10-10T15:00:00.000Z",
        CONFIDENCE: "0.95",
      }),
    );
    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array(buffer)], "comprovante.pdf", { type: "application/pdf" }),
    );
    const up = await ctx.app.request("/api/receipts/upload", {
      method: "POST",
      headers: authHeaders(token),
      body: form,
    });
    expect(up.status).toBe(201);
    const uploaded = ((await up.json()) as { receipt: { id: string } }).receipt;

    const noAuth = await ctx.app.request(`/api/receipts/${uploaded.id}/file`);
    expect(noAuth.status).toBe(401);

    const fileRes = await ctx.app.request(`/api/receipts/${uploaded.id}/file`, {
      headers: authHeaders(token),
    });
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get("content-type")).toContain("application/pdf");
    expect(fileRes.headers.get("content-disposition")).toContain("inline");
    expect(fileRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(fileRes.headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'",
    );
  });

  it("upload não-pix retorna 422 (não 201)", async () => {
    const buffer = pdfBuffer(
      buildMarkerBuffer({ IS_PIX: "false", REJECTION_REASON: "not_a_pix_receipt" }),
    );
    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array(buffer)], "foto.pdf", { type: "application/pdf" }),
    );
    const up = await ctx.app.request("/api/receipts/upload", {
      method: "POST",
      headers: authHeaders(token),
      body: form,
    });
    expect(up.status).toBe(422);
  });

  it("upload de SVG é rejeitado com 415", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><text>comprovante</text></svg>',
      "utf8",
    );
    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array(svg)], "comprovante.svg", { type: "image/svg+xml" }),
    );
    const up = await ctx.app.request("/api/receipts/upload", {
      method: "POST",
      headers: authHeaders(token),
      body: form,
    });
    expect(up.status).toBe(415);
  });

  it("CSV sai com BOM UTF-8 e cabeçalho esperado", async () => {
    const res = await ctx.app.request("/api/export/csv?year=2026", { headers: authHeaders(token) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const bytes = new Uint8Array(await res.arrayBuffer());
    // BOM UTF-8 no início do arquivo (o decodificador de text() o removeria).
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    expect(text).toContain("Membro,Mes,MesRef,Status");
  });
});
