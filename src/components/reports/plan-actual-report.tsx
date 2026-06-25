"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { Target, CheckCircle2, TrendingUp } from "lucide-react";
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
  Badge,
} from "@/components/ui";
import { formatCurrency, formatMonthKey, formatPercent } from "@/lib/format";
import type { PlanActualReport } from "@/app/(app)/reports/_data";
import { CurrencyTooltip, shortMonth } from "./chart-kit";

export function PlanActualReportView({
  report,
  currency,
}: {
  report: PlanActualReport;
  currency: string;
}) {
  const data = report.rows.map((r) => ({ ...r, mLabel: shortMonth(r.month) }));
  const hasData = report.rows.some(
    (r) => r.plannedNet !== 0 || r.actualNet !== 0,
  );

  const adherence =
    report.totalPlannedNet !== 0
      ? (report.totalActualNet / report.totalPlannedNet) * 100
      : 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Previsto (líquido)"
          value={formatCurrency(report.totalPlannedNet, currency)}
          icon={<Target className="h-4 w-4" />}
        />
        <StatCard
          label="Realizado (líquido)"
          value={formatCurrency(report.totalActualNet, currency)}
          accent={report.totalActualNet < 0 ? "destructive" : "success"}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Variação"
          value={formatCurrency(report.totalVariance, currency, { sign: true })}
          accent={report.totalVariance < 0 ? "destructive" : "success"}
          hint={
            report.totalPlannedNet !== 0
              ? `Aderência ${formatPercent(adherence)}`
              : undefined
          }
          icon={<TrendingUp className="h-4 w-4" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Previsto x Realizado (líquido por mês)</CardTitle>
          <CardDescription>
            Compara o resultado previsto (lançamentos previstos/atrasados) com o
            realizado (confirmados/conciliados). Valores em {currency}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!hasData ? (
            <EmptyState
              title="Sem dados de previsão no período"
              description="Cadastre lançamentos previstos e confirme-os para acompanhar a aderência."
            />
          ) : (
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
                  <Bar dataKey="plannedNet" name="Previsto" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="actualNet" name="Realizado" fill="#2563eb" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Detalhamento</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <THead>
              <TR>
                <TH>Mês</TH>
                <TH className="text-right">Previsto</TH>
                <TH className="text-right">Realizado</TH>
                <TH className="text-right">Variação</TH>
              </TR>
            </THead>
            <TBody>
              {report.rows.map((r) => (
                <TR key={r.month}>
                  <TD className="font-medium">{formatMonthKey(r.month)}</TD>
                  <TD className="text-right tabular-nums text-muted-foreground">
                    {formatCurrency(r.plannedNet, currency)}
                  </TD>
                  <TD className="text-right tabular-nums font-medium">
                    {formatCurrency(r.actualNet, currency)}
                  </TD>
                  <TD className="text-right">
                    <Badge variant={r.variance < 0 ? "destructive" : "success"}>
                      {formatCurrency(r.variance, currency, { sign: true })}
                    </Badge>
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
