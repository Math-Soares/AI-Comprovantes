import type { ReceiptDTO } from "@ai-comprovantes/shared";
import { formatBRL } from "@ai-comprovantes/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Building2, CalendarDays, Hash, Sparkles, User, X } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime, sourceLabel } from "../lib/format";
import { MimeChip, ReceiptPreview } from "./ReceiptPreview";
import { Badge, Button, Spinner } from "./ui";

function statusTone(status: ReceiptDTO["status"]) {
  if (status === "confirmed") return { tone: "emerald" as const, label: "Confirmado" };
  if (status === "pending_review") return { tone: "amber" as const, label: "Revisão pendente" };
  return { tone: "rose" as const, label: "Rejeitado" };
}

export function ReceiptDrawer({
  receiptId,
  onClose,
  onReview,
}: {
  receiptId: string | null;
  onClose: () => void;
  onReview: () => void;
}) {
  const query = useQuery({
    queryKey: ["receipt", receiptId],
    queryFn: () => api.receipt(receiptId as string),
    enabled: receiptId !== null,
  });

  const receipt = query.data?.receipt;
  const st = receipt ? statusTone(receipt.status) : null;
  const confidencePct = receipt ? Math.round(receipt.confidence * 100) : 0;

  return (
    <Dialog.Root open={receiptId !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content className="animate-drawer-in fixed top-0 right-0 z-50 flex h-full w-full max-w-[30rem] flex-col overflow-hidden border-l border-line bg-panel shadow-2xl shadow-black/60">
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
            <div>
              <Dialog.Title className="font-display text-lg font-bold text-zinc-50">
                Comprovante
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-zinc-400">
                {receipt
                  ? `${receipt.monthRef} · ${sourceLabel(receipt.source)}`
                  : "Detalhes do lançamento"}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Fechar"
                className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {query.isPending ? (
              <Spinner label="Carregando comprovante…" />
            ) : query.isError || !receipt || !st ? (
              <p className="rounded-2xl border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
                Não foi possível carregar este comprovante.
              </p>
            ) : (
              <div className="space-y-5">
                <ReceiptPreview receiptId={receipt.id} mimeType={receipt.mimeType} />

                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  <MimeChip mimeType={receipt.mimeType} />
                  <Badge tone="zinc">{sourceLabel(receipt.source)}</Badge>
                </div>

                <div>
                  <p className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                    Valor
                  </p>
                  <p className="font-display mt-1 text-3xl font-bold text-zinc-50">
                    {formatBRL(receipt.amountCents)}
                    {receipt.memberId && receipt.memberName && (
                      <span className="ml-3 align-middle text-sm font-medium text-teal-300">
                        {receipt.memberName}
                      </span>
                    )}
                  </p>
                  {receipt.notes && <p className="mt-1.5 text-sm text-zinc-400">{receipt.notes}</p>}
                </div>

                <dl className="grid grid-cols-2 gap-3">
                  <Detail
                    icon={<User className="h-4 w-4" />}
                    label="Pagador (IA)"
                    value={receipt.payerNameRaw ?? "Não identificado"}
                  />
                  <Detail
                    icon={<CalendarDays className="h-4 w-4" />}
                    label="Pago em"
                    value={formatDateTime(receipt.paidAt)}
                  />
                  <Detail
                    icon={<Building2 className="h-4 w-4" />}
                    label="Banco"
                    value={receipt.bankName ?? "—"}
                  />
                  <Detail label="Competência" value={receipt.monthRef} />
                  <div className="col-span-2">
                    <Detail
                      icon={<Hash className="h-4 w-4" />}
                      label="Txid"
                      value={receipt.txid ?? "—"}
                      mono
                    />
                  </div>
                </dl>

                <div className="rounded-2xl border border-line bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
                      <Sparkles className="h-4 w-4 text-teal-300" /> Confiança da IA
                    </p>
                    <span className="font-display text-base font-bold text-zinc-50">
                      {confidencePct}%
                    </span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className={`h-full rounded-full ${confidencePct >= 75 ? "bg-teal-400" : "bg-amber-400"}`}
                      style={{ width: `${confidencePct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-zinc-500">
                    Abaixo de 75% o lançamento sempre passa pela revisão humana.
                  </p>
                </div>

                {receipt.whatsappSender && (
                  <p className="text-xs text-zinc-500">
                    Enviado por{" "}
                    <span className="font-mono text-zinc-400">{receipt.whatsappSender}</span> via
                    WhatsApp
                  </p>
                )}
              </div>
            )}
          </div>

          {receipt?.status === "pending_review" && (
            <div className="border-t border-line px-6 py-4">
              <Button
                variant="primary"
                className="w-full"
                onClick={() => {
                  onClose();
                  onReview();
                }}
              >
                Revisar este comprovante
              </Button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Detail({
  icon,
  label,
  value,
  mono = false,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-line bg-white/[0.03] px-4 py-3">
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
        {icon}
        {label}
      </dt>
      <dd
        className={`mt-1 truncate text-sm font-medium text-zinc-100 ${mono ? "font-mono text-xs" : ""}`}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}
