"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from "recharts";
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
import { formatCurrency, formatPercent } from "@/lib/format";
import type { GroupReport } from "@/app/(app)/reports/_data";
import { colorAt } from "./chart-kit";

export function GroupBreakdownView({
  report,
  currency,
  title,
  description,
  totalLabel,
  nameHeader,
  accent = "default",
  emptyTitle,
}: {
  report: GroupReport;
  currency: string;
  title: string;
  description: string;
  totalLabel: string;
  nameHeader: string;
  accent?: "default" | "success" | "destructive";
  emptyTitle: string;
}) {
  const hasData = report.slices.length > 0 && report.total !== 0;
  // limita a fatia visual a 10 maiores + "Outros"
  const top = report.slices.slice(0, 10);
  const rest = report.slices.slice(10);
  const restAmount = rest.reduce((s, r) => s + r.amount, 0);
  const restPercent = rest.reduce((s, r) => s + r.percent, 0);
  const pieData = [
    ...top.map((s) => ({ name: s.name, value: Math.abs(s.amount) })),
    ...(rest.length > 0 ? [{ name: "Outros", value: Math.abs(restAmount) }] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label={totalLabel}
          value={formatCurrency(report.total, currency)}
          accent={accent}
        />
        <StatCard label="Itens" value={String(report.slices.length)} />
        <StatCard
          label="Maior item"
          value={report.slices[0] ? report.slices[0].name : "—"}
          hint={
            report.slices[0]
              ? `${formatCurrency(report.slices[0].amount, currency)} · ${formatPercent(
                  report.slices[0].percent,
                )}`
              : undefined
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          {!hasData ? (
            <EmptyState
              title={emptyTitle}
              description="Ajuste o período ou registre lançamentos confirmados."
            />
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={100}
                      paddingAngle={1}
                    >
                      {pieData.map((_, i) => (
                        <Cell key={i} fill={colorAt(i)} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number, name: string) => [
                        formatCurrency(value, currency),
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

              <div className="flex flex-col justify-center">
                <Table>
                  <THead>
                    <TR>
                      <TH>{nameHeader}</TH>
                      <TH className="text-right">Valor</TH>
                      <TH className="text-right">%</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {report.slices.map((s, i) => (
                      <TR key={s.id}>
                        <TD>
                          <span className="flex items-center gap-2">
                            <span
                              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ background: colorAt(i < 10 ? i : 10) }}
                            />
                            {s.name}
                          </span>
                        </TD>
                        <TD className="text-right tabular-nums font-medium">
                          {formatCurrency(s.amount, currency)}
                        </TD>
                        <TD className="text-right tabular-nums text-muted-foreground">
                          {formatPercent(s.percent)}
                        </TD>
                      </TR>
                    ))}
                    {rest.length > 0 && (
                      <TR>
                        <TD className="text-muted-foreground">
                          Outros ({rest.length})
                        </TD>
                        <TD className="text-right tabular-nums">
                          {formatCurrency(restAmount, currency)}
                        </TD>
                        <TD className="text-right tabular-nums text-muted-foreground">
                          {formatPercent(restPercent)}
                        </TD>
                      </TR>
                    )}
                  </TBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
