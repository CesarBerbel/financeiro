import { z } from "zod";
import { handler, ok, parseBody, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

async function loadPlan(id: string) {
  const plan = await prisma.installmentPlan.findUnique({ where: { id } });
  if (!plan) throw new ApiError("Parcelamento não encontrado", 404);
  return plan;
}

// Apenas campos editáveis que podem ser propagados às parcelas previstas.
const patchSchema = z.object({
  description: z.string().min(1).optional(),
  categoryId: z.string().min(1).optional().nullable(),
  accountId: z.string().min(1).optional().nullable(),
  contactId: z.string().min(1).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export const GET = handler(async (_req, { params }) => {
  const plan = await loadPlan(params.id);
  await requireEntityAccess(plan.entityId);

  const installments = await prisma.transaction.findMany({
    where: { installmentPlanId: plan.id },
    orderBy: { installmentNumber: "asc" },
  });

  return ok({ ...plan, installments });
});

// PATCH: altera descrição/categoria/conta/contato e propaga às parcelas PLANNED.
export const PATCH = handler(async (req, { params }) => {
  const before = await loadPlan(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });
  const data = await parseBody(req, patchSchema);

  const plan = await prisma.installmentPlan.update({
    where: { id: params.id },
    data: {
      ...(data.description !== undefined && { description: data.description }),
      ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
      ...(data.accountId !== undefined && { accountId: data.accountId }),
      ...(data.contactId !== undefined && { contactId: data.contactId }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
  });

  // Propaga apenas para parcelas ainda previstas (não confirmadas).
  const planned = await prisma.transaction.findMany({
    where: { installmentPlanId: plan.id, status: "PLANNED" },
    orderBy: { installmentNumber: "asc" },
  });

  for (const tx of planned) {
    const updates: {
      description?: string;
      categoryId?: string | null;
      contactId?: string | null;
      sourceAccountId?: string | null;
      destAccountId?: string | null;
    } = {};

    if (data.description !== undefined) {
      updates.description = `${plan.description} (${tx.installmentNumber}/${plan.installmentsCount})`;
    }
    if (data.categoryId !== undefined) updates.categoryId = data.categoryId;
    if (data.contactId !== undefined) updates.contactId = data.contactId;
    if (data.accountId !== undefined) {
      if (plan.type === "EXPENSE") {
        updates.sourceAccountId = data.accountId;
        updates.destAccountId = null;
      } else {
        updates.destAccountId = data.accountId;
        updates.sourceAccountId = null;
      }
    }

    if (Object.keys(updates).length > 0) {
      await prisma.transaction.update({ where: { id: tx.id }, data: updates });
    }
  }

  await writeAudit({
    userId: user.id,
    entityId: plan.entityId,
    action: "UPDATE",
    targetType: "InstallmentPlan",
    targetId: plan.id,
    summary: `Parcelamento "${plan.description}" atualizado`,
    before,
    after: plan,
  });

  return ok(plan);
});

// DELETE: cancela o plano; remove parcelas PLANNED futuras; preserva confirmadas.
export const DELETE = handler(async (_req, { params }) => {
  const plan = await loadPlan(params.id);
  const { user } = await requireEntityAccess(plan.entityId, { write: true });

  const removed = await prisma.transaction.deleteMany({
    where: { installmentPlanId: plan.id, status: "PLANNED" },
  });

  const confirmedCount = await prisma.transaction.count({
    where: { installmentPlanId: plan.id },
  });

  const updated = await prisma.installmentPlan.update({
    where: { id: plan.id },
    data: { status: "CANCELED" },
  });

  await writeAudit({
    userId: user.id,
    entityId: plan.entityId,
    action: "CANCEL",
    targetType: "InstallmentPlan",
    targetId: plan.id,
    summary: `Parcelamento "${plan.description}" cancelado — ${removed.count} parcela(s) prevista(s) removida(s), ${confirmedCount} preservada(s)`,
    before: plan,
    after: updated,
  });

  return ok({ canceled: true, removed: removed.count, preserved: confirmedCount });
});
