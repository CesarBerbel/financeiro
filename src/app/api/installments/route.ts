import { z } from "zod";
import { Prisma } from "@prisma/client";
import { handler, ok, created, fail, searchParams } from "@/lib/api";
import { installmentPlanSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { splitInstallments } from "@/lib/money";
import { convertAmount } from "@/lib/fx";
import { addDaysUtc, addMonthsUtc } from "@/lib/utils";
import { REALIZED_STATUSES, type Frequency } from "@/lib/constants";

/**
 * Avança `firstDueDate` para a parcela de índice `i` (0-based), de acordo com
 * a frequência e o intervalo do plano. Frequências baseadas em semanas usam
 * dias UTC; frequências baseadas em meses usam addMonthsUtc (preserva fim de mês).
 */
function installmentDueDate(
  firstDueDate: Date,
  index: number,
  frequency: Frequency,
  interval: number,
): Date {
  if (index === 0) return new Date(firstDueDate);
  const step = index * Math.max(1, interval);
  switch (frequency) {
    case "WEEKLY":
      return addDaysUtc(firstDueDate, 7 * step);
    case "BIWEEKLY":
      return addDaysUtc(firstDueDate, 14 * step);
    case "MONTHLY":
      return addMonthsUtc(firstDueDate, step);
    case "BIMONTHLY":
      return addMonthsUtc(firstDueDate, 2 * step);
    case "QUARTERLY":
      return addMonthsUtc(firstDueDate, 3 * step);
    case "SEMIANNUAL":
      return addMonthsUtc(firstDueDate, 6 * step);
    case "ANNUAL":
      return addMonthsUtc(firstDueDate, 12 * step);
    default:
      return addMonthsUtc(firstDueDate, step);
  }
}

// GET /api/installments?entityId=...  → lista de planos com progresso
export const GET = handler(async (req) => {
  const entityId = searchParams(req).get("entityId");
  if (!entityId) return fail("entityId é obrigatório", 400);
  await requireEntityAccess(entityId);

  const plans = await prisma.installmentPlan.findMany({
    where: { entityId },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    include: {
      account: true,
      category: true,
      contact: true,
      _count: { select: { installments: true } },
    },
  });

  // Progresso: conta parcelas pagas (CONFIRMED/RECONCILED) e pendentes por plano.
  const grouped = await prisma.transaction.groupBy({
    by: ["installmentPlanId", "status"],
    where: { entityId, installmentPlanId: { in: plans.map((p) => p.id) } },
    _count: { _all: true },
  });

  const result = plans.map((plan) => {
    const rows = grouped.filter((g) => g.installmentPlanId === plan.id);
    let paid = 0;
    let pending = 0;
    let canceled = 0;
    for (const r of rows) {
      const c = r._count._all;
      if (REALIZED_STATUSES.includes(r.status as never)) paid += c;
      else if (r.status === "CANCELED") canceled += c;
      else pending += c;
    }
    return { ...plan, paidCount: paid, pendingCount: pending, canceledCount: canceled };
  });

  return ok(result);
});

// POST /api/installments  → cria plano e gera as N parcelas (PLANNED)
export const POST = handler(async (req) => {
  const raw = await req.json().catch(() => ({}));
  const entityId = z.string().min(1).parse(raw.entityId);
  const { user } = await requireEntityAccess(entityId, { write: true });
  const data = installmentPlanSchema.parse(raw);

  const entity = await prisma.entity.findUnique({ where: { id: entityId } });
  if (!entity) return fail("Entidade não encontrada", 404);
  const baseCurrency = entity.baseCurrency;

  // Valores de cada parcela (a última fecha o total exatamente).
  const parts = splitInstallments(data.totalAmount, data.installmentsCount, data.currency);

  const plan = await prisma.installmentPlan.create({
    data: {
      entityId,
      description: data.description,
      type: data.type,
      totalAmount: data.totalAmount,
      currency: data.currency,
      installmentsCount: data.installmentsCount,
      firstDueDate: data.firstDueDate,
      frequency: data.frequency,
      interval: data.interval,
      accountId: data.accountId ?? null,
      categoryId: data.categoryId ?? null,
      contactId: data.contactId ?? null,
      status: "ACTIVE",
      notes: data.notes ?? null,
    },
  });

  // Gera as parcelas como Transactions com status PLANNED.
  for (let i = 0; i < data.installmentsCount; i++) {
    const dueDate = installmentDueDate(
      data.firstDueDate,
      i,
      data.frequency as Frequency,
      data.interval,
    );
    const amount = parts[i];
    const { converted } = await convertAmount(amount, data.currency, baseCurrency, dueDate);

    const txData: Prisma.TransactionCreateInput = {
      entity: { connect: { id: entityId } },
      type: plan.type,
      description: `${plan.description} (${i + 1}/${data.installmentsCount})`,
      status: "PLANNED",
      competenceDate: dueDate,
      dueDate,
      originalAmount: amount,
      originalCurrency: data.currency,
      convertedAmount: converted,
      convertedCurrency: baseCurrency,
      installmentPlan: { connect: { id: plan.id } },
      installmentNumber: i + 1,
    };

    // Conta: EXPENSE sai da conta de origem; INCOME entra na conta de destino.
    if (data.accountId) {
      if (plan.type === "EXPENSE") {
        txData.sourceAccount = { connect: { id: data.accountId } };
      } else {
        txData.destAccount = { connect: { id: data.accountId } };
      }
    }
    if (data.categoryId) txData.category = { connect: { id: data.categoryId } };
    if (data.contactId) txData.contact = { connect: { id: data.contactId } };
    txData.createdBy = { connect: { id: user.id } };

    await prisma.transaction.create({ data: txData });
  }

  await writeAudit({
    userId: user.id,
    entityId,
    action: "CREATE",
    targetType: "InstallmentPlan",
    targetId: plan.id,
    summary: `Parcelamento "${plan.description}" criado`,
    after: plan,
  });
  await writeAudit({
    userId: user.id,
    entityId,
    action: "GENERATE",
    targetType: "InstallmentPlan",
    targetId: plan.id,
    summary: `${data.installmentsCount} parcelas geradas para "${plan.description}"`,
  });

  return created(plan);
});
