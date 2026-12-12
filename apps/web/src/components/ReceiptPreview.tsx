import { FileText, ImageOff } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";

export function ReceiptPreview({
  receiptId,
  mimeType,
  className = "",
  tall = false,
}: {
  receiptId: string;
  mimeType: string;
  className?: string;
  tall?: boolean;
}) {
  // Erro vinculado ao recibo: trocar de arquivo nunca herda a falha do anterior.
  const [brokenId, setBrokenId] = useState<string | null>(null);
  const broken = brokenId === receiptId;
  const markBroken = () => setBrokenId(receiptId);
  const url = api.fileUrl(receiptId);

  if (broken) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-white/[0.02] text-zinc-500 ${className} ${tall ? "min-h-[320px]" : "min-h-[180px]"}`}
      >
        <ImageOff className="h-8 w-8" />
        <p className="text-sm">Prévia indisponível para este arquivo.</p>
      </div>
    );
  }

  if (mimeType === "application/pdf") {
    return (
      <div className={`overflow-hidden rounded-2xl border border-line bg-white ${className}`}>
        <iframe
          key={receiptId}
          src={url}
          title="Comprovante PDF"
          className={`w-full ${tall ? "h-[560px]" : "h-[340px]"}`}
          onError={markBroken}
        />
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center overflow-hidden rounded-2xl border border-line bg-[#0a0f1a] ${className}`}
    >
      <img
        key={receiptId}
        src={url}
        alt="Comprovante"
        className={`w-full object-contain ${tall ? "max-h-[560px]" : "max-h-[340px]"}`}
        onError={markBroken}
      />
    </div>
  );
}

const MIME_LABELS: Record<string, string> = {
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WEBP",
  "image/svg+xml": "SVG",
  "application/pdf": "PDF",
};

export function MimeChip({ mimeType }: { mimeType: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
      <FileText className="h-3.5 w-3.5" />
      {MIME_LABELS[mimeType] ?? mimeType}
    </span>
  );
}
