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
  Cell,
} from "recharts";
import { Receipt, Percent, Wallet } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  StatCard,
  Table,
  TBody,
  TR,
  TD,
} from "@/components/ui";
import { formatCurrency, formatPercent } from "@/lib/format";
import type { DreReport } from "@/app/(app)/reports/_data";

export function DreReportView({
  report,
  currency,
  isPJ,
}: {
  report: DreReport;
  currency: string;
  isPJ: boolean;
}) {
  const margin =
    report.grossRevenue !== 0
      ? (report.netResult / report.grossRevenue) * 100
      : 0;
  const taxBurden =
    report.grossRevenue !== 0 ? (report.taxes / report.grossRevenue) * 100 : 0;

  const waterfall = [
    { name: "Receita bruta", value: report.grossRevenue, fill: "#16a34a" },
    { name: "Impostos", value: -report.taxes, fill: "#dc2626" },
    { name: "Desp. operac.", value: -report.operatingExpenses, fill: "#f59e0b" },
    {
      name: "Resultado",
      value: report.netResult,
      fill: report.netResult < 0 ? "#dc2626" : "#2563eb",
    },
  ];

  return (
    <div className="space-y-4">
      {!isPJ && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          Esta entidade é Pessoa Física. A DRE simplificada é destinada a Pessoa
          Jurídica — os números abaixo são apenas uma visão analítica de
          receitas e despesas.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Receita bruta"
          value={formatCurrency(report.grossRevenue, currency)}
          accent="success"
          icon={<Receipt className="h-4 w-4" />}
        />
        <StatCard
          label="Carga tributária"
          value={formatCurrency(report.taxes, currency)}
          hint={`${formatPercent(taxBurden)} da receita`}
          icon={<Percent className="h-4 w-4" />}
        />
        <StatCard
          label="Resultado operacional"
          value={formatCurrency(report.netResult, currency)}
          accent={report.netResult < 0 ? "destructive" : "success"}
          hint={`Margem ${formatPercent(margin)}`}
          icon={<Wallet className="h-4 w-4" />}
        />
        <StatCard
          label="Pró-labore + lucros"
          value={formatCurrency(
            report.proLabore + report.profitDistribution,
            currency,
          )}
          hint={`Pró-labore ${formatCurrency(report.proLabore, currency)}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Demonstração de resultado</CardTitle>
            <CardDescription>
              Período selecionado · valores em {currency}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TBody>
                {report.lines.map((line) => (
                  <TR key={line.label}>
                    <TD
                      className={
                        line.kind === "result"
                          ? "font-semibold"
                          : line.kind === "info"
                            ? "text-muted-foreground"
                            : ""
                      }
                    >
                      {line.label}
                    </TD>
                    <TD
                      className={`text-right tabular-nums ${
                        line.kind === "result"
                          ? line.amount < 0
                            ? "font-bold text-destructive"
                            : "font-bold text-success"
                          : line.kind === "deduction"
                            ? "text-destructive"
                            : line.kind === "revenue"
                              ? "text-success"
                              : "text-muted-foreground"
                      }`}
                    >
                      {formatCurrency(line.amount, currency)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Composição do resultado</CardTitle>
            <CardDescription>Da receita bruta ao resultado.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterfall} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={70}
                    tickFormatter={(v: number) => formatCurrency(v, currency, { compact: true })}
                  />
                  <Tooltip
                    formatter={(value: number) => formatCurrency(value, currency)}
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 8,
                      border: "1px solid hsl(var(--border))",
                    }}
                  />
                  <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                    {waterfall.map((d, i) => (
                      <Cell key={i} fill={d.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
