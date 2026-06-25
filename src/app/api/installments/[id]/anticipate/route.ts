import { z } from "zod";
import { handler, ok, fail, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireEntityAccess } from "@/lib/access";
import { writeAudit } from "@/lib/audit";

const bodySchema = z.object({
  installmentNumber: z.coerce.number().int().min(1),
});

// POST /api/installments/[id]/anticipate  → confirma (antecipa) uma parcela
export const POST = handler(async (req, { params }) => {
  const plan = await prisma.installmentPlan.findUnique({ where: { id: params.id } });
  if (!plan) throw new ApiError("Parcelamento não encontrado", 404);
  const { user } = await requireEntityAccess(plan.entityId, { write: true });

  const raw = await req.json().catch(() => ({}));
  const { installmentNumber } = bodySchema.parse(raw);

  const installment = await prisma.transaction.findFirst({
    where: { installmentPlanId: plan.id, installmentNumber },
  });
  if (!installment) return fail("Parcela não encontrada", 404);
  if (installment.status === "CONFIRMED" || installment.status === "RECONCILED") {
    return fail("Parcela já está confirmada", 400);
  }

  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);

  const updated = await prisma.transaction.update({
    where: { id: installment.id },
    data: { status: "CONFIRMED", paymentDate: today },
  });

  // Se todas as parcelas foram confirmadas/conciliadas, marca o plano como COMPLETED.
  const remaining = await prisma.transaction.count({
    where: {
      installmentPlanId: plan.id,
      status: { notIn: ["CONFIRMED", "RECONCILED"] },
    },
  });
  if (remaining === 0 && plan.status === "ACTIVE") {
    await prisma.installmentPlan.update({
      where: { id: plan.id },
      data: { status: "COMPLETED" },
    });
  }

  await writeAudit({
    userId: user.id,
    entityId: plan.entityId,
    action: "CONFIRM",
    targetType: "Transaction",
    targetId: updated.id,
    summary: `Parcela ${installmentNumber}/${plan.installmentsCount} de "${plan.description}" antecipada/confirmada`,
    before: installment,
    after: updated,
  });

  return ok(updated);
});
