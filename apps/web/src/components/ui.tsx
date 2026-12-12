import * as Dialog from "@radix-ui/react-dialog";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";

type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

const ToastContext = createContext<(kind: ToastKind, title: string, description?: string) => void>(
  () => undefined,
);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);

  const push = useCallback((kind: ToastKind, title: string, description?: string) => {
    const id = ++idRef.current;
    setToasts((prev) => [
      ...prev.slice(-3),
      { id, kind, title, ...(description ? { description } : {}) },
    ]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 6000);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="animate-toast-in pointer-events-auto flex gap-3 rounded-2xl border border-line bg-panel2/95 p-4 shadow-2xl shadow-black/50 backdrop-blur"
          >
            {t.kind === "success" && (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            )}
            {t.kind === "error" && <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />}
            {t.kind === "info" && <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-50">{t.title}</p>
              {t.description && <p className="mt-0.5 text-sm text-zinc-400">{t.description}</p>}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success";

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  const styles: Record<BtnVariant, string> = {
    primary:
      "bg-teal-400 text-teal-950 font-semibold hover:bg-teal-300 shadow-lg shadow-teal-500/20 disabled:opacity-50",
    secondary:
      "bg-white/[0.06] text-zinc-100 border border-line hover:bg-white/[0.1] disabled:opacity-50",
    ghost: "text-zinc-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-50",
    danger:
      "bg-rose-500/15 text-rose-200 border border-rose-400/30 hover:bg-rose-500/25 disabled:opacity-50",
    success:
      "bg-emerald-400 text-emerald-950 font-semibold hover:bg-emerald-300 shadow-lg shadow-emerald-500/20 disabled:opacity-50",
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm transition active:scale-[0.98] ${styles[variant]} ${className}`}
    />
  );
}

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:border-teal-300/60 focus:bg-white/[0.06] focus:ring-2 focus:ring-teal-400/20 ${className}`}
    />
  );
}

export function Select({
  className = "",
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full appearance-none rounded-xl border border-line bg-panel2 px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition focus:border-teal-300/60 focus:ring-2 focus:ring-teal-400/20 ${className}`}
    >
      {children}
    </select>
  );
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 block text-xs font-semibold tracking-wide text-zinc-400 uppercase"
    >
      {children}
    </label>
  );
}

export function Badge({
  tone = "zinc",
  children,
}: {
  tone?: "zinc" | "emerald" | "amber" | "rose" | "teal" | "sky";
  children: ReactNode;
}) {
  const tones: Record<string, string> = {
    zinc: "bg-white/[0.06] text-zinc-300 border-line",
    emerald: "bg-emerald-400/10 text-emerald-300 border-emerald-400/25",
    amber: "bg-amber-400/10 text-amber-300 border-amber-400/25",
    rose: "bg-rose-400/10 text-rose-300 border-rose-400/25",
    teal: "bg-teal-400/10 text-teal-300 border-teal-400/25",
    sky: "bg-sky-400/10 text-sky-300 border-sky-400/25",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-3xl border border-line bg-panel/80 shadow-xl shadow-black/20 ${className}`}
    >
      {children}
    </section>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-14 text-sm text-zinc-400">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-600 border-t-teal-300" />
      {label ?? "Carregando…"}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-white/[0.04] text-teal-300">
        {icon}
      </div>
      <h3 className="font-display text-base font-semibold text-zinc-50">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-zinc-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content
          className={`animate-modal-in fixed top-1/2 left-1/2 z-50 max-h-[92vh] w-[calc(100vw-2rem)] overflow-y-auto rounded-3xl border border-line bg-panel shadow-2xl shadow-black/60 ${
            wide ? "max-w-3xl" : "max-w-lg"
          }`}
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-panel/95 px-6 py-5 backdrop-blur">
            <div>
              <Dialog.Title className="font-display text-lg font-bold text-zinc-50">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-sm text-zinc-400">
                  {description}
                </Dialog.Description>
              )}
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
          <div className="px-6 py-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
