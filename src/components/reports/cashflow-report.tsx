"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, Scale } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  StatCard,
  EmptyState,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
} from "@/components/ui";
import { formatCurrency, formatMonthKey } from "@/lib/format";
import type { CashflowReport } from "@/app/(app)/reports/_data";
import { CurrencyTooltip, shortMonth } from "./chart-kit";

export function CashflowReportView({
  report,
  currency,
}: {
  report: CashflowReport;
  currency: string;
}) {
  const data = report.rows.map((r) => ({ ...r, mLabel: shortMonth(r.month) }));
  const hasData = report.totalInflow !== 0 || report.totalOutflow !== 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total de entradas"
          value={formatCurrency(report.totalInflow, currency)}
          accent="success"
          icon={<ArrowUpRight className="h-4 w-4" />}
        />
        <StatCard
          label="Total de saídas"
          value={formatCurrency(report.totalOutflow, currency)}
          accent="destructive"
          icon={<ArrowDownRight className="h-4 w-4" />}
        />
        <StatCard
          label="Resultado líquido"
          value={formatCurrency(report.totalNet, currency)}
          accent={report.totalNet < 0 ? "destructive" : "success"}
          icon={<Scale className="h-4 w-4" />}
        />
        <StatCard
          label="Melhor / pior mês"
          value={
            report.bestMonth
              ? formatCurrency(report.bestMonth.net, currency)
              : "—"
          }
          hint={
            report.bestMonth && report.worstMonth
              ? `${formatMonthKey(report.bestMonth.month)} · pior ${formatCurrency(
                  report.worstMonth.net,
                  currency,
                )}`
              : undefined
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Fluxo de caixa mensal</CardTitle>
          <CardDescription>
            Entradas e saídas realizadas, com saldo acumulado (transferências
            excluídas). Valores em {currency}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!hasData ? (
            <EmptyState
              title="Sem movimentações no período"
              description="Ajuste o período ou registre lançamentos confirmados."
            />
          ) : (
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                  <XAxis dataKey="mLabel" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={70}
                    tickFormatter={(v: number) => formatCurrency(v, currency, { compact: true })}
                  />
                  <Tooltip content={<CurrencyTooltip currency={currency} />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="inflow" name="Entradas" fill="#16a34a" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="outflow" name="Saídas" fill="#dc2626" radius={[3, 3, 0, 0]} />
                  <Line
                    type="monotone"
                    dataKey="cumulative"
                    name="Acumulado"
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Detalhamento mensal</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <THead>
              <TR>
                <TH>Mês</TH>
                <TH className="text-right">Entradas</TH>
                <TH className="text-right">Saídas</TH>
                <TH className="text-right">Líquido</TH>
                <TH className="text-right">Acumulado</TH>
              </TR>
            </THead>
            <TBody>
              {report.rows.map((r) => (
                <TR key={r.month}>
                  <TD className="font-medium">{formatMonthKey(r.month)}</TD>
                  <TD className="text-right tabular-nums text-success">
                    {formatCurrency(r.inflow, currency)}
                  </TD>
                  <TD className="text-right tabular-nums text-destructive">
                    {formatCurrency(r.outflow, currency)}
                  </TD>
                  <TD
                    className={`text-right tabular-nums font-medium ${
                      r.net < 0 ? "text-destructive" : "text-foreground"
                    }`}
                  >
                    {formatCurrency(r.net, currency)}
                  </TD>
                  <TD
                    className={`text-right tabular-nums ${
                      r.cumulative < 0 ? "text-destructive" : "text-muted-foreground"
                    }`}
                  >
                    {formatCurrency(r.cumulative, currency)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
