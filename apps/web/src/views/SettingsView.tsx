import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  MessageCircle,
  QrCode,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Badge, Button, Card, Input, Label, Spinner, useToast } from "../components/ui";
import { api } from "../lib/api";
import { centsToBrlInput, parseBrlToCents } from "../lib/format";

export function SettingsView({ demoMode }: { demoMode: boolean }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [groupJid, setGroupJid] = useState("");
  const [amount, setAmount] = useState("150,00");
  const [confirmReset, setConfirmReset] = useState(false);

  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.settings() });
  const waStatus = useQuery({
    queryKey: ["whatsapp-status"],
    queryFn: () => api.whatsappStatus(),
    refetchInterval: 5_000,
  });
  const waQr = useQuery({
    queryKey: ["whatsapp-qr"],
    queryFn: () => api.whatsappQr(),
    enabled: Boolean(waStatus.data?.enabled && !waStatus.data?.connected),
    refetchInterval: 5_000,
  });

  useEffect(() => {
    if (settings.data) {
      setGroupJid(settings.data.groupJid);
      setAmount(centsToBrlInput(settings.data.defaultExpectedAmountCents));
    }
  }, [settings.data]);

  const save = useMutation({
    mutationFn: (patch: { groupJid: string; defaultExpectedAmountCents: number }) =>
      api.updateSettings(patch),
    onSuccess: () => {
      toast("success", "Configurações salvas", "O grupo monitorado foi atualizado.");
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-status"] });
    },
    onError: () => toast("error", "Falha ao salvar configurações"),
  });

  const reset = useMutation({
    mutationFn: () => api.resetDemo(),
    onSuccess: () => {
      toast(
        "success",
        "Dados demo restaurados",
        "Membros, comprovantes e revisão voltaram ao seed inicial.",
      );
      setConfirmReset(false);
      void queryClient.invalidateQueries();
    },
    onError: () => toast("error", "Falha ao restaurar o demo"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseBrlToCents(amount);
    if (cents === null) {
      toast("error", "Valor inválido", "Use o formato 150,00.");
      return;
    }
    save.mutate({ groupJid: groupJid.trim(), defaultExpectedAmountCents: cents });
  }

  const wa = waStatus.data;

  return (
    <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-2">
      <Card className="p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-400/10 text-emerald-300">
            <MessageCircle className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display font-bold text-zinc-50">Bot WhatsApp (Baileys)</h2>
            <p className="text-sm text-zinc-500">Status em tempo real a cada 5 segundos</p>
          </div>
          <span className="ml-auto">
            {wa?.enabled ? (
              <Badge tone={wa.connected ? "emerald" : "amber"}>
                {wa.connected ? "conectado" : "aguardando"}
              </Badge>
            ) : (
              <Badge tone="zinc">desligado</Badge>
            )}
          </span>
        </div>

        {waStatus.isPending ? (
          <Spinner label="Consultando status…" />
        ) : !wa?.enabled ? (
          <div className="mt-5 space-y-3 rounded-2xl border border-line bg-white/[0.03] p-4 text-sm leading-relaxed text-zinc-400">
            <p className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
              {demoMode
                ? "No Modo Demo o Baileys fica desligado — explore pelo simulador na Visão Geral."
                : "O Baileys está desligado nesta instalação."}
            </p>
            <p>
              Para ativar em produção: defina{" "}
              <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs">
                WHATSAPP_ENABLED=true
              </code>{" "}
              no ambiente, reinicie a API e escaneie o QR Code abaixo (gerado localmente, nunca
              enviado a serviços externos). Depois informe o JID do grupo no formulário ao lado.
            </p>
          </div>
        ) : wa.connected ? (
          <div className="mt-5 space-y-3">
            <p className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.08] px-4 py-3 text-sm text-emerald-200">
              Bot conectado e monitorando o grupo configurado. Imagens e PDFs enviados lá caem no
              painel automaticamente.
            </p>
            <Metrics wa={wa} />
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p className="flex items-start gap-2 text-sm text-zinc-400">
              <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
              Escaneie com o WhatsApp do número que será o bot: Configurações → Aparelhos conectados
              → Conectar aparelho. O código é gerado localmente na API e some assim que conecta.
            </p>
            {waQr.data?.qrDataUrl ? (
              <div className="flex justify-center rounded-2xl border border-line bg-white p-4">
                <img src={waQr.data.qrDataUrl} alt="QR Code do WhatsApp" className="h-64 w-64" />
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-zinc-500">
                Aguardando o Baileys gerar o QR Code…
              </p>
            )}
            <Metrics wa={wa} />
          </div>
        )}
      </Card>

      <div className="space-y-5">
        <Card className="p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-400/10 text-teal-300">
              <Settings2 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display font-bold text-zinc-50">Grupo e mensalidade</h2>
              <p className="text-sm text-zinc-500">Aplicados na ingestão e nos novos cadastros</p>
            </div>
          </div>

          <form onSubmit={submit} className="mt-5 space-y-4">
            <div>
              <Label htmlFor="group-jid">JID do grupo do WhatsApp</Label>
              <Input
                id="group-jid"
                value={groupJid}
                onChange={(e) => setGroupJid(e.target.value)}
                placeholder="120363123456789012@g.us"
                className="font-mono text-[13px]"
              />
              <p className="mt-1.5 text-xs text-zinc-500">
                Sem JID, o bot apenas registra os grupos que vê nos logs (modo descoberta) e não
                processa nada.
              </p>
            </div>
            <div>
              <Label htmlFor="default-amount">Mensalidade padrão (R$)</Label>
              <Input
                id="default-amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="150,00"
                inputMode="decimal"
              />
            </div>
            <Button type="submit" variant="primary" disabled={save.isPending || settings.isPending}>
              <Save className="h-4 w-4" /> {save.isPending ? "Salvando…" : "Salvar configurações"}
            </Button>
          </form>
        </Card>

        {demoMode && (
          <Card className="border-amber-300/20 p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/10 text-amber-300">
                <TriangleAlert className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display font-bold text-zinc-50">Ferramentas do demo</h2>
                <p className="text-sm text-zinc-500">
                  Restaura o seed inicial (membros + comprovantes fictícios)
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                variant={confirmReset ? "danger" : "secondary"}
                disabled={reset.isPending}
                onClick={() => (confirmReset ? reset.mutate() : setConfirmReset(true))}
              >
                <RotateCcw className="h-4 w-4" />
                {reset.isPending
                  ? "Restaurando…"
                  : confirmReset
                    ? "Confirmar restauração"
                    : "Restaurar dados demo"}
              </Button>
              {confirmReset && (
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-sm text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
              )}
              <p className="text-xs text-zinc-600">
                Apaga lançamentos e arquivos demo atuais e reaplica o seed.
              </p>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function Metrics({
  wa,
}: {
  wa: {
    messagesReceived: number;
    messagesProcessed: number;
    errors: number;
    reconnections: number;
  };
}) {
  const items = [
    ["Recebidas", wa.messagesReceived],
    ["Processadas", wa.messagesProcessed],
    ["Erros", wa.errors],
    ["Reconexões", wa.reconnections],
  ] as const;
  return (
    <dl className="grid grid-cols-4 gap-2">
      {items.map(([label, value]) => (
        <div
          key={label}
          className="rounded-2xl border border-line bg-white/[0.03] px-3 py-2.5 text-center"
        >
          <dd className="font-display text-lg font-bold text-zinc-50">{value}</dd>
          <dt className="text-[10px] font-semibold tracking-wide text-zinc-500 uppercase">
            {label}
          </dt>
        </div>
      ))}
    </dl>
  );
}
