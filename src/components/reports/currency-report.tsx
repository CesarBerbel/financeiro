"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from "recharts";
import { Coins, Globe, ArrowLeftRight, AlertTriangle } from "lucide-react";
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
import { formatCurrency, formatNumber, formatPercent, formatDate } from "@/lib/format";
import type { CurrencyReport } from "@/app/(app)/reports/_data";
import { colorAt } from "./chart-kit";

export function CurrencyReportView({
  report,
  currency,
}: {
  report: CurrencyReport;
  currency: string;
}) {
  const hasBalances = report.rows.length > 0;
  const foreign = report.rows.filter((r) => r.currency !== report.baseCurrency);
  const foreignInBase = foreign.reduce((s, r) => s + r.balanceInBase, 0);
  const foreignExposure =
    report.totalInBase !== 0
      ? (foreignInBase / report.totalInBase) * 100
      : 0;
  const missingRates = report.rows.filter((r) => !r.hasRate);

  const pieData = report.rows.map((r) => ({
    name: r.currency,
    value: Math.abs(r.balanceInBase),
  }));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={`Patrimônio (${report.baseCurrency})`}
          value={formatCurrency(report.totalInBase, report.baseCurrency)}
          accent={report.totalInBase < 0 ? "destructive" : "success"}
          icon={<Coins className="h-4 w-4" />}
        />
        <StatCard
          label="Exposição cambial"
          value={formatPercent(foreignExposure)}
          hint={`${formatCurrency(foreignInBase, report.baseCurrency)} em moeda estrangeira`}
          icon={<Globe className="h-4 w-4" />}
        />
        <StatCard
          label="Moedas"
          value={String(report.rows.length)}
          hint={report.rows.map((r) => r.currency).join(" · ")}
        />
        <StatCard
          label="Resultado cambial"
          value={formatCurrency(report.totalFxDifference, report.baseCurrency, {
            sign: true,
          })}
          accent={report.totalFxDifference < 0 ? "destructive" : "success"}
          hint={`${report.conversionsCount} conversão(ões)`}
          icon={<ArrowLeftRight className="h-4 w-4" />}
        />
      </div>

      {missingRates.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Sem taxa de câmbio cadastrada para:{" "}
            {missingRates.map((r) => r.currency).join(", ")}. A conversão usa 1:1
            como aproximação — cadastre as taxas em Configurações para números
            precisos.
          </span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Saldo por moeda</CardTitle>
            <CardDescription>
              Saldo consolidado convertido para {report.baseCurrency}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!hasBalances ? (
              <EmptyState title="Nenhum saldo encontrado" />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={85}
                        paddingAngle={1}
                      >
                        {pieData.map((_, i) => (
                          <Cell key={i} fill={colorAt(i)} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number, name: string) => [
                          formatCurrency(value, report.baseCurrency),
                          name,
                        ]}
                        contentStyle={{
                          fontSize: 12,
                          borderRadius: 8,
                          border: "1px solid hsl(var(--border))",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {report.rows.map((r, i) => (
                    <div
                      key={r.currency}
                      className="flex items-center justify-between text-sm"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ background: colorAt(i) }}
                        />
                        {r.currency}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatPercent(r.exposurePercent)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Exposição detalhada</CardTitle>
            <CardDescription>Saldo, taxa atual e valor em base.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <THead>
                <TR>
                  <TH>Moeda</TH>
                  <TH className="text-right">Saldo</TH>
                  <TH className="text-right">Taxa</TH>
                  <TH className="text-right">Em {report.baseCurrency}</TH>
                </TR>
              </THead>
              <TBody>
                {report.rows.map((r) => (
                  <TR key={r.currency}>
                    <TD className="font-medium">
                      <span className="flex items-center gap-2">
                        {r.currency}
                        {!r.hasRate && r.currency !== report.baseCurrency && (
                          <Badge variant="warning">sem taxa</Badge>
                        )}
                      </span>
                    </TD>
                    <TD className="text-right tabular-nums">
                      {formatCurrency(r.balance, r.currency)}
                    </TD>
                    <TD className="text-right tabular-nums text-muted-foreground">
                      {r.currency === report.baseCurrency
                        ? "—"
                        : formatNumber(r.rateToBase, 4)}
                    </TD>
                    <TD className="text-right tabular-nums font-medium">
                      {formatCurrency(r.balanceInBase, report.baseCurrency)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Histórico de conversões cambiais</CardTitle>
          <CardDescription>
            Operações de conversão (FX) no período. O resultado cambial reflete a
            diferença registrada em cada conversão.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {report.conversions.length === 0 ? (
            <EmptyState
              title="Nenhuma conversão cambial no período"
              description="Conversões entre moedas aparecem aqui."
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Data</TH>
                  <TH>Descrição</TH>
                  <TH className="text-right">De</TH>
                  <TH className="text-right">Para</TH>
                  <TH className="text-right">Taxa</TH>
                  <TH className="text-right">Resultado</TH>
                </TR>
              </THead>
              <TBody>
                {report.conversions.map((c, i) => (
                  <TR key={i}>
                    <TD className="whitespace-nowrap text-muted-foreground">
                      {formatDate(c.date)}
                    </TD>
                    <TD>{c.description}</TD>
                    <TD className="text-right tabular-nums">
                      {formatCurrency(c.fromAmount, c.fromCurrency)}
                    </TD>
                    <TD className="text-right tabular-nums">
                      {formatCurrency(c.toAmount, c.toCurrency)}
                    </TD>
                    <TD className="text-right tabular-nums text-muted-foreground">
                      {c.rate ? formatNumber(c.rate, 4) : "—"}
                    </TD>
                    <TD
                      className={`text-right tabular-nums ${
                        c.fxDifference < 0
                          ? "text-destructive"
                          : c.fxDifference > 0
                            ? "text-success"
                            : "text-muted-foreground"
                      }`}
                    >
                      {formatCurrency(c.fxDifference, report.baseCurrency, {
                        sign: true,
                      })}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
