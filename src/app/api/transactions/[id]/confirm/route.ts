import { handler, ok, ApiError } from "@/lib/api";
import { confirmPaymentSchema } from "@/lib/validation";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { convertAmount } from "@/lib/fx";
import { D, roundCurrency } from "@/lib/money";
import { INFLOW_TYPES, type TransactionType } from "@/lib/constants";
import type { Prisma } from "@prisma/client";

const txInclude = {
  sourceAccount: true,
  destAccount: true,
  category: true,
  contact: true,
  tags: true,
} satisfies Prisma.TransactionInclude;

// POST /api/transactions/:id/confirm  → confirma pagamento (lista e calendário)
export const POST = handler(async (req, { params }) => {
  const before = await prisma.transaction.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError("Lançamento não encontrado", 404);
  const { user } = await requireEntityAccess(before.entityId, { write: true });

  const raw = await req.json().catch(() => ({}));
  const input = confirmPaymentSchema.parse(raw);

  const data: Prisma.TransactionUpdateInput = {
    status: "CONFIRMED",
    paymentDate: input.paymentDate,
  };

  // Valor realizado difere do previsto → preserva o previsto e atualiza o realizado.
  if (input.actualAmount != null) {
    const actual = D(input.actualAmount);
    const previousOriginal = D(before.originalAmount);
    if (!actual.equals(previousOriginal)) {
      // Preserva o valor previsto original (apenas na primeira divergência).
      if (before.plannedAmount == null) {
        data.plannedAmount = previousOriginal;
      }
      data.originalAmount = roundCurrency(actual, before.originalCurrency);

      const entity = await prisma.entity.findUnique({ where: { id: before.entityId } });
      const base = entity?.baseCurrency ?? before.convertedCurrency;
      const conv = await convertAmount(
        actual,
        before.originalCurrency,
        base,
        input.paymentDate,
      );
      data.convertedAmount = conv.converted;
      data.convertedCurrency = base;
    }
  }

  // Conta informada e lançamento ainda sem conta → define a conta apropriada.
  if (input.accountId) {
    const isInflow = INFLOW_TYPES.includes(before.type as TransactionType);
    if (isInflow) {
      if (!before.destAccountId) data.destAccount = { connect: { id: input.accountId } };
    } else {
      if (!before.sourceAccountId) data.sourceAccount = { connect: { id: input.accountId } };
    }
  }

  const transaction = await prisma.transaction.update({
    where: { id: params.id },
    data,
    include: txInclude,
  });

  await writeAudit({
    userId: user.id,
    entityId: transaction.entityId,
    action: "CONFIRM",
    targetType: "Transaction",
    targetId: transaction.id,
    summary: `Pagamento de "${transaction.description}" confirmado`,
    before,
    after: transaction,
  });
  return ok(transaction);
});
