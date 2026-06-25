// Cálculo de saldos por conta e consolidado por entidade.
// Modelo uniforme: conta como ORIGEM => saída; conta como DESTINO => entrada.
// Cartões de crédito ficam naturalmente negativos (dívida).
import { prisma } from "./db";
import { D, add, type Decimal } from "./money";
import { resolveRate } from "./fx";
import { REALIZED_STATUSES, type TransactionStatus } from "./constants";
import type { Account, Transaction } from "@prisma/client";

/** Data efetiva de impacto no saldo. */
export function effectiveDate(t: Pick<Transaction, "paymentDate" | "dueDate" | "competenceDate">): Date {
  return t.paymentDate ?? t.dueDate ?? t.competenceDate;
}

/** Impacto (na moeda da conta) de um lançamento sobre uma conta específica. */
export function accountDelta(
  accountId: string,
  t: Pick<Transaction, "sourceAccountId" | "destAccountId" | "originalAmount" | "destAmount">,
): Decimal {
  let delta = D(0);
  if (t.sourceAccountId === accountId) delta = delta.minus(D(t.originalAmount));
  if (t.destAccountId === accountId) {
    delta = delta.plus(D(t.destAmount ?? t.originalAmount));
  }
  return delta;
}

export interface BalanceOptions {
  asOf?: Date;
  statuses?: TransactionStatus[]; // default: realizados (CONFIRMED + RECONCILED)
}

/** Saldos (moeda da própria conta) para um conjunto de contas. */
export async function getAccountBalances(
  accountIds: string[],
  opts: BalanceOptions = {},
): Promise<Map<string, Decimal>> {
  const statuses = opts.statuses ?? REALIZED_STATUSES;
  const accounts = await prisma.account.findMany({ where: { id: { in: accountIds } } });
  const balances = new Map<string, Decimal>();
  for (const acc of accounts) balances.set(acc.id, D(acc.initialBalance));

  const txns = await prisma.transaction.findMany({
    where: {
      status: { in: statuses },
      OR: [
        { sourceAccountId: { in: accountIds } },
        { destAccountId: { in: accountIds } },
      ],
    },
    select: {
      sourceAccountId: true, destAccountId: true,
      originalAmount: true, destAmount: true,
      paymentDate: true, dueDate: true, competenceDate: true,
    },
  });

  for (const t of txns) {
    if (opts.asOf && effectiveDate(t) > opts.asOf) continue;
    for (const accId of accountIds) {
      const delta = accountDelta(accId, t);
      if (!delta.isZero()) balances.set(accId, (balances.get(accId) ?? D(0)).plus(delta));
    }
  }
  return balances;
}

export async function getAccountBalance(
  accountId: string,
  opts: BalanceOptions = {},
): Promise<Decimal> {
  const map = await getAccountBalances([accountId], opts);
  return map.get(accountId) ?? D(0);
}

export interface EntityBalanceRow {
  account: Account;
  balance: Decimal; // moeda da conta
  rateToBase: Decimal; // taxa p/ moeda base
  balanceInBase: Decimal; // convertido p/ moeda base
}

export interface EntityBalances {
  baseCurrency: string;
  rows: EntityBalanceRow[];
  totalInBase: Decimal; // patrimônio consolidado (exclui cartões? não — soma tudo)
  byCurrency: Record<string, Decimal>; // saldo somado por moeda original
}

/**
 * Saldos de todas as contas de uma entidade, convertidos para a moeda base.
 * Usa a taxa mais recente para a conversão consolidada.
 */
export async function getEntityBalances(
  entityId: string,
  opts: BalanceOptions & { includeArchived?: boolean } = {},
): Promise<EntityBalances> {
  const entity = await prisma.entity.findUniqueOrThrow({ where: { id: entityId } });
  const accounts = await prisma.account.findMany({
    where: {
      entityId,
      ...(opts.includeArchived ? {} : { status: { not: "ARCHIVED" } }),
    },
    orderBy: { name: "asc" },
  });
  const balances = await getAccountBalances(accounts.map((a) => a.id), opts);

  const rows: EntityBalanceRow[] = [];
  const byCurrency: Record<string, Decimal> = {};
  let totalInBase = D(0);

  for (const account of accounts) {
    const balance = balances.get(account.id) ?? D(0);
    const rate = (await resolveRate(account.currency, entity.baseCurrency)) ?? D(1);
    const balanceInBase = balance.times(rate);
    rows.push({ account, balance, rateToBase: rate, balanceInBase });
    totalInBase = totalInBase.plus(balanceInBase);
    byCurrency[account.currency] = (byCurrency[account.currency] ?? D(0)).plus(balance);
  }

  return { baseCurrency: entity.baseCurrency, rows, totalInBase, byCurrency };
}
