"use client";

import * as React from "react";
import { formatCurrency, formatMonthKey } from "@/lib/format";

/** Paleta de cores para fatias de gráficos (consistente entre relatórios). */
export const CHART_COLORS = [
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#65a30d",
  "#ea580c",
  "#0d9488",
  "#9333ea",
  "#475569",
];

export function colorAt(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length];
}

/** Rótulo curto do mês para eixos: "06/26". */
export function shortMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  if (!y || !m) return monthKey;
  return `${m}/${y.slice(2)}`;
}

/** Tooltip de moeda reutilizável para os gráficos recharts. */
export function CurrencyTooltip({
  active,
  payload,
  label,
  currency,
  monthLabel = true,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string; dataKey?: string | number }[];
  label?: string | number;
  currency: string;
  monthLabel?: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const title =
    monthLabel && typeof label === "string" ? formatMonthKey(label) : String(label ?? "");
  return (
    <div className="rounded-lg border bg-card px-3 py-2 text-xs shadow-md">
      {title && <p className="mb-1 font-medium">{title}</p>}
      <div className="space-y-0.5">
        {payload.map((p, i) => (
          <div key={i} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: p.color }}
              />
              {p.name}
            </span>
            <span className="font-medium tabular-nums">
              {formatCurrency(p.value ?? 0, currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
