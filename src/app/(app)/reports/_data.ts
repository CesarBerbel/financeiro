// Camada de cálculo dos relatórios (somente servidor).
// Cada função recebe entityId + período e retorna dados já em `number`
// (Decimal -> number) prontos para passar a Client Components / gráficos.
import { prisma } from "@/lib/db";
import { D, add, toNumber, type Decimal } from "@/lib/money";
import { resolveRate } from "@/lib/fx";
import { getEntityBalances } from "@/lib/balance";
import {
  INFLOW_TYPES,
  OUTFLOW_TYPES,
  TRANSFER_LIKE_TYPES,
  REALIZED_STATUSES,
  type TransactionType,
  type TransactionStatus,
} from "@/lib/constants";
import {
  monthKey,
  startOfMonthUtc,
  endOfMonthUtc,
  addMonthsUtc,
  utcDate,
} from "@/lib/utils";

// ---------------------------------------------------------------------------
//  Período
// ---------------------------------------------------------------------------

export interface Period {
  from: Date; // início (meia-noite UTC do primeiro dia do mês)
  to: Date; // fim (último dia do mês, meia-noite UTC)
  fromInput: string; // "YYYY-MM-DD"
  toInput: string; // "YYYY-MM-DD"
}

/** Resolve o período a partir de query params; default = ano corrente. */
export function resolvePeriod(fromRaw?: string, toRaw?: string): Period {
  const now = new Date();
  const year = now.getUTCFullYear();

  let from = fromRaw ? parseInput(fromRaw) : utcDate(year, 1, 1);
  let to = toRaw ? parseInput(toRaw) : utcDate(year, 12, 31);

  if (!from) from = utcDate(year, 1, 1);
  if (!to) to = utcDate(year, 12, 31);

  // normaliza para limites de mês
  from = startOfMonthUtc(from);
  to = endOfMonthUtc(to);
  if (from > to) {
    const tmp = from;
    from = startOfMonthUtc(to);
    to = endOfMonthUtc(tmp);
  }

  return {
    from,
    to,
    fromInput: from.toISOString().slice(0, 10),
    toInput: to.toISOString().slice(0, 10),
  };
}

function parseInput(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = m[3] ? Number(m[3]) : 1;
  if (!y || !mo) return null;
  return utcDate(y, mo, d);
}

/** Lista de chaves "YYYY-MM" cobrindo o período (inclusive). */
export function monthsInPeriod(period: Period): string[] {
  const out: string[] = [];
  let cursor = startOfMonthUtc(period.from);
  const end = startOfMonthUtc(period.to);
  // proteção contra loops longos demais (máx 120 meses)
  let guard = 0;
  while (cursor <= end && guard < 240) {
    out.push(monthKey(cursor));
    cursor = addMonthsUtc(cursor, 1);
    guard += 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
//  Tipo auxiliar para os lançamentos que precisamos
// ---------------------------------------------------------------------------

type TxnLite = {
  type: string;
  status: string;
  competenceDate: Date;
  originalAmount: Decimal;
  originalCurrency: string;
  convertedAmount: Decimal;
  plannedAmount: Decimal | null;
  category: { id: string; name: string; kind: string } | null;
  contact: { id: string; name: string } | null;
};

const TXN_SELECT = {
  type: true,
  status: true,
  competenceDate: true,
  originalAmount: true,
  originalCurrency: true,
  convertedAmount: true,
  plannedAmount: true,
  category: { select: { id: true, name: true, kind: true } },
  contact: { select: { id: true, name: true } },
} as const;

function isInflow(t: string): boolean {
  return INFLOW_TYPES.includes(t as TransactionType);
}
function isOutflow(t: string): boolean {
  return OUTFLOW_TYPES.includes(t as TransactionType);
}
function isTransferLike(t: string): boolean {
  return TRANSFER_LIKE_TYPES.includes(t as TransactionType);
}
function isRealized(s: string): boolean {
  return REALIZED_STATUSES.includes(s as TransactionStatus);
}

/** Carrega lançamentos da entidade no período (por data de competência). */
async function loadTransactions(
  entityId: string,
  period: Period,
): Promise<TxnLite[]> {
  return prisma.transaction.findMany({
    where: {
      entityId,
      status: { not: "CANCELED" },
      competenceDate: { gte: period.from, lte: period.to },
    },
    select: TXN_SELECT,
    orderBy: { competenceDate: "asc" },
  });
}

// ---------------------------------------------------------------------------
//  1) Fluxo de caixa (entradas, saídas, líquido, acumulado)
// ---------------------------------------------------------------------------

export interface CashflowRow {
  month: string; // "YYYY-MM"
  inflow: number;
  outflow: number;
  net: number;
  cumulative: number;
}

export interface CashflowReport {
  rows: CashflowRow[];
  totalInflow: number;
  totalOutflow: number;
  totalNet: number;
  bestMonth: CashflowRow | null;
  worstMonth: CashflowRow | null;
}

export async function getCashflow(
  entityId: string,
  period: Period,
): Promise<CashflowReport> {
  const txns = await loadTransactions(entityId, period);
  const months = monthsInPeriod(period);

  const inflow = new Map<string, Decimal>();
  const outflow = new Map<string, Decimal>();
  for (const m of months) {
    inflow.set(m, D(0));
    outflow.set(m, D(0));
  }

  for (const t of txns) {
    if (isTransferLike(t.type)) continue; // transferências não contam
    if (!isRealized(t.status)) continue; // só realizados no fluxo
    const m = monthKey(t.competenceDate);
    if (!inflow.has(m)) continue;
    if (isInflow(t.type)) {
      inflow.set(m, add(inflow.get(m), t.convertedAmount));
    } else if (isOutflow(t.type)) {
      outflow.set(m, add(outflow.get(m), t.convertedAmount));
    }
  }

  const rows: CashflowRow[] = [];
  let cumulative = D(0);
  let totalInflow = D(0);
  let totalOutflow = D(0);
  for (const m of months) {
    const inc = inflow.get(m) ?? D(0);
    const out = outflow.get(m) ?? D(0);
    const net = inc.minus(out);
    cumulative = cumulative.plus(net);
    totalInflow = totalInflow.plus(inc);
    totalOutflow = totalOutflow.plus(out);
    rows.push({
      month: m,
      inflow: toNumber(inc),
      outflow: toNumber(out),
      net: toNumber(net),
      cumulative: toNumber(cumulative),
    });
  }

  let bestMonth: CashflowRow | null = null;
  let worstMonth: CashflowRow | null = null;
  for (const r of rows) {
    if (!bestMonth || r.net > bestMonth.net) bestMonth = r;
    if (!worstMonth || r.net < worstMonth.net) worstMonth = r;
  }

  return {
    rows,
    totalInflow: toNumber(totalInflow),
    totalOutflow: toNumber(totalOutflow),
    totalNet: toNumber(totalInflow.minus(totalOutflow)),
    bestMonth,
    worstMonth,
  };
}

// ---------------------------------------------------------------------------
//  2) Previsto x Realizado
// ---------------------------------------------------------------------------

export interface PlanActualRow {
  month: string;
  plannedIn: number;
  actualIn: number;
  plannedOut: number;
  actualOut: number;
  plannedNet: number;
  actualNet: number;
  variance: number; // actualNet - plannedNet
}

export interface PlanActualReport {
  rows: PlanActualRow[];
  totalPlannedNet: number;
  totalActualNet: number;
  totalVariance: number;
}

/** Valor de referência: usa plannedAmount quando existir, senão convertedAmount. */
function plannedValue(t: TxnLite): Decimal {
  return t.plannedAmount != null ? D(t.plannedAmount) : D(t.convertedAmount);
}

export async function getPlanActual(
  entityId: string,
  period: Period,
): Promise<PlanActualReport> {
  const txns = await loadTransactions(entityId, period);
  const months = monthsInPeriod(period);

  type Acc = {
    plannedIn: Decimal;
    actualIn: Decimal;
    plannedOut: Decimal;
    actualOut: Decimal;
  };
  const map = new Map<string, Acc>();
  for (const m of months) {
    map.set(m, {
      plannedIn: D(0),
      actualIn: D(0),
      plannedOut: D(0),
      actualOut: D(0),
    });
  }

  for (const t of txns) {
    if (isTransferLike(t.type)) continue;
    const m = monthKey(t.competenceDate);
    const acc = map.get(m);
    if (!acc) continue;

    const inflow = isInflow(t.type);
    const outflow = isOutflow(t.type);
    if (!inflow && !outflow) continue;

    if (t.status === "PLANNED" || t.status === "OVERDUE") {
      const v = plannedValue(t);
      if (inflow) acc.plannedIn = acc.plannedIn.plus(v);
      else acc.plannedOut = acc.plannedOut.plus(v);
    } else if (isRealized(t.status)) {
      // realizado conta em ambos: previsto (referência) e realizado
      const planned = plannedValue(t);
      const actual = D(t.convertedAmount);
      if (inflow) {
        acc.plannedIn = acc.plannedIn.plus(planned);
        acc.actualIn = acc.actualIn.plus(actual);
      } else {
        acc.plannedOut = acc.plannedOut.plus(planned);
        acc.actualOut = acc.actualOut.plus(actual);
      }
    }
  }

  const rows: PlanActualRow[] = [];
  let totalPlannedNet = D(0);
  let totalActualNet = D(0);
  for (const m of months) {
    const a = map.get(m)!;
    const plannedNet = a.plannedIn.minus(a.plannedOut);
    const actualNet = a.actualIn.minus(a.actualOut);
    totalPlannedNet = totalPlannedNet.plus(plannedNet);
    totalActualNet = totalActualNet.plus(actualNet);
    rows.push({
      month: m,
      plannedIn: toNumber(a.plannedIn),
      actualIn: toNumber(a.actualIn),
      plannedOut: toNumber(a.plannedOut),
      actualOut: toNumber(a.actualOut),
      plannedNet: toNumber(plannedNet),
      actualNet: toNumber(actualNet),
      variance: toNumber(actualNet.minus(plannedNet)),
    });
  }

  return {
    rows,
    totalPlannedNet: toNumber(totalPlannedNet),
    totalActualNet: toNumber(totalActualNet),
    totalVariance: toNumber(totalActualNet.minus(totalPlannedNet)),
  };
}

// ---------------------------------------------------------------------------
//  3) Gastos por categoria
// ---------------------------------------------------------------------------

export interface GroupSlice {
  id: string;
  name: string;
  amount: number;
  percent: number; // 0-100
}

export interface GroupReport {
  slices: GroupSlice[];
  total: number;
}

const NO_CATEGORY = "__none__";

export async function getExpensesByCategory(
  entityId: string,
  period: Period,
): Promise<GroupReport> {
  const txns = await loadTransactions(entityId, period);
  const map = new Map<string, { name: string; amount: Decimal }>();

  for (const t of txns) {
    if (isTransferLike(t.type)) continue;
    if (!isOutflow(t.type)) continue;
    if (!isRealized(t.status)) continue;
    const key = t.category?.id ?? NO_CATEGORY;
    const name = t.category?.name ?? "Sem categoria";
    const cur = map.get(key) ?? { name, amount: D(0) };
    cur.amount = cur.amount.plus(D(t.convertedAmount));
    map.set(key, cur);
  }

  return buildSlices(map);
}

// ---------------------------------------------------------------------------
//  4) Receitas por fonte (contato; senão categoria)
// ---------------------------------------------------------------------------

export async function getIncomeBySource(
  entityId: string,
  period: Period,
): Promise<GroupReport> {
  const txns = await loadTransactions(entityId, period);
  const map = new Map<string, { name: string; amount: Decimal }>();

  for (const t of txns) {
    if (isTransferLike(t.type)) continue;
    if (!isInflow(t.type)) continue;
    if (!isRealized(t.status)) continue;

    let key: string;
    let name: string;
    if (t.contact) {
      key = `c:${t.contact.id}`;
      name = t.contact.name;
    } else if (t.category) {
      key = `k:${t.category.id}`;
      name = t.category.name;
    } else {
      key = NO_CATEGORY;
      name = "Sem fonte";
    }
    const cur = map.get(key) ?? { name, amount: D(0) };
    cur.amount = cur.amount.plus(D(t.convertedAmount));
    map.set(key, cur);
  }

  return buildSlices(map);
}

function buildSlices(
  map: Map<string, { name: string; amount: Decimal }>,
): GroupReport {
  let total = D(0);
  for (const v of map.values()) total = total.plus(v.amount);
  const totalNum = toNumber(total);

  const slices: GroupSlice[] = [];
  for (const [id, v] of map.entries()) {
    const amount = toNumber(v.amount);
    slices.push({
      id,
      name: v.name,
      amount,
      percent: totalNum > 0 ? (amount / totalNum) * 100 : 0,
    });
  }
  slices.sort((a, b) => b.amount - a.amount);
  return { slices, total: totalNum };
}

// ---------------------------------------------------------------------------
//  5) DRE simplificada (PJ)
// ---------------------------------------------------------------------------

export interface DreLine {
  label: string;
  amount: number;
  kind: "revenue" | "deduction" | "result" | "info";
}

export interface DreReport {
  grossRevenue: number;
  taxes: number;
  operatingExpenses: number;
  netResult: number;
  proLabore: number;
  profitDistribution: number;
  lines: DreLine[];
}

/** Heurística: identifica categoria de impostos pelo nome. */
function looksLikeTaxName(name: string | undefined | null): boolean {
  if (!name) return false;
  return /imposto|tribut|tax|das|iss|icms|pis|cofins|irpj|csll|inss|simples/i.test(
    name,
  );
}

export async function getDre(
  entityId: string,
  period: Period,
): Promise<DreReport> {
  const txns = await loadTransactions(entityId, period);

  let grossRevenue = D(0);
  let taxes = D(0);
  let operatingExpenses = D(0);
  let proLabore = D(0);
  let profitDistribution = D(0);

  for (const t of txns) {
    if (!isRealized(t.status)) continue;

    // Receita bruta: entradas operacionais
    if (isInflow(t.type)) {
      grossRevenue = grossRevenue.plus(D(t.convertedAmount));
      continue;
    }

    // Pró-labore e distribuição de lucro (transfer-like com tipo próprio)
    if (t.type === "PRO_LABORE") {
      proLabore = proLabore.plus(D(t.convertedAmount));
      continue;
    }
    if (t.type === "PROFIT_DISTRIBUTION") {
      profitDistribution = profitDistribution.plus(D(t.convertedAmount));
      continue;
    }

    // Demais transfer-like não entram na DRE operacional
    if (isTransferLike(t.type)) continue;

    // Saídas: impostos vs despesas operacionais
    if (isOutflow(t.type)) {
      if (looksLikeTaxName(t.category?.name)) {
        taxes = taxes.plus(D(t.convertedAmount));
      } else {
        operatingExpenses = operatingExpenses.plus(D(t.convertedAmount));
      }
    }
  }

  const netResult = grossRevenue.minus(taxes).minus(operatingExpenses);

  const lines: DreLine[] = [
    { label: "Receita bruta", amount: toNumber(grossRevenue), kind: "revenue" },
    { label: "(−) Impostos e tributos", amount: toNumber(taxes), kind: "deduction" },
    {
      label: "(−) Despesas operacionais",
      amount: toNumber(operatingExpenses),
      kind: "deduction",
    },
    { label: "(=) Resultado operacional", amount: toNumber(netResult), kind: "result" },
    { label: "Pró-labore (pago)", amount: toNumber(proLabore), kind: "info" },
    {
      label: "Distribuição de lucros (paga)",
      amount: toNumber(profitDistribution),
      kind: "info",
    },
  ];

  return {
    grossRevenue: toNumber(grossRevenue),
    taxes: toNumber(taxes),
    operatingExpenses: toNumber(operatingExpenses),
    netResult: toNumber(netResult),
    proLabore: toNumber(proLabore),
    profitDistribution: toNumber(profitDistribution),
    lines,
  };
}

// ---------------------------------------------------------------------------
//  6) Multi-moeda: saldo por moeda, exposição cambial, conversões
// ---------------------------------------------------------------------------

export interface CurrencyExposureRow {
  currency: string;
  balance: number; // saldo na moeda original
  rateToBase: number; // taxa atual p/ base
  balanceInBase: number; // saldo convertido
  exposurePercent: number; // % do patrimônio total (em base)
  hasRate: boolean; // true se há taxa cadastrada (ou é a própria base)
}

export interface FxConversionRow {
  date: string; // ISO
  description: string;
  fromCurrency: string;
  fromAmount: number;
  toCurrency: string;
  toAmount: number;
  rate: number;
  fxDifference: number;
}

export interface CurrencyReport {
  baseCurrency: string;
  totalInBase: number;
  rows: CurrencyExposureRow[];
  conversions: FxConversionRow[];
  conversionsCount: number;
  totalFxDifference: number;
}

export async function getCurrencyReport(
  entityId: string,
  period: Period,
): Promise<CurrencyReport> {
  const entity = await prisma.entity.findUniqueOrThrow({
    where: { id: entityId },
    select: { baseCurrency: true },
  });
  const base = entity.baseCurrency;

  const balances = await getEntityBalances(entityId, { includeArchived: false });
  const totalInBase = toNumber(balances.totalInBase);

  const rows: CurrencyExposureRow[] = [];
  for (const [currency, bal] of Object.entries(balances.byCurrency)) {
    const resolved = currency === base ? D(1) : await resolveRate(currency, base);
    const hasRate = resolved !== null;
    const rate = resolved ?? D(1);
    const inBase = bal.times(rate);
    const inBaseNum = toNumber(inBase);
    rows.push({
      currency,
      balance: toNumber(bal),
      rateToBase: toNumber(rate),
      balanceInBase: inBaseNum,
      exposurePercent:
        totalInBase !== 0 ? (inBaseNum / totalInBase) * 100 : 0,
      hasRate,
    });
  }
  rows.sort((a, b) => Math.abs(b.balanceInBase) - Math.abs(a.balanceInBase));

  // Histórico de conversões cambiais no período
  const fxTxns = await prisma.transaction.findMany({
    where: {
      entityId,
      type: "FX_CONVERSION",
      status: { not: "CANCELED" },
      competenceDate: { gte: period.from, lte: period.to },
    },
    select: {
      competenceDate: true,
      description: true,
      originalAmount: true,
      originalCurrency: true,
      destAmount: true,
      destCurrency: true,
      exchangeRate: true,
      fxDifference: true,
    },
    orderBy: { competenceDate: "desc" },
  });

  let totalFxDiff = D(0);
  const conversions: FxConversionRow[] = fxTxns.map((t) => {
    totalFxDiff = totalFxDiff.plus(D(t.fxDifference));
    return {
      date: t.competenceDate.toISOString(),
      description: t.description,
      fromCurrency: t.originalCurrency,
      fromAmount: toNumber(t.originalAmount),
      toCurrency: t.destCurrency ?? base,
      toAmount: toNumber(t.destAmount ?? D(0)),
      rate: toNumber(t.exchangeRate ?? D(0)),
      fxDifference: toNumber(t.fxDifference),
    };
  });

  return {
    baseCurrency: base,
    totalInBase,
    rows,
    conversions,
    conversionsCount: conversions.length,
    totalFxDifference: toNumber(totalFxDiff),
  };
}

// ---------------------------------------------------------------------------
//  Abas
// ---------------------------------------------------------------------------

export type ReportTab =
  | "fluxo"
  | "previsto-realizado"
  | "categorias"
  | "fontes"
  | "dre"
  | "moedas";

export const REPORT_TABS: { key: ReportTab; label: string }[] = [
  { key: "fluxo", label: "Fluxo de caixa" },
  { key: "previsto-realizado", label: "Previsto x Realizado" },
  { key: "categorias", label: "Gastos por categoria" },
  { key: "fontes", label: "Receitas por fonte" },
  { key: "dre", label: "DRE (PJ)" },
  { key: "moedas", label: "Moedas" },
];

export function normalizeTab(raw: string | undefined): ReportTab {
  const found = REPORT_TABS.find((t) => t.key === raw);
  return found ? found.key : "fluxo";
}
