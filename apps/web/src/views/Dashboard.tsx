import { MONTH_LABELS_PT, formatBRL } from "@ai-comprovantes/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Clock3,
  Download,
  FlaskConical,
  Inbox,
  MessageCircle,
  Minus,
  Percent,
  PiggyBank,
  Search,
  Upload,
} from "lucide-react";
import { useMemo, useState } from "react";
import { ReceiptDrawer } from "../components/ReceiptDrawer";
import { SimulateModal } from "../components/SimulateModal";
import { UploadModal } from "../components/UploadModal";
import { Badge, Button, Card, EmptyState, Input, Select, Spinner } from "../components/ui";
import { api } from "../lib/api";

type CellFilter = "all" | "confirmed" | "pending_review" | "missing";
type View = "dashboard" | "review" | "members" | "settings";

export function Dashboard({
  demoMode,
  goTo,
}: {
  demoMode: boolean;
  goTo: (view: View) => void;
}) {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [search, setSearch] = useState("");
  const [cellFilter, setCellFilter] = useState<CellFilter>("all");
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [simulateOpen, setSimulateOpen] = useState(false);

  const matrix = useQuery({ queryKey: ["matrix", year], queryFn: () => api.matrix(year) });

  const rows = useMemo(() => {
    const all = matrix.data?.members ?? [];
    const term = search.trim().toLowerCase();
    return all.filter((m) => !term || m.fullName.toLowerCase().includes(term));
  }, [matrix.data, search]);

  const summary = matrix.data?.summary;
  const years = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <Kpi
          icon={<PiggyBank className="h-5 w-5" />}
          label={`Arrecadado em ${year}`}
          value={summary ? formatBRL(summary.yearTotalCents) : "—"}
          hint={`${summary?.confirmedCountYear ?? 0} comprovantes confirmados`}
        />
        <Kpi
          icon={<Check className="h-5 w-5" />}
          label={`Mês atual (${summary?.currentMonthRef ?? "—"})`}
          value={summary ? formatBRL(summary.currentMonthTotalCents) : "—"}
          hint="Total confirmado no mês"
        />
        <Kpi
          icon={<Percent className="h-5 w-5" />}
          label="Adimplência do mês"
          value={summary ? `${summary.currentMonthRate.toFixed(0)}%` : "—"}
          hint="membros ativos em dia"
        />
        <button
          type="button"
          onClick={() => goTo("review")}
          className="group text-left"
          title="Abrir fila de revisão"
        >
          <Kpi
            icon={<Inbox className="h-5 w-5" />}
            label="Pendentes de revisão"
            value={summary ? String(summary.pendingReviewCount) : "—"}
            hint="Clique para revisar →"
            accent
          />
        </button>
        <div className="col-span-2 xl:col-span-1">
          <WhatsAppKpi />
        </div>
      </div>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar membro…"
              className="pl-10"
              aria-label="Buscar membro"
            />
          </div>
          <Select
            value={String(year)}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-[9rem]"
            aria-label="Ano"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
          <Select
            value={cellFilter}
            onChange={(e) => setCellFilter(e.target.value as CellFilter)}
            className="w-[12rem]"
            aria-label="Filtrar status"
          >
            <option value="all">Todos os status</option>
            <option value="confirmed">Pagos</option>
            <option value="pending_review">Pendentes</option>
            <option value="missing">Em aberto</option>
          </Select>
          <div className="ml-auto flex flex-wrap gap-2">
            <a href={api.exportCsvUrl(year)}>
              <Button variant="secondary">
                <Download className="h-4 w-4" /> Exportar CSV
              </Button>
            </a>
            <Button variant="secondary" onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4" /> Enviar comprovante
            </Button>
            {demoMode && (
              <Button variant="primary" onClick={() => setSimulateOpen(true)}>
                <FlaskConical className="h-4 w-4" /> Simular recebimento
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {matrix.isPending ? (
          <Spinner label="Montando a matriz mensal…" />
        ) : matrix.isError ? (
          <EmptyState
            icon={<Inbox className="h-6 w-6" />}
            title="Não foi possível carregar a matriz"
            description="Verifique se a API está rodando (npm run dev) e tente novamente."
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Search className="h-6 w-6" />}
            title="Nenhum membro encontrado"
            description={
              search
                ? "Ajuste a busca ou limpe o filtro."
                : "Cadastre membros em Membros & Aliases para começar."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-white/[0.02]">
                  <th className="sticky left-0 z-10 bg-panel px-5 py-3.5 text-left text-xs font-semibold tracking-wide text-zinc-400 uppercase">
                    Membro
                  </th>
                  {MONTH_LABELS_PT.map((label, i) => (
                    <th
                      key={label}
                      className="px-2 py-3.5 text-center text-xs font-semibold tracking-wide text-zinc-400 uppercase"
                    >
                      {label}
                      <span className="block text-[10px] font-normal text-zinc-600 normal-case">
                        {String(i + 1).padStart(2, "0")}/{year}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.memberId}
                    className="border-b border-line/60 transition last:border-0 hover:bg-white/[0.02]"
                  >
                    <th className="sticky left-0 z-10 bg-panel px-5 py-3 text-left">
                      <span className="block font-medium whitespace-nowrap text-zinc-100">
                        {row.fullName}
                      </span>
                      <span className="block text-xs text-zinc-500">
                        {formatBRL(row.expectedAmountCents)}/mês
                      </span>
                    </th>
                    {matrix.data?.months.map((monthRef) => {
                      const cell = row.cells[monthRef];
                      if (!cell) return <td key={monthRef} className="px-1.5 py-2" />;
                      const dimmed = cellFilter !== "all" && cell.status !== cellFilter;
                      const clickable = cell.receiptId !== null;
                      return (
                        <td key={monthRef} className="px-1.5 py-2">
                          <button
                            type="button"
                            disabled={!clickable}
                            onClick={() => cell.receiptId && setSelectedReceiptId(cell.receiptId)}
                            title={
                              cell.status === "missing"
                                ? `${row.fullName} · ${monthRef} · em aberto`
                                : `${row.fullName} · ${monthRef} · ${cell.status === "confirmed" ? "pago" : "em revisão"} · ${cell.amountCents ? formatBRL(cell.amountCents) : ""}`
                            }
                            className={`flex h-10 w-full min-w-[3.4rem] items-center justify-center gap-1 rounded-xl border text-xs font-semibold transition ${
                              cell.status === "confirmed"
                                ? "border-emerald-400/25 bg-emerald-400/[0.12] text-emerald-300 hover:bg-emerald-400/20"
                                : cell.status === "pending_review"
                                  ? "border-amber-400/30 bg-amber-400/[0.12] text-amber-300 hover:bg-amber-400/20"
                                  : "cursor-default border-line/70 bg-transparent text-zinc-600"
                            } ${dimmed ? "opacity-25" : ""} ${clickable ? "cursor-pointer active:scale-95" : ""}`}
                          >
                            {cell.status === "confirmed" ? (
                              <Check className="h-4 w-4" />
                            ) : cell.status === "pending_review" ? (
                              <Clock3 className="h-4 w-4" />
                            ) : (
                              <Minus className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-4 px-1 text-xs text-zinc-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="flex h-5 items-center rounded-md border border-emerald-400/25 bg-emerald-400/[0.12] px-1.5 text-emerald-300">
            <Check className="h-3 w-3" />
          </span>
          Pago e confirmado
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="flex h-5 items-center rounded-md border border-amber-400/30 bg-amber-400/[0.12] px-1.5 text-amber-300">
            <Clock3 className="h-3 w-3" />
          </span>
          Aguardando revisão
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="flex h-5 items-center rounded-md border border-line px-1.5 text-zinc-600">
            <Minus className="h-3 w-3" />
          </span>
          Em aberto no mês
        </span>
        <span className="ml-auto">Clique numa célula preenchida para ver o comprovante.</span>
      </div>

      {demoMode && (
        <p className="px-1 text-xs text-zinc-600">
          Modo Demo: use <strong className="text-zinc-400">Simular recebimento</strong> para testar
          PIX normal, pagamento por terceiro, duplicata e foto não-PIX sem precisar do WhatsApp.
        </p>
      )}

      <ReceiptDrawer
        receiptId={selectedReceiptId}
        onClose={() => setSelectedReceiptId(null)}
        onReview={() => goTo("review")}
      />
      <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} />
      <SimulateModal
        open={simulateOpen}
        onClose={() => setSimulateOpen(false)}
        onGoReview={() => goTo("review")}
      />
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  hint,
  accent = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`h-full rounded-3xl border p-4 shadow-xl shadow-black/20 transition sm:p-5 ${
        accent
          ? "border-amber-300/25 bg-amber-400/[0.06] group-hover:border-amber-300/50"
          : "border-line bg-panel/80"
      }`}
    >
      <div className="flex items-center gap-2 text-teal-300">
        {icon}
        <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">{label}</p>
      </div>
      <p className="font-display mt-2 truncate text-xl font-bold text-zinc-50 sm:text-2xl">
        {value}
      </p>
      {hint && <p className="mt-1 truncate text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

function WhatsAppKpi() {
  const status = useQuery({
    queryKey: ["whatsapp-status"],
    queryFn: () => api.whatsappStatus(),
    refetchInterval: 15_000,
    staleTime: 10_000,
  });
  const wa = status.data;
  return (
    <div className="h-full rounded-3xl border border-line bg-panel/80 p-4 shadow-xl shadow-black/20 sm:p-5">
      <div className="flex items-center gap-2 text-teal-300">
        <MessageCircle className="h-5 w-5" />
        <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
          Bot WhatsApp
        </p>
      </div>
      <p className="font-display mt-2 truncate text-xl font-bold text-zinc-50 sm:text-2xl">
        {wa?.connected ? (
          <span className="text-emerald-300">Conectado</span>
        ) : wa?.enabled ? (
          <span className="text-amber-300">Aguardando…</span>
        ) : (
          <span className="text-zinc-400">Desligado</span>
        )}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
        {wa?.demoMode ? (
          <>Modo Demo — ative com WHATSAPP_ENABLED=true</>
        ) : (
          <>
            {wa?.messagesProcessed ?? 0} processados
            <Badge tone={wa?.connected ? "emerald" : "zinc"}>
              {wa?.connected ? "online" : "offline"}
            </Badge>
          </>
        )}
      </p>
    </div>
  );
}
