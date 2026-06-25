import Link from "next/link";
import {
  Wallet,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  CalendarDays,
  AlertTriangle,
  Receipt,
  ArrowRight,
} from "lucide-react";
import { getActiveContext } from "@/lib/access";
import { getEntityBalances } from "@/lib/balance";
import { buildProjection } from "@/lib/projection";
import { ensureGeneratedForEntity } from "@/lib/recurrence";
import { prisma } from "@/lib/db";
import { toNumber, sumBy, type Decimal } from "@/lib/money";
import {
  addDaysUtc,
  addMonthsUtc,
  startOfUtcDay,
  startOfMonthUtc,
  endOfMonthUtc,
} from "@/lib/utils";
import {
  INFLOW_TYPES,
  OUTFLOW_TYPES,
  REALIZED_STATUSES,
  TRANSACTION_TYPES,
  type TransactionType,
} from "@/lib/constants";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  PageHeader,
  StatCard,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  EmptyState,
  StatusBadge,
  Badge,
} from "@/components/ui";
import {
  ProjectionChart,
  type ProjectionChartPoint,
} from "@/components/dashboard/projection-chart";

export const dynamic = "force-dynamic";

const INFLOW_SET = new Set<TransactionType>(INFLOW_TYPES);
const OUTFLOW_SET = new Set<TransactionType>(OUTFLOW_TYPES);

/** Acha o saldo projetado no ponto cuja data é a última <= alvo. */
function balanceAt(
  points: { date: string; balance: number }[],
  starting: number,
  targetIso: string,
): number {
  let value = starting;
  for (const p of points) {
    if (p.date <= targetIso) value = p.balance;
    else break;
  }
  return value;
}

export default async function DashboardPage() {
  const { entity } = await getActiveContext();
  const base = entity.baseCurrency;

  const today = startOfUtcDay(new Date());
  const horizon = addMonthsUtc(today, 12);

  // Garante que os lançamentos previstos das recorrências existam.
  await ensureGeneratedForEntity(entity.id, horizon);

  const monthStart = startOfMonthUtc(today);
  const monthEnd = endOfMonthUtc(today);
  const in30 = addDaysUtc(today, 30);

  // ---- Saldo atual consolidado e por conta ----
  const balances = await getEntityBalances(entity.id);
  const totalInBase = toNumber(balances.totalInBase);

  const accountRows = balances.rows.map((r) => ({
    id: r.account.id,
    name: r.account.name,
    currency: r.account.currency,
    type: r.account.type,
    balance: toNumber(r.balance),
    balanceInBase: toNumber(r.balanceInBase),
  }));

  // ---- Projeções ----
  // Diária até +30 dias para saldo projetado preciso.
  const dailyProjection = await buildProjection({
    entityId: entity.id,
    from: today,
    to: in30,
    granularity: "daily",
  });
  const projected30 = balanceAt(
    dailyProjection.points,
    dailyProjection.startingBalance,
    in30.toISOString().slice(0, 10),
  );

  // Mensal nos próximos ~6 meses para o gráfico de área.
  const monthlyProjection = await buildProjection({
    entityId: entity.id,
    from: today,
    to: addMonthsUtc(today, 6),
    granularity: "monthly",
  });
  const chartPoints: ProjectionChartPoint[] = monthlyProjection.points.map((p) => ({
    date: p.date,
    label: p.label,
    balance: p.balance,
  }));
  const minBalance = monthlyProjection.minBalance;
  const minBalanceDate = monthlyProjection.minBalanceDate;

  // ---- Receitas / despesas realizadas do mês corrente ----
  const monthTxns = await prisma.transaction.findMany({
    where: {
      entityId: entity.id,
      status: { in: [...REALIZED_STATUSES] },
      competenceDate: { gte: monthStart, lte: monthEnd },
    },
    select: { type: true, convertedAmount: true },
  });
  const monthIncome = sumBy(
    monthTxns.filter((t) => INFLOW_SET.has(t.type as TransactionType)),
    (t) => t.convertedAmount,
  );
  const monthExpense = sumBy(
    monthTxns.filter((t) => OUTFLOW_SET.has(t.type as TransactionType)),
    (t) => t.convertedAmount,
  );
  const monthNet = monthIncome.minus(monthExpense);

  // ---- Próximos vencimentos (PLANNED / OVERDUE) nos próximos 30 dias ----
  const upcoming = await prisma.transaction.findMany({
    where: {
      entityId: entity.id,
      status: { in: ["PLANNED", "OVERDUE"] },
      dueDate: { gte: today, lte: in30 },
    },
    orderBy: { dueDate: "asc" },
    take: 8,
    select: {
      id: true,
      description: true,
      type: true,
      status: true,
      dueDate: true,
      convertedAmount: true,
      convertedCurrency: true,
    },
  });
  const upcomingRows = upcoming.map((t) => ({
    id: t.id,
    description: t.description,
    type: t.type,
    status: t.status,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    amount: toNumber(t.convertedAmount),
    currency: t.convertedCurrency,
  }));

  // ---- Atrasados: OVERDUE ou PLANNED com dueDate < hoje ----
  const overdue = await prisma.transaction.findMany({
    where: {
      entityId: entity.id,
      OR: [
        { status: "OVERDUE" },
        { status: "PLANNED", dueDate: { lt: today } },
      ],
    },
    orderBy: { dueDate: "asc" },
    select: {
      id: true,
      description: true,
      type: true,
      status: true,
      dueDate: true,
      convertedAmount: true,
      convertedCurrency: true,
    },
  });
  const overdueCount = overdue.length;
  const overdueTotal: Decimal = sumBy(overdue, (t) => t.convertedAmount);
  const overduePreview = overdue.slice(0, 5).map((t) => ({
    id: t.id,
    description: t.description,
    status: t.status,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    amount: toNumber(t.convertedAmount),
    currency: t.convertedCurrency,
  }));

  // ---- Contas a pagar / receber nos próximos 30 dias (por tipo de fluxo) ----
  const payable = sumBy(
    upcoming.filter((t) => OUTFLOW_SET.has(t.type as TransactionType)),
    (t) => t.convertedAmount,
  );
  const receivable = sumBy(
    upcoming.filter((t) => INFLOW_SET.has(t.type as TransactionType)),
    (t) => t.convertedAmount,
  );

  // ---- Últimos lançamentos confirmados ----
  const recent = await prisma.transaction.findMany({
    where: {
      entityId: entity.id,
      status: { in: [...REALIZED_STATUSES] },
    },
    orderBy: [{ competenceDate: "desc" }, { createdAt: "desc" }],
    take: 5,
    select: {
      id: true,
      description: true,
      type: true,
      status: true,
      competenceDate: true,
      convertedAmount: true,
      convertedCurrency: true,
    },
  });
  const recentRows = recent.map((t) => ({
    id: t.id,
    description: t.description,
    type: t.type as TransactionType,
    status: t.status,
    date: t.competenceDate.toISOString(),
    amount: toNumber(t.convertedAmount),
    currency: t.convertedCurrency,
    isInflow: INFLOW_SET.has(t.type as TransactionType),
    isOutflow: OUTFLOW_SET.has(t.type as TransactionType),
  }));

  const minBalanceNegative = minBalance < 0;
  const hasAlerts = overdueCount > 0 || minBalanceNegative;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Visão geral das finanças de ${entity.name}. Valores consolidados em ${base}.`}
      />

      {/* Linha de indicadores */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Saldo atual consolidado"
          value={formatCurrency(totalInBase, base)}
          hint={`${accountRows.length} conta(s) · ${base}`}
          icon={<Wallet className="h-4 w-4" />}
          accent={totalInBase < 0 ? "destructive" : "success"}
        />
        <StatCard
          label="Saldo projetado (30 dias)"
          value={formatCurrency(projected30, base)}
          hint={`Previsto para ${formatDate(in30)}`}
          icon={<TrendingUp className="h-4 w-4" />}
          accent={projected30 < 0 ? "destructive" : projected30 < totalInBase ? "warning" : "success"}
        />
        <StatCard
          label="Receitas do mês"
          value={formatCurrency(toNumber(monthIncome), base)}
          hint="Realizadas no mês corrente"
          icon={<ArrowUpRight className="h-4 w-4" />}
          accent="success"
        />
        <StatCard
          label="Despesas do mês"
          value={formatCurrency(toNumber(monthExpense), base)}
          hint={`Resultado: ${formatCurrency(toNumber(monthNet), base)}`}
          icon={<ArrowDownRight className="h-4 w-4" />}
          accent="destructive"
        />
      </div>

      {/* Alertas */}
      {hasAlerts && (
        <Card className="border-warning/40 bg-warning/5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-warning">
              <AlertTriangle className="h-4 w-4" /> Alertas
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {overdueCount > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
                <span className="text-foreground">
                  {overdueCount} lançamento(s) em atraso, totalizando{" "}
                  <strong className="tabular-nums">
                    {formatCurrency(toNumber(overdueTotal), base)}
                  </strong>
                  .
                </span>
                <Link
                  href="/transactions"
                  className="shrink-0 text-xs font-medium text-primary hover:underline"
                >
                  Ver lançamentos
                </Link>
              </div>
            )}
            {minBalanceNegative && (
              <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-foreground">
                Saldo projetado fica negativo
                {minBalanceDate ? ` em ${formatDate(minBalanceDate)}` : ""} (mínimo de{" "}
                <strong className="tabular-nums">
                  {formatCurrency(minBalance, base)}
                </strong>
                ). Reveja seus lançamentos previstos.
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Grid principal */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Projeção (gráfico) */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>Projeção de saldo</CardTitle>
                <CardDescription>
                  Saldo consolidado projetado nos próximos 6 meses, em {base}.
                </CardDescription>
              </div>
              <Link
                href="/projection"
                className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Detalhes <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <ProjectionChart points={chartPoints} currency={base} />
          </CardContent>
        </Card>

        {/* Saldo por conta */}
        <Card>
          <CardHeader>
            <CardTitle>Saldo por conta</CardTitle>
            <CardDescription>Saldo realizado na moeda de cada conta.</CardDescription>
          </CardHeader>
          <CardContent>
            {accountRows.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-8 w-8" />}
                title="Nenhuma conta"
                description="Cadastre uma conta para começar."
              />
            ) : (
              <ul className="space-y-2.5">
                {accountRows.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-medium">{a.name}</span>
                    <span
                      className={`shrink-0 text-sm font-semibold tabular-nums ${
                        a.balance < 0 ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {formatCurrency(a.balance, a.currency)}
                    </span>
                  </li>
                ))}
                <li className="mt-1 flex items-center justify-between gap-3 border-t pt-2.5">
                  <span className="text-sm font-medium text-muted-foreground">
                    Consolidado ({base})
                  </span>
                  <span
                    className={`text-sm font-bold tabular-nums ${
                      totalInBase < 0 ? "text-destructive" : "text-foreground"
                    }`}
                  >
                    {formatCurrency(totalInBase, base)}
                  </span>
                </li>
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Segunda fileira */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Próximos vencimentos */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-muted-foreground" /> Próximos vencimentos
                </CardTitle>
                <CardDescription>
                  A pagar {formatCurrency(toNumber(payable), base)} · a receber{" "}
                  {formatCurrency(toNumber(receivable), base)} nos próximos 30 dias.
                </CardDescription>
              </div>
              <Link
                href="/calendar"
                className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Calendário <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {upcomingRows.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="h-8 w-8" />}
                title="Nenhum vencimento próximo"
                description="Não há lançamentos previstos nos próximos 30 dias."
              />
            ) : (
              <ul className="divide-y">
                {upcomingRows.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{t.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(t.dueDate)} ·{" "}
                        {TRANSACTION_TYPES[t.type as TransactionType] ?? t.type}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-medium tabular-nums">
                        {formatCurrency(t.amount, t.currency)}
                      </span>
                      <StatusBadge status={t.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Últimos lançamentos */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-muted-foreground" /> Últimos lançamentos
              </CardTitle>
              <Link
                href="/transactions"
                className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Ver tudo <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {recentRows.length === 0 ? (
              <EmptyState
                icon={<Receipt className="h-8 w-8" />}
                title="Sem lançamentos"
                description="Registre seu primeiro lançamento."
              />
            ) : (
              <ul className="divide-y">
                {recentRows.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{t.description}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(t.date)}</p>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-medium tabular-nums ${
                        t.isInflow
                          ? "text-success"
                          : t.isOutflow
                            ? "text-destructive"
                            : "text-foreground"
                      }`}
                    >
                      {t.isOutflow ? "-" : t.isInflow ? "+" : ""}
                      {formatCurrency(t.amount, t.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Resumo do mês */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Resumo do mês</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="success">
            Receitas {formatCurrency(toNumber(monthIncome), base)}
          </Badge>
          <Badge variant="destructive">
            Despesas {formatCurrency(toNumber(monthExpense), base)}
          </Badge>
          <Badge variant={monthNet.isNegative() ? "destructive" : "default"}>
            Resultado {formatCurrency(toNumber(monthNet), base)}
          </Badge>
          {overdueCount > 0 && (
            <Badge variant="warning">{overdueCount} em atraso</Badge>
          )}
        </CardContent>
      </Card>
    </>
  );
}
