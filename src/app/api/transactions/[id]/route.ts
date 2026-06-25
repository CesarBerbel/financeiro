import { handler, ok, ApiError } from "@/lib/api";
import { transactionSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { buildTransactionData } from "@/lib/transactions";
import { REALIZED_STATUSES, type TransactionStatus } from "@/lib/constants";
import type { Prisma } from "@prisma/client";

const txInclude = {
  sourceAccount: true,
  destAccount: true,
  category: true,
  contact: true,
  costCenter: true,
  project: true,
  tags: true,
  attachments: true,
} satisfies Prisma.TransactionInclude;

async function loadTransaction(id: string) {
  const tx = await prisma.transaction.findUnique({
    where: { id },
    include: { tags: true },
  });
  if (!tx) throw new ApiError("Lançamento não encontrado", 404);
  return tx;
}

export const GET = handler(async (_req, { params }) => {
  const tx = await prisma.transaction.findUnique({
    where: { id: params.id },
    include: txInclude,
  });
  if (!tx) throw new ApiError("Lançamento não encontrado", 404);
  await requireEntityAccess(tx.entityId);
  return ok(tx);
});

// PATCH: recalcula via buildTransactionData (valores/moeda podem mudar); preserva histórico.
export const PATCH = handler(async (req, { params }) => {
  const before = await loadTransaction(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });

  const entity = await prisma.entity.findUnique({ where: { id: before.entityId } });
  if (!entity) throw new ApiError("Entidade não encontrada", 404);

  const raw = await req.json().catch(() => ({}));
  const input = transactionSchema.parse(raw);
  // buildTransactionData usa connect (formato de create); reaproveitamos os campos
  // escalares e reconectamos relações via set/disconnect para o update.
  const data = await buildTransactionData(entity, input, before.createdById ?? user.id);

  const updateData: Prisma.TransactionUpdateInput = {
    type: input.type,
    description: input.description,
    status: input.status,
    transferKind: input.transferKind ?? null,
    competenceDate: input.competenceDate,
    dueDate: input.dueDate ?? null,
    paymentDate: input.paymentDate ?? null,
    originalAmount: data.originalAmount,
    originalCurrency: data.originalCurrency,
    destAmount: data.destAmount ?? null,
    destCurrency: data.destCurrency ?? null,
    exchangeRate: data.exchangeRate ?? null,
    convertedAmount: data.convertedAmount,
    convertedCurrency: data.convertedCurrency,
    fees: data.fees,
    taxes: data.taxes,
    spread: data.spread,
    notes: input.notes ?? null,
    sourceAccount: input.sourceAccountId
      ? { connect: { id: input.sourceAccountId } }
      : { disconnect: true },
    destAccount: input.destAccountId
      ? { connect: { id: input.destAccountId } }
      : { disconnect: true },
    category: input.categoryId
      ? { connect: { id: input.categoryId } }
      : { disconnect: true },
    costCenter: input.costCenterId
      ? { connect: { id: input.costCenterId } }
      : { disconnect: true },
    project: input.projectId
      ? { connect: { id: input.projectId } }
      : { disconnect: true },
    contact: input.contactId
      ? { connect: { id: input.contactId } }
      : { disconnect: true },
    tags: { set: (input.tagIds ?? []).map((id) => ({ id })) },
  };

  const transaction = await prisma.transaction.update({
    where: { id: params.id },
    data: updateData,
    include: txInclude,
  });

  await writeAudit({
    userId: user.id,
    entityId: transaction.entityId,
    action: "UPDATE",
    targetType: "Transaction",
    targetId: transaction.id,
    summary: `Lançamento "${transaction.description}" alterado`,
    before,
    after: transaction,
  });
  return ok(transaction);
});

// DELETE: realizados (CONFIRMED/RECONCILED) são CANCELADOS (preserva histórico);
// previstos (PLANNED) podem ser apagados.
export const DELETE = handler(async (_req, { params }) => {
  const before = await loadTransaction(params.id);
  const { user } = await requireEntityAccess(before.entityId, { write: true });

  const isRealized = REALIZED_STATUSES.includes(before.status as TransactionStatus);

  if (isRealized) {
    const canceled = await prisma.transaction.update({
      where: { id: params.id },
      data: { status: "CANCELED" },
    });
    await writeAudit({
      userId: user.id,
      entityId: before.entityId,
      action: "CANCEL",
      targetType: "Transaction",
      targetId: before.id,
      summary: `Lançamento "${before.description}" cancelado (preserva histórico)`,
      before,
      after: canceled,
    });
    return ok({ canceled: true, transaction: canceled });
  }

  await prisma.transaction.delete({ where: { id: params.id } });
  await writeAudit({
    userId: user.id,
    entityId: before.entityId,
    action: "DELETE",
    targetType: "Transaction",
    targetId: params.id,
    summary: `Lançamento "${before.description}" excluído`,
    before,
  });
  return ok({ canceled: false });
});
