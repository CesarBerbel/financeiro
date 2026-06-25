// Formatação client-safe (não importa Prisma). Usado em componentes do cliente.
import { currencyInfo } from "./constants";

/**
 * Formata um valor monetário respeitando símbolo e casas decimais da moeda.
 * Usa separadores pt-BR e suporta moedas não-ISO (ex.: cripto).
 */
export function formatCurrency(
  value: number | string | null | undefined,
  code = "BRL",
  opts: { sign?: boolean; compact?: boolean } = {},
): string {
  const info = currencyInfo(code);
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(safe);

  const formatted = new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
    notation: opts.compact ? "compact" : "standard",
  }).format(abs);

  const signPrefix = safe < 0 ? "-" : opts.sign && safe > 0 ? "+" : "";
  return `${signPrefix}${info.symbol} ${formatted}`;
}

export function formatNumber(value: number, decimals = 2): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)}%`;
}

const DATE_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});
const DATETIME_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return DATE_FMT.format(d);
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return DATETIME_FMT.format(d);
}

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

/** "2026-06" -> "Junho de 2026" */
export function formatMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return `${MONTH_NAMES[m - 1]} de ${y}`;
}
