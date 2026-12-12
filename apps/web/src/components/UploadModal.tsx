import { formatBRL } from "@ai-comprovantes/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileCheck2, UploadCloud, X } from "lucide-react";
import { useRef, useState } from "react";
import { ApiError, api } from "../lib/api";
import { Button, Modal, useToast } from "./ui";

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_BYTES = 10 * 1024 * 1024;

export function UploadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  const upload = useMutation({
    mutationFn: (f: File) => api.upload(f),
    onSuccess: (data) => {
      const r = data.receipt;
      toast(
        "success",
        r.status === "confirmed" ? "Comprovante confirmado" : "Enviado para revisão",
        `${r.payerNameRaw ?? "Pagador não identificado"} · ${formatBRL(r.amountCents)} · ${r.monthRef}`,
      );
      void queryClient.invalidateQueries({ queryKey: ["matrix"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      setFile(null);
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "not_pix") {
        toast(
          "error",
          "Não é um PIX",
          "Não identificamos um comprovante PIX neste arquivo. Tente uma foto mais nítida.",
        );
      } else if (err instanceof ApiError && err.code === "duplicate") {
        const reason =
          err.body.reason === "duplicate_txid"
            ? "Este txid já foi processado."
            : err.body.reason === "duplicate_hash"
              ? "Este arquivo já foi enviado."
              : "Este membro já pagou neste mês.";
        toast("error", "Comprovante duplicado", reason);
      } else if (err instanceof ApiError && err.code === "groq_api_error") {
        toast(
          "error",
          "Falha na IA (Groq)",
          "A API da Groq retornou erro. Verifique a chave/modelo e tente de novo.",
        );
      } else if (err instanceof ApiError && err.code === "unsupported_media_type") {
        toast("error", "Formato não suportado", "Envie imagem (JPG/PNG/WEBP) ou PDF.");
      } else {
        toast("error", "Falha no envio", err instanceof Error ? err.message : undefined);
      }
    },
  });

  function pick(f: File | null) {
    if (!f) return;
    if (f.size > MAX_BYTES) {
      toast("error", "Arquivo grande demais", "O limite é 10 MB por comprovante.");
      return;
    }
    setFile(f);
  }

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setFile(null);
          onClose();
        }
      }}
      title="Enviar comprovante"
      description="Imagem (JPG, PNG, WEBP) ou PDF. A IA extrai pagador, valor e txid automaticamente."
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0] ?? null)}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
        className={`flex w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed px-6 py-10 text-center transition ${
          dragging
            ? "border-teal-300/70 bg-teal-400/10"
            : "border-line bg-white/[0.02] hover:border-teal-300/40 hover:bg-white/[0.04]"
        }`}
      >
        <UploadCloud className="h-9 w-9 text-teal-300" />
        <p className="text-sm font-semibold text-zinc-100">
          Arraste o arquivo ou clique para selecionar
        </p>
        <p className="text-xs text-zinc-500">JPG · PNG · WEBP · PDF — até 10 MB</p>
      </button>

      {file && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-white/[0.03] px-4 py-3">
          <FileCheck2 className="h-5 w-5 shrink-0 text-teal-300" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-zinc-100">{file.name}</p>
            <p className="text-xs text-zinc-500">
              {(file.size / 1024).toFixed(0)} KB · {file.type || "tipo não informado"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Remover arquivo"
            onClick={() => setFile(null)}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="mt-6 flex justify-end gap-2">
        <Button
          variant="ghost"
          onClick={() => {
            setFile(null);
            onClose();
          }}
        >
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={!file || upload.isPending}
          onClick={() => file && upload.mutate(file)}
        >
          {upload.isPending ? "Analisando com IA…" : "Enviar e analisar"}
        </Button>
      </div>
    </Modal>
  );
}
