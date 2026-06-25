"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { EmptyState } from "@/components/ui";
import { formatCurrency } from "@/lib/format";
import { CurrencyTooltip, shortMonth } from "@/components/reports/chart-kit";

export interface ProjectionChartPoint {
  date: string;
  label: string;
  balance: number;
}

/**
 * Mini-gráfico de área da projeção de saldo consolidado nos próximos meses.
 * Recebe pontos já serializados (number/string) do Server Component.
 */
export function ProjectionChart({
  points,
  currency,
}: {
  points: ProjectionChartPoint[];
  currency: string;
}) {
  const data = points.map((p) => ({ ...p, mLabel: shortMonth(p.label) }));
  const hasData = data.length > 0;

  if (!hasData) {
    return (
      <EmptyState
        title="Sem dados para projetar"
        description="Cadastre contas e lançamentos (ou recorrências) para visualizar a projeção."
      />
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="dashProjectionFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
          <XAxis
            dataKey="mLabel"
            tick={{ fontSize: 12 }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={70}
            tickFormatter={(v: number) => formatCurrency(v, currency, { compact: true })}
          />
          <Tooltip
            content={
              <CurrencyTooltip currency={currency} monthLabel={false} />
            }
          />
          <ReferenceLine y={0} stroke="#dc2626" strokeDasharray="4 4" />
          <Area
            type="monotone"
            dataKey="balance"
            name="Saldo projetado"
            stroke="#2563eb"
            strokeWidth={2}
            fill="url(#dashProjectionFill)"
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
