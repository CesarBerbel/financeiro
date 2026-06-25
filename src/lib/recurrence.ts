// Motor de recorrências: cálculo de datas e materialização de lançamentos
// previstos (status PLANNED) dentro de uma janela (horizonte de projeção).
import { prisma } from "./db";
import { D, toNumber } from "./money";
import { convertAmount } from "./fx";
import {
  addDaysUtc,
  addMonthsUtc,
  isWeekend,
  startOfUtcDay,
} from "./utils";
import type { Frequency, WeekendRule } from "./constants";
import type { RecurringRule, Prisma } from "@prisma/client";

const MONTHLY_FAMILY: Frequency[] = [
  "MONTHLY", "BIMONTHLY", "QUARTERLY", "SEMIANNUAL", "ANNUAL",
];

function monthsStep(freq: Frequency, interval: number): number {
  switch (freq) {
    case "MONTHLY": return interval;
    case "BIMONTHLY": return interval * 2;
    case "QUARTERLY": return interval * 3;
    case "SEMIANNUAL": return interval * 6;
    case "ANNUAL": return interval * 12;
    default: return 0;
  }
}

function daysStep(freq: Frequency, interval: number): number {
  switch (freq) {
    case "DAILY": return interval;
    case "WEEKLY": return interval * 7;
    case "BIWEEKLY": return interval * 14;
    case "CUSTOM": return interval;
    default: return 0;
  }
}

/** Aplica a regra de fim de semana a uma data. */
export function applyWeekendRule(date: Date, rule: WeekendRule): Date {
  if (rule === "NONE") return date;
  let d = date;
  while (isWeekend(d)) {
    d = rule === "PREVIOUS_BUSINESS_DAY" ? addDaysUtc(d, -1) : addDaysUtc(d, 1);
  }
  return d;
}

/** Data bruta da i-ésima ocorrência (antes de dueDay e fim de semana). */
function rawOccurrence(
  start: Date,
  index: number,
  freq: Frequency,
  interval: number,
): Date {
  if (MONTHLY_FAMILY.includes(freq)) {
    return addMonthsUtc(start, index * monthsStep(freq, interval));
  }
  return addDaysUtc(start, index * daysStep(freq, interval));
}

export interface Occurrence {
  index: number; // 1-based (número da ocorrência/parcela)
  date: Date; // data de vencimento já com regras aplicadas
}

/**
 * Lista as datas de ocorrência de uma recorrência dentro de [windowStart, windowEnd].
 * Respeita endDate, installmentsCount, dueDay e weekendRule.
 */
export function occurrencesInWindow(
  rule: Pick<
    RecurringRule,
    | "frequency" | "interval" | "startDate" | "endDate" | "dueDay"
    | "weekendRule" | "installmentsCount"
  >,
  windowStart: Date,
  windowEnd: Date,
): Occurrence[] {
  const freq = rule.frequency as Frequency;
  const interval = Math.max(1, rule.interval || 1);
  const start = startOfUtcDay(new Date(rule.startDate));
  const end = rule.endDate ? startOfUtcDay(new Date(rule.endDate)) : null;
  const out: Occurrence[] = [];
  const maxIterations = 5000;

  for (let i = 0; i < maxIterations; i++) {
    if (rule.installmentsCount && i >= rule.installmentsCount) break;

    // Data NOMINAL (antes do ajuste de fim de semana).
    let nominal = rawOccurrence(start, i, freq, interval);
    // Sobrescreve o dia do mês quando dueDay é informado (frequências mensais+).
    if (rule.dueDay && MONTHLY_FAMILY.includes(freq)) {
      const lastDay = new Date(
        Date.UTC(nominal.getUTCFullYear(), nominal.getUTCMonth() + 1, 0),
      ).getUTCDate();
      nominal = new Date(
        Date.UTC(nominal.getUTCFullYear(), nominal.getUTCMonth(), Math.min(rule.dueDay, lastDay)),
      );
    }
    // Data efetiva já com a regra de fim de semana aplicada.
    const date = applyWeekendRule(nominal, rule.weekendRule as WeekendRule);

    // Os limites da janela usam a data NOMINAL — assim a regra "antecipar p/ dia
    // útil" (que pode mover a 1ª ocorrência para antes do início) não a descarta.
    if (end && nominal > end) break;
    if (nominal > windowEnd) break;
    if (nominal >= windowStart) out.push({ index: i + 1, date });
  }
  return out;
}

/** Próxima ocorrência a partir de uma data (inclusive). */
export function nextOccurrence(
  rule: Parameters<typeof occurrencesInWindow>[0],
  from: Date,
): Date | null {
  const far = addMonthsUtc(from, 120);
  const list = occurrencesInWindow(rule, from, far);
  return list.length > 0 ? list[0].date : null;
}

/**
 * Define em qual lado (origem/destino) a conta da recorrência entra, conforme o
 * tipo — garante que RECEITAS entrem como crédito (+, conta de destino) e
 * DESPESAS como débito (−, conta de origem). No formulário, a "conta" única é
 * salva em sourceAccountId; para receitas ela é remapeada para o destino.
 */
function rulePlacement(
  rule: Pick<RecurringRule, "type" | "sourceAccountId" | "destAccountId">,
): { sourceAccountId: string | null; destAccountId: string | null } {
  if (rule.type === "TRANSFER" || rule.type === "FX_CONVERSION") {
    return { sourceAccountId: rule.sourceAccountId, destAccountId: rule.destAccountId };
  }
  if (rule.type === "INCOME") {
    return { sourceAccountId: null, destAccountId: rule.destAccountId ?? rule.sourceAccountId };
  }
  // EXPENSE e demais saídas
  return { sourceAccountId: rule.sourceAccountId ?? rule.destAccountId, destAccountId: null };
}

/**
 * Materializa lançamentos PLANNED para uma regra até o horizonte informado.
 * Idempotente: não recria ocorrências já existentes (mesmo recurringRuleId + data).
 * Retorna a quantidade de lançamentos criados.
 */
export async function generateRuleOccurrences(
  rule: RecurringRule,
  horizonEnd: Date,
  baseCurrency: string,
): Promise<number> {
  if (rule.status !== "ACTIVE") return 0;

  const placement = rulePlacement(rule);

  // Corrige lançamentos previstos/atrasados que ficaram no lado errado da conta
  // (ex.: receitas recorrentes geradas antes desta correção, que eram debitadas).
  // Nunca altera lançamentos já realizados (CONFIRMED/RECONCILED).
  if (rule.type === "INCOME" && placement.destAccountId) {
    await prisma.transaction.updateMany({
      where: {
        recurringRuleId: rule.id,
        status: { in: ["PLANNED", "OVERDUE"] },
        destAccountId: null,
        NOT: { sourceAccountId: null },
      },
      data: { sourceAccountId: null, destAccountId: placement.destAccountId },
    });
  } else if (rule.type === "EXPENSE" && placement.sourceAccountId) {
    await prisma.transaction.updateMany({
      where: {
        recurringRuleId: rule.id,
        status: { in: ["PLANNED", "OVERDUE"] },
        sourceAccountId: null,
        NOT: { destAccountId: null },
      },
      data: { destAccountId: null, sourceAccountId: placement.sourceAccountId },
    });
  }

  const windowStart = startOfUtcDay(new Date(rule.startDate));
  const occurrences = occurrencesInWindow(rule, windowStart, horizonEnd);
  if (occurrences.length === 0) return 0;

  // Datas já materializadas (qualquer status, para não duplicar).
  const existing = await prisma.transaction.findMany({
    where: { recurringRuleId: rule.id },
    select: { competenceDate: true },
  });
  const existingDays = new Set(
    existing.map((t) => startOfUtcDay(t.competenceDate).getTime()),
  );

  const amount = D(rule.amount ?? 0);
  const conv = await convertAmount(amount, rule.currency, baseCurrency);

  let created = 0;
  for (const occ of occurrences) {
    if (existingDays.has(occ.date.getTime())) continue;

    const data: Prisma.TransactionCreateInput = {
      entity: { connect: { id: rule.entityId } },
      type: rule.type,
      description: rule.description,
      status: "PLANNED",
      competenceDate: occ.date,
      dueDate: occ.date,
      originalAmount: amount,
      originalCurrency: rule.currency,
      convertedAmount: conv.converted,
      convertedCurrency: baseCurrency,
      plannedAmount: amount,
      recurringRule: { connect: { id: rule.id } },
    };
    if (placement.sourceAccountId) data.sourceAccount = { connect: { id: placement.sourceAccountId } };
    if (placement.destAccountId) data.destAccount = { connect: { id: placement.destAccountId } };
    if (rule.categoryId) data.category = { connect: { id: rule.categoryId } };
    if (rule.costCenterId) data.costCenter = { connect: { id: rule.costCenterId } };
    if (rule.projectId) data.project = { connect: { id: rule.projectId } };
    if (rule.contactId) data.contact = { connect: { id: rule.contactId } };

    await prisma.transaction.create({ data });
    created++;
  }

  if (created > 0) {
    await prisma.recurringRule.update({
      where: { id: rule.id },
      data: { lastGeneratedDate: horizonEnd },
    });
  }
  return created;
}

/**
 * Gera/atualiza lançamentos previstos de TODAS as regras ativas de uma entidade
 * até o horizonte. Chamado ao abrir dashboard/projeção e ao criar/editar regras.
 */
export async function ensureGeneratedForEntity(
  entityId: string,
  horizonEnd: Date,
): Promise<number> {
  const entity = await prisma.entity.findUnique({ where: { id: entityId } });
  if (!entity) return 0;
  const rules = await prisma.recurringRule.findMany({
    where: { entityId, status: "ACTIVE" },
  });
  let total = 0;
  for (const rule of rules) {
    total += await generateRuleOccurrences(rule, horizonEnd, entity.baseCurrency);
  }
  return total;
}

/** Resumo legível de uma recorrência (para listagens). */
export function describeFrequency(
  freq: Frequency,
  interval: number,
): string {
  if (interval > 1 && (freq === "DAILY" || freq === "CUSTOM")) {
    return `A cada ${interval} dias`;
  }
  if (interval > 1) return `A cada ${interval}× (${freq})`;
  const map: Record<Frequency, string> = {
    DAILY: "Diária", WEEKLY: "Semanal", BIWEEKLY: "Quinzenal", MONTHLY: "Mensal",
    BIMONTHLY: "Bimestral", QUARTERLY: "Trimestral", SEMIANNUAL: "Semestral",
    ANNUAL: "Anual", CUSTOM: "Personalizada",
  };
  return map[freq];
}

export { toNumber };
