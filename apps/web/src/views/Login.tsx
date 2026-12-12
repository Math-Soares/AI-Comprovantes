import { useMutation } from "@tanstack/react-query";
import { KeyRound, Loader2, ReceiptText, ShieldCheck, Sparkles } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button, Input, Label } from "../components/ui";
import { ApiError, api } from "../lib/api";

export function Login({ demoMode, onSuccess }: { demoMode: boolean; onSuccess: () => void }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const login = useMutation({
    mutationFn: () => api.login(username, password),
    onSuccess: () => onSuccess(),
    onError: (err) => {
      if (err instanceof ApiError && err.code === "invalid_credentials") {
        setError("Credenciais inválidas. Confira usuário e senha.");
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Não foi possível conectar. A API está no ar? (npm run dev)");
      }
    },
  });

  const demoLogin = useMutation({
    mutationFn: () => api.demoLogin(),
    onSuccess: () => onSuccess(),
    onError: () => setError("Não foi possível entrar no demo. Tente o formulário abaixo."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    login.mutate();
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 right-[10%] h-80 w-80 rounded-full bg-teal-400/15 blur-3xl" />
        <div className="absolute bottom-[-6rem] left-[8%] h-80 w-80 rounded-full bg-sky-400/10 blur-3xl" />
      </div>

      <div className="animate-rise-in relative w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-300 to-emerald-500 shadow-lg shadow-teal-500/30">
            <ReceiptText className="h-7 w-7 text-teal-950" />
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-zinc-50">
            AI-Comprovantes
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Mensalidades PIX recebidas pelo WhatsApp, conferidas por IA e organizadas num painel só.
          </p>
        </div>

        <div className="rounded-3xl border border-line bg-panel/90 p-7 shadow-2xl shadow-black/40 backdrop-blur">
          {demoMode && (
            <div className="mb-6 rounded-2xl border border-teal-300/30 bg-teal-400/[0.07] p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-teal-200">
                <Sparkles className="h-4 w-4" /> Modo Demo ativo
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                Banco local, IA simulada e dados fictícios — nada precisa ser configurado. Explore o
                simulador na tela principal.
              </p>
              <Button
                variant="primary"
                className="mt-3.5 w-full"
                disabled={demoLogin.isPending}
                onClick={() => {
                  setError(null);
                  demoLogin.mutate();
                }}
              >
                {demoLogin.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Entrar no Modo Demo
              </Button>
            </div>
          )}

          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label htmlFor="username">Usuário administrador</Label>
              <Input
                id="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>

            {error && (
              <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 px-3.5 py-2.5 text-sm text-rose-200">
                {error}
              </p>
            )}

            <Button type="submit" variant="primary" className="w-full" disabled={login.isPending}>
              {login.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              Entrar no painel
            </Button>
          </form>

          {demoMode && (
            <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-zinc-500">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-300" />
              Credencial demo:{" "}
              <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-zinc-300">
                admin / demo1234
              </code>
            </p>
          )}
        </div>

        <p className="mt-5 text-center text-xs text-zinc-600">
          Em produção, defina ADMIN_USERNAME, ADMIN_PASSWORD e AUTH_SECRET no ambiente.
        </p>
      </div>
    </main>
  );
}
