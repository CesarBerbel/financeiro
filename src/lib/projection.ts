// Motor de projeção de saldo futuro.
// Considera saldo confirmado + lançamentos previstos/atrasados/agendados,
// recorrências (materializadas), parcelas e faturas, na moeda base da entidade.
import { prisma } from "./db";
import { D, toNumber, type Decimal } from "./money";
import { resolveRate } from "./fx";
import { getAccountBalances, accountDelta, effectiveDate } from "./balance";
import {
  addDaysUtc,
  addMonthsUtc,
  monthKey,
  startOfUtcDay,
  startOfMonthUtc,
} from "./utils";
import { REALIZED_STATUSES } from "./constants";

export type Granularity = "daily" | "weekly" | "monthly";

export interface ProjectionPoint {
  date: string; // ISO "YYYY-MM-DD" (início do bucket)
  label: string;
  inflow: number;
  outflow: number;
  net: number;
  balance: number; // saldo projetado acumulado (moeda base)
  confirmed: number; // parte confirmada do net
  planned: number; // parte prevista do net
  overdue: number; // parte atrasada do net
}

export interface ProjectionResult {
  baseCurrency: string;
  startingBalance: number;
  endingBalance: number;
  from: string;
  to: string;
  granularity: Granularity;
  points: ProjectionPoint[];
  minBalance: number; // menor saldo projetado no período (alerta de caixa)
  minBalanceDate: string | null;
}

interface ScenarioAdjustment {
  date: string; // YYYY-MM-DD
  amount: number; // positivo entra, negativo sai (na moeda base)
  label?: string;
}

export interface ProjectionInput {
  entityId: string;
  from?: Date;
  to?: Date;
  granularity?: Granularity;
  accountId?: string; // restringe a uma conta
  scenario?: ScenarioAdjustment[];
}

function bucketKey(date: Date, g: Granularity): { key: string; label: string; start: Date } {
  if (g === "monthly") {
    const start = startOfMonthUtc(date);
    return { key: monthKey(start), label: monthKey(start), start };
  }
  if (g === "weekly") {
    // semana iniciando na segunda-feira (UTC)
    const day = date.getUTCDay();
    const diff = (day + 6) % 7;
    const start = addDaysUtc(startOfUtcDay(date), -diff);
    return { key: start.toISOString().slice(0, 10), label: start.toISOString().slice(0, 10), start };
  }
  const start = startOfUtcDay(date);
  const iso = start.toISOString().slice(0, 10);
  return { key: iso, label: iso, start };
}

/**
 * Constrói a projeção de saldo da entidade (ou de uma conta) no horizonte.
 */
export async function buildProjection(input: ProjectionInput): Promise<ProjectionResult> {
  const entity = await prisma.entity.findUniqueOrThrow({ where: { id: input.entityId } });
  const base = entity.baseCurrency;
  // Por padrão a projeção começa no INÍCIO DO MÊS CORRENTE, para que as
  // receitas/despesas já realizadas no mês também apareçam como fluxo
  // (e não fiquem "escondidas" dentro do saldo inicial).
  const from = input.from ? startOfUtcDay(input.from) : startOfMonthUtc(new Date());
  const to = startOfUtcDay(input.to ?? addMonthsUtc(new Date(), 12));
  const granularity = input.granularity ?? "monthly";

  // Contas consideradas.
  const accounts = await prisma.account.findMany({
    where: {
      entityId: input.entityId,
      status: { not: "ARCHIVED" },
      ...(input.accountId ? { id: input.accountId } : {}),
    },
  });
  const accountIds = accounts.map((a) => a.id);

  // Taxa de cada moeda para a base (taxa atual, aplicada a eventos futuros).
  const currencies = Array.from(new Set(accounts.map((a) => a.currency)));
  const rateMap = new Map<string, Decimal>();
  for (const c of currencies) {
    rateMap.set(c, (await resolveRate(c, base)) ?? D(1));
  }
  const rateFor = (accId: string): Decimal => {
    const acc = accounts.find((a) => a.id === accId);
    return acc ? (rateMap.get(acc.currency) ?? D(1)) : D(1);
  };

  // Saldo inicial confirmado/conciliado até a data inicial (na moeda base).
  const realized = await getAccountBalances(accountIds, { asOf: from, statuses: REALIZED_STATUSES });
  let startingBalance = D(0);
  for (const acc of accounts) {
    startingBalance = startingBalance.plus((realized.get(acc.id) ?? D(0)).times(rateMap.get(acc.currency) ?? D(1)));
  }

  // Eventos futuros: tudo que não está cancelado e cuja data efetiva é > from e <= to.
  const futureTxns = await prisma.transaction.findMany({
    where: {
      status: { notIn: ["CANCELED"] },
      OR: [
        { sourceAccountId: { in: accountIds } },
        { destAccountId: { in: accountIds } },
      ],
    },
    select: {
      id: true, status: true, type: true,
      sourceAccountId: true, destAccountId: true,
      originalAmount: true, destAmount: true,
      paymentDate: true, dueDate: true, competenceDate: true,
    },
  });

  const today = startOfUtcDay(new Date());

  // Acumula por bucket.
  interface Bucket {
    start: Date; label: string;
    inflow: Decimal; outflow: Decimal;
    confirmed: Decimal; planned: Decimal; overdue: Decimal;
  }
  const buckets = new Map<string, Bucket>();
  const ensure = (date: Date): Bucket => {
    const { key, label, start } = bucketKey(date, granularity);
    let b = buckets.get(key);
    if (!b) {
      b = { start, label, inflow: D(0), outflow: D(0), confirmed: D(0), planned: D(0), overdue: D(0) };
      buckets.set(key, b);
    }
    return b;
  };

  for (const t of futureTxns) {
    const eff = startOfUtcDay(effectiveDate(t));
    if (eff <= from || eff > to) continue;
    // Já realizados até `from` entram no saldo inicial; aqui só o que é futuro.

    let deltaBase = D(0);
    for (const accId of accountIds) {
      const d = accountDelta(accId, t);
      if (!d.isZero()) deltaBase = deltaBase.plus(d.times(rateFor(accId)));
    }
    if (deltaBase.isZero()) continue; // transferência interna (origem e destino na seleção)

    const b = ensure(eff);
    if (deltaBase.isPositive()) b.inflow = b.inflow.plus(deltaBase);
    else b.outflow = b.outflow.plus(deltaBase.abs());

    const isRealized = REALIZED_STATUSES.includes(t.status as any);
    const isOverdue = t.status === "OVERDUE" || (t.status === "PLANNED" && eff < today);
    if (isRealized) b.confirmed = b.confirmed.plus(deltaBase);
    else if (isOverdue) b.overdue = b.overdue.plus(deltaBase);
    else b.planned = b.planned.plus(deltaBase);
  }

  // Ajustes de cenário (simulação).
  for (const adj of input.scenario ?? []) {
    const d = startOfUtcDay(new Date(`${adj.date}T00:00:00.000Z`));
    if (d <= from || d > to) continue;
    const amount = D(adj.amount);
    const b = ensure(d);
    if (amount.isPositive()) b.inflow = b.inflow.plus(amount);
    else b.outflow = b.outflow.plus(amount.abs());
    b.planned = b.planned.plus(amount);
  }

  // Ordena buckets e acumula saldo.
  const sorted = Array.from(buckets.values()).sort(
    (a, b) => a.start.getTime() - b.start.getTime(),
  );
  const points: ProjectionPoint[] = [];
  let running = startingBalance;
  let minBalance = startingBalance;
  let minBalanceDate: string | null = null;

  for (const b of sorted) {
    const net = b.inflow.minus(b.outflow);
    running = running.plus(net);
    if (running.lessThan(minBalance)) {
      minBalance = running;
      minBalanceDate = b.start.toISOString().slice(0, 10);
    }
    points.push({
      date: b.start.toISOString().slice(0, 10),
      label: b.label,
      inflow: toNumber(b.inflow),
      outflow: toNumber(b.outflow),
      net: toNumber(net),
      balance: toNumber(running),
      confirmed: toNumber(b.confirmed),
      planned: toNumber(b.planned),
      overdue: toNumber(b.overdue),
    });
  }

  return {
    baseCurrency: base,
    startingBalance: toNumber(startingBalance),
    endingBalance: toNumber(running),
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    granularity,
    points,
    minBalance: toNumber(minBalance),
    minBalanceDate,
  };
}
