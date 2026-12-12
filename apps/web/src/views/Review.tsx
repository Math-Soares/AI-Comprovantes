import { formatBRL, normalizeName } from "@ai-comprovantes/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Inbox, Sparkles, UserRoundPlus, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { ReceiptPreview } from "../components/ReceiptPreview";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Label,
  Select,
  Spinner,
  useToast,
} from "../components/ui";
import { ApiError, api } from "../lib/api";
import { formatDateTime, sourceLabel } from "../lib/format";

export function Review() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pickedMemberId, setPickedMemberId] = useState<string | null>(null);
  const [saveAlias, setSaveAlias] = useState(true);

  const pending = useQuery({
    queryKey: ["receipts", "pending_review"],
    queryFn: () => api.receipts({ status: "pending_review" }),
  });
  const members = useQuery({ queryKey: ["members", false], queryFn: () => api.members(false) });

  const items = pending.data?.receipts ?? [];
  const selected = useMemo(
    () => items.find((r) => r.id === selectedId) ?? items[0] ?? null,
    [items, selectedId],
  );

  const suggestedMemberId = useMemo(() => {
    if (!selected?.payerNameRaw) return null;
    const payerNorm = normalizeName(selected.payerNameRaw);
    const found = (members.data?.members ?? []).find(
      (m) => normalizeName(m.fullName) === payerNorm,
    );
    return found?.id ?? null;
  }, [selected?.payerNameRaw, members.data]);
  const memberId = pickedMemberId ?? suggestedMemberId ?? "";

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["receipts"] });
    void queryClient.invalidateQueries({ queryKey: ["matrix"] });
  };

  const review = useMutation({
    mutationFn: (payload: {
      id: string;
      action: "approve" | "reject";
      memberId?: string;
      saveAlias?: boolean;
    }) => {
      const { id, ...rest } = payload;
      return api.review(id, rest);
    },
    onSuccess: (_data, variables) => {
      if (variables.action === "approve") {
        toast(
          "success",
          "Comprovante confirmado",
          variables.saveAlias && selected?.payerNameRaw
            ? `Alias “${selected.payerNameRaw}” salvo — próximos pagamentos dele confirmam sozinhos.`
            : "Lançamento vinculado ao membro.",
        );
      } else {
        toast("info", "Comprovante rejeitado", "Ele sai da fila e não conta na matriz.");
      }
      setSelectedId(null);
      setPickedMemberId(null);
      invalidate();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "duplicate_month") {
        toast(
          "error",
          "Mês já pago",
          "Este membro já tem um comprovante confirmado nesta competência.",
        );
      } else {
        toast("error", "Não foi possível concluir", err instanceof Error ? err.message : undefined);
      }
    },
  });

  if (pending.isPending) return <Spinner label="Carregando fila de revisão…" />;

  if (items.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6" />}
          title="Tudo revisado"
          description="Nenhum comprovante aguardando revisão. Novos pagamentos de terceiros ou com baixa confiança da IA aparecerão aqui."
        />
      </Card>
    );
  }

  const confidencePct = selected ? Math.round(selected.confidence * 100) : 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      <Card className="overflow-hidden">
        <header className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Inbox className="h-4 w-4 text-amber-300" />
          <h2 className="font-display text-sm font-bold text-zinc-50">Fila ({items.length})</h2>
        </header>
        <ul className="max-h-[70vh] divide-y divide-line/60 overflow-y-auto">
          {items.map((r) => {
            const active = selected?.id === r.id;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(r.id);
                    setPickedMemberId(null);
                  }}
                  className={`flex w-full items-center gap-3 px-5 py-3.5 text-left transition ${
                    active ? "bg-amber-400/[0.08]" : "hover:bg-white/[0.03]"
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-sm font-bold ${
                      active
                        ? "border-amber-300/40 bg-amber-400/15 text-amber-200"
                        : "border-line bg-white/[0.04] text-zinc-300"
                    }`}
                  >
                    {(r.payerNameRaw ?? "?").slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-zinc-100">
                      {r.payerNameRaw ?? "Pagador não identificado"}
                    </span>
                    <span className="block text-xs text-zinc-500">
                      {r.monthRef} · {formatBRL(r.amountCents)} · IA{" "}
                      {Math.round(r.confidence * 100)}%
                    </span>
                  </span>
                  <Badge tone="amber">revisar</Badge>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      {selected && (
        <Card className="overflow-hidden">
          <div className="grid md:grid-cols-2">
            <div className="border-b border-line p-5 md:border-r md:border-b-0">
              <ReceiptPreview receiptId={selected.id} mimeType={selected.mimeType} tall />
              <p className="mt-3 text-xs text-zinc-500">
                Origem: {sourceLabel(selected.source)} · Recebido em{" "}
                {formatDateTime(selected.createdAt)}
                {selected.whatsappSender && (
                  <>
                    {" "}
                    · por <span className="font-mono">{selected.whatsappSender}</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-col p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="amber">Revisão pendente</Badge>
                <Badge tone="zinc">{selected.monthRef}</Badge>
              </div>

              <p className="font-display mt-4 text-3xl font-bold text-zinc-50">
                {formatBRL(selected.amountCents)}
              </p>

              <dl className="mt-4 space-y-2.5 text-sm">
                <Row
                  label="Pagador identificado pela IA"
                  value={selected.payerNameRaw ?? "Não identificado"}
                  strong
                />
                <Row label="Banco" value={selected.bankName ?? "—"} />
                <Row label="Data do pagamento" value={formatDateTime(selected.paidAt)} />
                <Row label="Txid" value={selected.txid ?? "—"} mono />
              </dl>

              <div className="mt-4 rounded-2xl border border-line bg-white/[0.03] p-4">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
                    <Sparkles className="h-4 w-4 text-teal-300" /> Confiança da IA
                  </p>
                  <span className="font-display font-bold text-zinc-50">{confidencePct}%</span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className={`h-full rounded-full ${confidencePct >= 75 ? "bg-teal-400" : "bg-amber-400"}`}
                    style={{ width: `${confidencePct}%` }}
                  />
                </div>
                {selected.notes && <p className="mt-2.5 text-xs text-zinc-500">{selected.notes}</p>}
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <Label htmlFor="review-member">Vincular a este membro</Label>
                  <Select
                    id="review-member"
                    value={memberId}
                    onChange={(e) => setPickedMemberId(e.target.value || null)}
                  >
                    <option value="">Selecione o membro…</option>
                    {(members.data?.members ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} — {formatBRL(m.expectedAmountCents)}/mês
                      </option>
                    ))}
                  </Select>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-white/[0.03] px-4 py-3 transition hover:border-teal-300/40">
                  <input
                    type="checkbox"
                    checked={saveAlias}
                    onChange={(e) => setSaveAlias(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-teal-400"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-100">
                      <UserRoundPlus className="h-4 w-4 text-teal-300" />
                      Lembrar este pagador para os próximos meses
                    </span>
                    <span className="mt-0.5 block text-xs text-zinc-500">
                      Cria um alias para{" "}
                      <strong className="text-zinc-300">
                        {selected.payerNameRaw ?? "este pagador"}
                      </strong>{" "}
                      — os próximos comprovantes dele confirmam automaticamente.
                    </span>
                  </span>
                </label>
              </div>

              <div className="mt-auto flex flex-wrap gap-2 pt-6">
                <Button
                  variant="success"
                  className="flex-1"
                  disabled={!memberId || review.isPending}
                  onClick={() =>
                    selected &&
                    review.mutate({ id: selected.id, action: "approve", memberId, saveAlias })
                  }
                >
                  <CheckCircle2 className="h-4 w-4" /> Confirmar e vincular
                </Button>
                <Button
                  variant="danger"
                  disabled={review.isPending}
                  onClick={() => selected && review.mutate({ id: selected.id, action: "reject" })}
                >
                  <XCircle className="h-4 w-4" /> Rejeitar
                </Button>
              </div>
              {!memberId && (
                <p className="mt-2 text-xs text-zinc-500">
                  Selecione um membro para habilitar a confirmação.
                </p>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  mono = false,
  strong = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-zinc-500">{label}</dt>
      <dd
        className={`min-w-0 truncate text-right ${mono ? "font-mono text-xs" : ""} ${
          strong ? "font-semibold text-zinc-50" : "text-zinc-200"
        }`}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}
