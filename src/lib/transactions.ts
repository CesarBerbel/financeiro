// Serviço central de lançamentos: normaliza dados antes de persistir,
// calcula valor convertido na moeda base e aplica regras de categorização.
import { prisma } from "./db";
import { D, roundCurrency } from "./money";
import { convertAmount } from "./fx";
import type { TransactionInput } from "./validation";
import type { Entity, Prisma } from "@prisma/client";
import { TRANSFER_LIKE_TYPES, type TransactionType, type RuleMatchField, type RuleOperator } from "./constants";

/**
 * Monta o objeto de criação do Prisma a partir do input validado,
 * calculando convertedAmount/convertedCurrency (moeda base) e exchangeRate.
 * Regra de negócio: SEMPRE preservar valor e moeda originais; nunca sobrescrever.
 */
export async function buildTransactionData(
  entity: Entity,
  input: TransactionInput,
  createdById?: string,
): Promise<Prisma.TransactionCreateInput> {
  const base = entity.baseCurrency;
  const isTransferLike = TRANSFER_LIKE_TYPES.includes(input.type as TransactionType);

  // Valor convertido para a moeda base (relatórios consolidados).
  const conv = await convertAmount(
    input.originalAmount,
    input.originalCurrency,
    base,
    input.competenceDate,
  );

  // Para transferências/conversões entre moedas distintas, normaliza destino.
  let destAmount = input.destAmount ? D(input.destAmount) : null;
  let destCurrency = input.destCurrency ?? null;
  let exchangeRate = input.exchangeRate ? D(input.exchangeRate) : null;

  if (isTransferLike && input.destAccountId) {
    const destAcc = await prisma.account.findUnique({ where: { id: input.destAccountId } });
    if (destAcc) {
      destCurrency = destCurrency ?? destAcc.currency;
      if (!destAmount) {
        if (destAcc.currency === input.originalCurrency) {
          destAmount = D(input.originalAmount);
        } else {
          const c = await convertAmount(
            input.originalAmount,
            input.originalCurrency,
            destAcc.currency,
            input.competenceDate,
          );
          destAmount = c.converted;
          exchangeRate = exchangeRate ?? c.rate;
        }
      } else if (!exchangeRate && !D(input.originalAmount).isZero()) {
        exchangeRate = destAmount.dividedBy(D(input.originalAmount));
      }
    }
  }

  const data: Prisma.TransactionCreateInput = {
    entity: { connect: { id: entity.id } },
    type: input.type,
    description: input.description,
    status: input.status,
    transferKind: input.transferKind ?? null,
    competenceDate: input.competenceDate,
    dueDate: input.dueDate ?? null,
    paymentDate: input.paymentDate ?? null,
    originalAmount: roundCurrency(input.originalAmount, input.originalCurrency),
    originalCurrency: input.originalCurrency,
    destAmount: destAmount ? roundCurrency(destAmount, destCurrency ?? base) : null,
    destCurrency,
    exchangeRate,
    convertedAmount: conv.converted,
    convertedCurrency: base,
    fees: roundCurrency(input.fees, input.originalCurrency),
    taxes: roundCurrency(input.taxes, input.originalCurrency),
    spread: roundCurrency(input.spread, input.originalCurrency),
    notes: input.notes ?? null,
  };

  if (createdById) data.createdBy = { connect: { id: createdById } };
  if (input.sourceAccountId) data.sourceAccount = { connect: { id: input.sourceAccountId } };
  if (input.destAccountId) data.destAccount = { connect: { id: input.destAccountId } };
  if (input.categoryId) data.category = { connect: { id: input.categoryId } };
  if (input.costCenterId) data.costCenter = { connect: { id: input.costCenterId } };
  if (input.projectId) data.project = { connect: { id: input.projectId } };
  if (input.contactId) data.contact = { connect: { id: input.contactId } };
  if (input.invoiceId) data.invoice = { connect: { id: input.invoiceId } };
  if (input.tagIds && input.tagIds.length > 0) {
    data.tags = { connect: input.tagIds.map((id) => ({ id })) };
  }
  return data;
}

/** Detecção simples de duplicidade (mesma conta, valor e data próxima). */
export async function findPossibleDuplicates(
  entityId: string,
  input: { originalAmount: string; competenceDate: Date; sourceAccountId?: string | null; destAccountId?: string | null },
) {
  const amount = D(input.originalAmount);
  const dayStart = new Date(input.competenceDate);
  dayStart.setUTCDate(dayStart.getUTCDate() - 3);
  const dayEnd = new Date(input.competenceDate);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 3);

  const candidates = await prisma.transaction.findMany({
    where: {
      entityId,
      competenceDate: { gte: dayStart, lte: dayEnd },
      OR: [
        { sourceAccountId: input.sourceAccountId ?? undefined },
        { destAccountId: input.destAccountId ?? undefined },
      ],
    },
    take: 20,
  });
  return candidates.filter((c) => D(c.originalAmount).equals(amount));
}

interface RuleMatchInput {
  description: string;
  contactId?: string | null;
  accountId?: string | null;
  amount: number;
  currency: string;
}

/**
 * Aplica regras automáticas de categorização a um lançamento.
 * Retorna sugestões de categoria/centro de custo/projeto/tags.
 */
export async function applyCategorizationRules(
  entityId: string,
  input: RuleMatchInput,
): Promise<{ categoryId?: string; costCenterId?: string; projectId?: string; tags: string[] }> {
  const rules = await prisma.categorizationRule.findMany({
    where: { entityId, active: true },
    orderBy: { priority: "asc" },
  });

  const result: { categoryId?: string; costCenterId?: string; projectId?: string; tags: string[] } = { tags: [] };

  for (const rule of rules) {
    if (!matchRule(rule.matchField as RuleMatchField, rule.operator as RuleOperator, rule.value, input)) {
      continue;
    }
    if (rule.setCategoryId && !result.categoryId) result.categoryId = rule.setCategoryId;
    if (rule.setCostCenterId && !result.costCenterId) result.costCenterId = rule.setCostCenterId;
    if (rule.setProjectId && !result.projectId) result.projectId = rule.setProjectId;
    if (rule.setTags) result.tags.push(...rule.setTags.split(",").map((t) => t.trim()).filter(Boolean));
  }
  return result;
}

function matchRule(
  field: RuleMatchField,
  op: RuleOperator,
  value: string,
  input: RuleMatchInput,
): boolean {
  let target: string;
  switch (field) {
    case "DESCRIPTION":
    case "KEYWORD":
      target = input.description ?? "";
      break;
    case "CONTACT":
      target = input.contactId ?? "";
      break;
    case "ACCOUNT":
      target = input.accountId ?? "";
      break;
    case "CURRENCY":
      target = input.currency ?? "";
      break;
    case "AMOUNT":
      target = String(input.amount ?? 0);
      break;
    default:
      target = "";
  }
  const t = target.toLowerCase();
  const v = value.toLowerCase();
  switch (op) {
    case "CONTAINS": return t.includes(v);
    case "EQUALS": return t === v;
    case "STARTS_WITH": return t.startsWith(v);
    case "GT": return Number(input.amount) > Number(value);
    case "LT": return Number(input.amount) < Number(value);
    case "REGEX":
      try { return new RegExp(value, "i").test(target); } catch { return false; }
    default: return false;
  }
}
