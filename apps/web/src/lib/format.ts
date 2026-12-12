export function parseBrlToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s/g, "").replace(/[R$]/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const n = Number.parseFloat(normalized);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function centsToBrlInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function sourceLabel(source: string): string {
  switch (source) {
    case "whatsapp":
      return "WhatsApp";
    case "web_upload":
      return "Upload web";
    case "demo_simulator":
      return "Simulador demo";
    default:
      return source;
  }
}
