import {
  type QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Inbox, LayoutGrid, LogOut, ReceiptText, Settings2, Sparkles, Users } from "lucide-react";
import { useState } from "react";
import { Badge } from "./components/ui";
import { api } from "./lib/api";
import { Dashboard } from "./views/Dashboard";
import { Login } from "./views/Login";
import { Members } from "./views/Members";
import { Review } from "./views/Review";
import { SettingsView } from "./views/SettingsView";

type View = "dashboard" | "review" | "members" | "settings";

const NAV: Array<{ id: View; label: string; icon: React.ReactNode }> = [
  { id: "dashboard", label: "Visão geral", icon: <LayoutGrid className="h-4.5 w-4.5" /> },
  { id: "review", label: "Revisão", icon: <Inbox className="h-4.5 w-4.5" /> },
  { id: "members", label: "Membros & Aliases", icon: <Users className="h-4.5 w-4.5" /> },
  { id: "settings", label: "WhatsApp & Config", icon: <Settings2 className="h-4.5 w-4.5" /> },
];

const TITLES: Record<View, string> = {
  dashboard: "Visão geral",
  review: "Fila de revisão",
  members: "Membros & Aliases",
  settings: "WhatsApp & Configurações",
};

export function App({ queryClient }: { queryClient: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <Shell />
    </QueryClientProvider>
  );
}

function Shell() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("dashboard");

  const health = useQuery({ queryKey: ["health"], queryFn: () => api.health(), staleTime: 60_000 });
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me(), retry: false });
  const demoMode = health.data?.demoMode ?? me.data?.demoMode ?? false;
  const authenticated = me.isSuccess;

  const pending = useQuery({
    queryKey: ["receipts", "pending_review"],
    queryFn: () => api.receipts({ status: "pending_review" }),
    enabled: authenticated,
  });

  const logout = useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      queryClient.clear();
      setView("dashboard");
    },
  });

  if (me.isPending || health.isPending) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 to-emerald-500 shadow-lg shadow-teal-500/30">
          <ReceiptText className="h-7 w-7 text-teal-950" />
        </div>
        <p className="flex items-center gap-3 text-sm text-zinc-400">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-600 border-t-teal-300" />
          Conectando ao painel…
        </p>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <Login
        demoMode={demoMode}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ["me"] });
          void queryClient.invalidateQueries({ queryKey: ["health"] });
        }}
      />
    );
  }

  const pendingCount = pending.data?.receipts.length ?? 0;
  const username = me.data?.user.username ?? "admin";

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-panel/60 backdrop-blur lg:flex">
        <div className="flex items-center gap-3 px-6 pt-7 pb-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 to-emerald-500 shadow-lg shadow-teal-500/25">
            <ReceiptText className="h-6 w-6 text-teal-950" />
          </span>
          <div>
            <p className="font-display leading-tight font-extrabold text-zinc-50">
              AI-Comprovantes
            </p>
            <p className="text-xs text-zinc-500">Painel PIX + WhatsApp</p>
          </div>
        </div>

        {demoMode && (
          <div className="mx-4 mb-4 flex items-center gap-2 rounded-2xl border border-teal-300/25 bg-teal-400/[0.07] px-3.5 py-2.5 text-xs font-medium text-teal-200">
            <Sparkles className="h-4 w-4 shrink-0" /> Modo Demo — dados fictícios locais
          </div>
        )}

        <nav className="flex-1 space-y-1 px-3">
          {NAV.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-teal-400/15 text-teal-100 shadow-inner shadow-teal-400/10"
                    : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                }`}
              >
                {item.icon}
                {item.label}
                {item.id === "review" && pendingCount > 0 && (
                  <span className="ml-auto">
                    <Badge tone="amber">{pendingCount}</Badge>
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line p-4">
          <div className="flex items-center gap-3 px-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-sm font-bold text-teal-200">
              {username.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-zinc-100">{username}</p>
              <p className="text-xs text-zinc-500">administrador</p>
            </div>
            <button
              type="button"
              onClick={() => logout.mutate()}
              aria-label="Sair"
              title="Sair"
              className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-night/80 backdrop-blur lg:hidden">
          <div className="flex items-center gap-3 px-4 pt-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-300 to-emerald-500">
              <ReceiptText className="h-5 w-5 text-teal-950" />
            </span>
            <div>
              <p className="font-display leading-tight font-extrabold text-zinc-50">
                AI-Comprovantes
              </p>
              <p className="text-[11px] text-zinc-500">
                {demoMode ? "Modo Demo" : "Painel PIX + WhatsApp"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => logout.mutate()}
              aria-label="Sair"
              className="ml-auto rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-4 py-3">
            {NAV.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium transition ${
                    active ? "bg-teal-400/15 text-teal-100" : "bg-white/[0.04] text-zinc-400"
                  }`}
                >
                  {item.icon}
                  {item.label}
                  {item.id === "review" && pendingCount > 0 && (
                    <Badge tone="amber">{pendingCount}</Badge>
                  )}
                </button>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mb-6 hidden lg:block">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-50">
              {TITLES[view]}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              {view === "dashboard" &&
                "Matriz mensal de mensalidades — clique numa célula para abrir o comprovante."}
              {view === "review" &&
                "Confira a prévia ao lado dos dados extraídos pela IA e vincule ao membro."}
              {view === "members" && "Quem paga, quanto paga e quem paga por ele (aliases)."}
              {view === "settings" && "Conexão do bot, QR Code local e configurações do grupo."}
            </p>
          </div>

          {view === "dashboard" && <Dashboard demoMode={demoMode} goTo={setView} />}
          {view === "review" && <Review />}
          {view === "members" && <Members />}
          {view === "settings" && <SettingsView demoMode={demoMode} />}
        </main>
      </div>
    </div>
  );
}
