import type { SimulateScenario } from "@ai-comprovantes/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, CopyX, FlaskConical, UserRoundPlus, Wallet } from "lucide-react";
import { useState } from "react";
import { type ApiError, api } from "../lib/api";
import { Button, Modal, useToast } from "./ui";

const SCENARIOS: Array<{
  id: SimulateScenario;
  title: string;
  description: string;
  icon: React.ReactNode;
  ring: string;
}> = [
  {
    id: "pix_normal",
    title: "PIX Normal",
    description: "Pagador é um membro conhecido — deve confirmar automaticamente.",
    icon: <Wallet className="h-5 w-5" />,
    ring: "hover:border-emerald-300/50",
  },
  {
    id: "third_party",
    title: "Pago por Familiar/Terceiro",
    description:
      "Pagador desconhecido cai na revisão. Aprove com “criar alias” e o próximo confirma sozinho.",
    icon: <UserRoundPlus className="h-5 w-5" />,
    ring: "hover:border-amber-300/50",
  },
  {
    id: "duplicate",
    title: "Comprovante Duplicado",
    description: "Mesmo txid de um lançamento confirmado — deve ser bloqueado.",
    icon: <CopyX className="h-5 w-5" />,
    ring: "hover:border-rose-300/50",
  },
  {
    id: "not_pix",
    title: "Foto Não-PIX",
    description: "Imagem qualquer (ex.: foto de paisagem) — deve ser ignorada.",
    icon: <Ban className="h-5 w-5" />,
    ring: "hover:border-sky-300/50",
  },
];

export function SimulateModal({
  open,
  onClose,
  onGoReview,
}: {
  open: boolean;
  onClose: () => void;
  onGoReview: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [lastLabel, setLastLabel] = useState<string | null>(null);

  const simulate = useMutation({
    mutationFn: (scenario: SimulateScenario) => api.simulate(scenario),
    onSuccess: (data) => {
      setLastLabel(data.label);
      if (data.outcome === "created") {
        toast(
          "success",
          data.receipt?.status === "confirmed"
            ? "PIX confirmado automaticamente"
            : "Caiu na fila de revisão",
          data.receipt?.status === "confirmed"
            ? `${data.receipt.payerNameRaw ?? ""} · ${data.receipt.monthRef}`
            : "Revise, vincule ao membro e (opcional) salve o alias do pagador.",
        );
      } else if (data.outcome === "duplicate") {
        toast(
          "info",
          "Duplicado bloqueado",
          `Motivo: ${data.reason ?? "duplicado"} — nada foi sobrescrito.`,
        );
      } else {
        toast(
          "info",
          "Ignorado (não é PIX)",
          "Nenhum lançamento foi criado — comportamento correto.",
        );
      }
      void queryClient.invalidateQueries({ queryKey: ["matrix"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["health"] });
    },
    onError: (err) => {
      toast("error", "Simulação falhou", (err as ApiError).message);
    },
  });

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Simular recebimento"
      description="Gera comprovantes sintéticos no Modo Demo para testar o fluxo completo sem WhatsApp."
      wide
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={simulate.isPending}
            onClick={() => simulate.mutate(s.id)}
            className={`group rounded-2xl border border-line bg-white/[0.03] p-4 text-left transition hover:bg-white/[0.05] disabled:opacity-60 ${s.ring}`}
          >
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-400/10 text-teal-300">
              {s.icon}
            </span>
            <p className="font-display text-sm font-bold text-zinc-50">{s.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-zinc-400">{s.description}</p>
            <p className="mt-3 text-xs font-semibold text-teal-300 group-hover:underline">
              {simulate.isPending ? "Simulando…" : "Rodar cenário"}
            </p>
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-4 py-3">
        <FlaskConical className="h-5 w-5 shrink-0 text-teal-300" />
        <p className="min-w-0 flex-1 text-sm text-zinc-400">
          {lastLabel ? (
            <>
              Último cenário: <span className="font-medium text-zinc-200">{lastLabel}</span>
            </>
          ) : (
            "Nenhum cenário rodado ainda nesta sessão."
          )}
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            onClose();
            onGoReview();
          }}
        >
          <CheckCircle2 className="h-4 w-4" /> Abrir fila de revisão
        </Button>
      </div>
    </Modal>
  );
}
